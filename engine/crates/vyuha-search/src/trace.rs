//! Reasoning Trace (`"Why this move?"`) — mathematically grounded move explanations.
//!
//! Combines:
//! - Top-3 search candidates (scores & mate distances)
//! - Exact tactical detectors (SEE hanging pieces, forks, pins, discovered checks, back-rank threats)
//! - Term-by-term `EvalBreakdown` deltas from retained Phase 3 HCE (ADR-004)
//! - Rule-derived plan label and offline template narration

use vyuha_core::attacks::{bishop_attacks, knight_attacks, pawn_attacks, queen_attacks, rook_attacks};
use vyuha_core::{Board, Color, Move, Piece, Square};

use crate::eval::{evaluate_breakdown, EvalBreakdown};
use crate::score::{is_mate_score, piece_value, score_to_mate_moves};
use crate::search::Searcher;
use crate::see::is_hanging_piece;
use crate::strength::{score_root_candidates, RootCandidate};

#[derive(Clone, Debug)]
pub struct ThreatItem {
    pub kind: &'static str, // "check", "mate", "hanging", "fork", "pin", "discovered_check", "back_rank"
    pub square: String,
    pub description: String,
}

#[derive(Clone, Debug)]
pub struct EvalDelta {
    pub material: i32,
    pub pst: i32,
    pub passed_pawns: i32,
    pub pawn_structure: i32,
    pub bishop_pair: i32,
    pub rook_files: i32,
    pub mobility: i32,
    pub king_safety: i32,
    pub total: i32,
}

#[derive(Clone, Debug)]
pub struct ReasoningTrace {
    pub best_move: String,
    pub score: i32,
    pub mate: Option<i32>,
    pub plan_label: &'static str,
    pub top_lines: Vec<RootCandidate>,
    pub threats: Vec<ThreatItem>,
    pub eval_delta: EvalDelta,
    pub summary: String,
}

/// Computes `attacks` of a single piece sitting on `sq`.
pub fn piece_attacks(board: &Board, color: Color, piece: Piece, sq: Square) -> vyuha_core::Bitboard {
    let occ = board.all_occ();
    match piece {
        Piece::Pawn => pawn_attacks(color, sq),
        Piece::Knight => knight_attacks(sq),
        Piece::Bishop => bishop_attacks(sq, occ),
        Piece::Rook => rook_attacks(sq, occ),
        Piece::Queen => queen_attacks(sq, occ),
        Piece::King => vyuha_core::attacks::king_attacks(sq),
    }
}

fn piece_name(p: Piece) -> &'static str {
    match p {
        Piece::Pawn => "pawn",
        Piece::Knight => "knight",
        Piece::Bishop => "bishop",
        Piece::Rook => "rook",
        Piece::Queen => "queen",
        Piece::King => "king",
    }
}

/// Computes `EvalDelta` from the mover's perspective (`after - before`).
fn compute_delta(before: &EvalBreakdown, after: &EvalBreakdown, mover: Color) -> EvalDelta {
    let sign = match mover {
        Color::White => 1,
        Color::Black => -1,
    };
    EvalDelta {
        material: (after.material - before.material) * sign,
        pst: (after.pst - before.pst) * sign,
        passed_pawns: (after.passed_pawns - before.passed_pawns) * sign,
        pawn_structure: (after.pawn_structure - before.pawn_structure) * sign,
        bishop_pair: (after.bishop_pair - before.bishop_pair) * sign,
        rook_files: (after.rook_files - before.rook_files) * sign,
        mobility: (after.mobility - before.mobility) * sign,
        king_safety: (after.king_safety - before.king_safety) * sign,
        total: (after.total_white - before.total_white) * sign,
    }
}

/// Detects verified tactical facts created by playing `mv` on `before_board`.
pub fn detect_threats(before_board: &Board, mv: Move) -> Vec<ThreatItem> {
    let mover = before_board.side();
    let enemy = mover.flip();
    let mut after = before_board.clone();
    after.make_move(mv);

    let mut threats = Vec::new();
    let to = mv.to();
    let moved_piece = after.piece_at(to).map(|(_, p)| p);

    // 1) Check / discovered check / checkmate
    if after.in_check() {
        let mut replies = vyuha_core::MoveList::new();
        after.generate_legal_moves(&mut replies);
        if replies.is_empty() {
            threats.push(ThreatItem {
                kind: "mate",
                square: to.to_algebraic(),
                description: format!("Delivers checkmate on {to}."),
            });
            return threats;
        }
        let checkers = after.checkers();
        let is_discovered = checkers.more_than_one() || !checkers.contains(to);
        if is_discovered {
            threats.push(ThreatItem {
                kind: "discovered_check",
                square: checkers.lsb_square().to_algebraic(),
                description: format!("Unleashes a discovered check on the {} king.", if enemy == Color::White { "White" } else { "Black" }),
            });
        } else {
            let back_rank = match enemy {
                Color::White => 0,
                Color::Black => 7,
            };
            if after.king_square(enemy).rank() == back_rank && to.rank() == back_rank {
                if let Some(Piece::Rook | Piece::Queen) = moved_piece {
                    threats.push(ThreatItem {
                        kind: "back_rank",
                        square: to.to_algebraic(),
                        description: format!("Hits the enemy back rank with check on {to}."),
                    });
                } else {
                    threats.push(ThreatItem {
                        kind: "check",
                        square: to.to_algebraic(),
                        description: format!("Gives check on {to}."),
                    });
                }
            } else {
                threats.push(ThreatItem {
                    kind: "check",
                    square: to.to_algebraic(),
                    description: format!("Gives check on {to}."),
                });
            }
        }
    }

    // 2) Fork detection (moved piece simultaneously attacks >= 2 non-pawn valuable enemy pieces/king)
    if let Some(mp) = moved_piece {
        if mp != Piece::King {
            let mut attacks = piece_attacks(&after, mover, mp, to) & after.occ(enemy);
            let mut targets = Vec::new();
            while attacks.any() {
                let sq = attacks.pop_lsb();
                if let Some((_, ep)) = after.piece_at(sq) {
                    if ep != Piece::Pawn {
                        let undefended = (after.attackers_to(sq, after.all_occ()) & after.occ(enemy)).is_empty();
                        if ep == Piece::King || undefended || piece_value(ep) > piece_value(mp) {
                            targets.push((sq, ep));
                        }
                    }
                }
            }
            if targets.len() >= 2 {
                let list_str = targets
                    .iter()
                    .map(|(sq, p)| format!("{} ({sq})", piece_name(*p)))
                    .collect::<Vec<_>>()
                    .join(" and ");
                threats.push(ThreatItem {
                    kind: "fork",
                    square: to.to_algebraic(),
                    description: format!("The {} forks {list_str}.", piece_name(mp)),
                });
            }
        }
    }

    // 3) Newly pinned enemy pieces
    let before_pins = before_board.blockers_for_king(enemy) & before_board.occ(enemy);
    let after_pins = after.blockers_for_king(enemy) & after.occ(enemy);
    let mut new_pins = after_pins & !before_pins;
    while new_pins.any() {
        let psq = new_pins.pop_lsb();
        if let Some((_, pp)) = after.piece_at(psq) {
            threats.push(ThreatItem {
                kind: "pin",
                square: psq.to_algebraic(),
                description: format!("Pins the enemy {} on {psq} to their king.", piece_name(pp)),
            });
        }
    }

    // 4) Enemy hanging pieces created by this move (using SEE — up to 2 highest value)
    let mut hanging: Vec<(i32, Square, Piece)> = Vec::new();
    for sq_idx in 0..64u8 {
        let sq = Square::from_index(sq_idx);
        if let Some((owner, p)) = after.piece_at(sq) {
            if owner == enemy && p != Piece::Pawn && p != Piece::King && is_hanging_piece(&after, sq) {
                hanging.push((piece_value(p), sq, p));
            }
        }
    }
    hanging.sort_by_key(|h| std::cmp::Reverse(h.0));
    for (_, sq, p) in hanging.into_iter().take(2) {
        threats.push(ThreatItem {
            kind: "hanging",
            square: sq.to_algebraic(),
            description: format!("Threatens the hanging {} on {sq}.", piece_name(p)),
        });
    }

    threats
}

fn choose_plan_label(
    mv: Move,
    score: i32,
    threats: &[ThreatItem],
    delta: &EvalDelta,
) -> &'static str {
    if is_mate_score(score) || threats.iter().any(|t| t.kind == "mate" || t.kind == "back_rank") {
        return "Attack king";
    }
    if threats.iter().any(|t| t.kind == "fork" || t.kind == "discovered_check" || t.kind == "pin")
        || mv.is_capture() && delta.material >= 80
    {
        return "Win material";
    }
    if delta.king_safety >= 25 {
        return "Attack king";
    }
    if delta.passed_pawns >= 20 {
        return "Push passed pawn";
    }
    if mv.is_capture() && delta.material.abs() <= 20 {
        return "Trade down";
    }
    if delta.mobility >= 15 || delta.rook_files >= 12 {
        return "Improve pieces";
    }
    if delta.pawn_structure >= 10 {
        return "Strengthen structure";
    }
    "Consolidate position"
}

fn build_summary(mv_uci: &str, plan: &str, threats: &[ThreatItem], delta: &EvalDelta) -> String {
    let mut parts: Vec<String> = Vec::new();
    parts.push(format!("{mv_uci} aims to {}.", plan.to_lowercase()));

    if let Some(first) = threats.first() {
        parts.push(first.description.clone());
    }
    if threats.len() >= 2 {
        parts.push(threats[1].description.clone());
    }

    let mut term_notes = Vec::new();
    if delta.material.abs() >= 50 {
        term_notes.push(format!("material {:+}", delta.material));
    }
    if delta.king_safety.abs() >= 18 {
        term_notes.push(format!("king safety {:+}", delta.king_safety));
    }
    if delta.passed_pawns.abs() >= 15 {
        term_notes.push(format!("passed pawns {:+}", delta.passed_pawns));
    }
    if delta.mobility.abs() >= 15 {
        term_notes.push(format!("mobility {:+}", delta.mobility));
    }
    if delta.rook_files.abs() >= 12 {
        term_notes.push(format!("rook files {:+}", delta.rook_files));
    }
    if !term_notes.is_empty() {
        parts.push(format!("Key positional shifts (cp): {}.", term_notes.join(", ")));
    }
    parts.join(" ")
}

/// Builds a complete verified `ReasoningTrace` for `best_move` from `board`.
pub fn generate_trace(
    searcher: &mut Searcher,
    board: &mut Board,
    best_move: Move,
    depth: u8,
) -> ReasoningTrace {
    let mover = board.side();
    let before_bd = evaluate_breakdown(board);
    let mut after = board.clone();
    after.make_move(best_move);
    let after_bd = evaluate_breakdown(&after);
    let eval_delta = compute_delta(&before_bd, &after_bd, mover);

    let (candidates, _) = score_root_candidates(searcher, board, depth.clamp(1, 3), 0);
    let score = candidates
        .iter()
        .find(|c| c.mv == best_move)
        .map(|c| c.score)
        .or_else(|| candidates.first().map(|c| c.score))
        .unwrap_or(0);
    let top_lines: Vec<RootCandidate> = candidates.into_iter().take(3).collect();

    let threats = detect_threats(board, best_move);
    let plan_label = choose_plan_label(best_move, score, &threats, &eval_delta);
    let summary = build_summary(&best_move.to_uci(), plan_label, &threats, &eval_delta);

    ReasoningTrace {
        best_move: best_move.to_uci(),
        score,
        mate: score_to_mate_moves(score),
        plan_label,
        top_lines,
        threats,
        eval_delta,
        summary,
    }
}

impl ReasoningTrace {
    pub fn to_json(&self) -> String {
        let mate_str = self.mate.map(|m| m.to_string()).unwrap_or_else(|| "null".to_string());
        let top_json = self
            .top_lines
            .iter()
            .map(|c| format!("{{\"move\":\"{}\",\"score\":{}}}", c.mv.to_uci(), c.score))
            .collect::<Vec<_>>()
            .join(",");
        let threats_json = self
            .threats
            .iter()
            .map(|t| {
                format!(
                    "{{\"kind\":\"{}\",\"square\":\"{}\",\"description\":\"{}\"}}",
                    t.kind,
                    t.square,
                    t.description.replace('"', "\\\"")
                )
            })
            .collect::<Vec<_>>()
            .join(",");
        let d = &self.eval_delta;
        format!(
            "{{\"bestMove\":\"{}\",\"score\":{},\"mate\":{},\"planLabel\":\"{}\",\"topLines\":[{}],\"threats\":[{}],\"evalDelta\":{{\"material\":{},\"pst\":{},\"passedPawns\":{},\"pawnStructure\":{},\"bishopPair\":{},\"rookFiles\":{},\"mobility\":{},\"kingSafety\":{},\"total\":{}}},\"summary\":\"{}\"}}",
            self.best_move,
            self.score,
            mate_str,
            self.plan_label,
            top_json,
            threats_json,
            d.material,
            d.pst,
            d.passed_pawns,
            d.pawn_structure,
            d.bishop_pair,
            d.rook_files,
            d.mobility,
            d.king_safety,
            d.total,
            self.summary.replace('"', "\\\"")
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_knight_fork_accurately() {
        // White knight e5 -> d7 forks Black rook on b8 and Black king on f8!
        let b = Board::from_fen("1r3k2/8/8/4N3/8/8/8/4K3 w - - 0 1").unwrap();
        let mv = Move::from_uci(&b, "e5d7").unwrap();
        let threats = detect_threats(&b, mv);
        assert!(
            threats.iter().any(|t| t.kind == "fork"),
            "expected fork threat, got {threats:?}"
        );
    }

    #[test]
    fn detects_discovered_check_accurately() {
        // White rook on e1 behind bishop on e4; moving bishop to b1 unveils rook check on Black king e8.
        let b = Board::from_fen("4k3/8/8/8/4B3/8/8/4R1K1 w - - 0 1").unwrap();
        let mv = Move::from_uci(&b, "e4b1").unwrap();
        let threats = detect_threats(&b, mv);
        assert!(
            threats.iter().any(|t| t.kind == "discovered_check"),
            "expected discovered_check, got {threats:?}"
        );
    }

    #[test]
    fn detects_pin_accurately() {
        // White rook moves a1 -> e1 pinning Black knight on e5 to Black king on e8.
        let b = Board::from_fen("4k3/8/8/4n3/8/8/8/R5K1 w - - 0 1").unwrap();
        let mv = Move::from_uci(&b, "a1e1").unwrap();
        let threats = detect_threats(&b, mv);
        assert!(
            threats.iter().any(|t| t.kind == "pin"),
            "expected pin, got {threats:?}"
        );
    }

    #[test]
    fn detects_back_rank_mate_and_generates_valid_json() {
        let mut b = Board::from_fen("6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1").unwrap();
        let mv = Move::from_uci(&b, "d1d8").unwrap();
        let mut s = Searcher::new(8);
        let trace = generate_trace(&mut s, &mut b, mv, 2);
        assert_eq!(trace.plan_label, "Attack king");
        assert!(trace.threats.iter().any(|t| t.kind == "mate"));
        let json = trace.to_json();
        assert!(json.contains("\"planLabel\":\"Attack king\""));
    }
}
