//! Move scoring, killer moves, history heuristic, and in-place selection sorting.

use vyuha_core::{Board, Color, Move, MoveList, Piece};

use crate::score::piece_value;
use crate::see::see_ge;
use crate::time::MAX_PLY;

pub const TT_SCORE: i32 = 10_000_000;
pub const GOOD_CAPTURE_BASE: i32 = 2_000_000;
pub const PROMO_BASE: i32 = 1_500_000;
pub const KILLER_1_SCORE: i32 = 900_000;
pub const KILLER_2_SCORE: i32 = 800_000;
pub const BAD_CAPTURE_BASE: i32 = -1_000_000;
const MAX_HISTORY: i32 = 600_000;

/// Killers and quiet butterfly history tables.
pub struct MoveHeuristics {
    killers: [[Move; 2]; MAX_PLY],
    history: [[[i32; 64]; 64]; 2],
}

impl Default for MoveHeuristics {
    fn default() -> Self {
        Self::new()
    }
}

impl MoveHeuristics {
    pub fn new() -> Self {
        Self {
            killers: [[Move::NONE; 2]; MAX_PLY],
            history: [[[0; 64]; 64]; 2],
        }
    }

    pub fn clear(&mut self) {
        self.killers = [[Move::NONE; 2]; MAX_PLY];
        self.history = [[[0; 64]; 64]; 2];
    }

    pub fn age_history(&mut self) {
        for c in 0..2 {
            for f in 0..64 {
                for t in 0..64 {
                    self.history[c][f][t] /= 2;
                }
            }
        }
    }

    #[inline(always)]
    pub fn record_killer(&mut self, ply: usize, mv: Move) {
        if ply < MAX_PLY && self.killers[ply][0] != mv {
            self.killers[ply][1] = self.killers[ply][0];
            self.killers[ply][0] = mv;
        }
    }

    #[inline(always)]
    pub fn update_history(&mut self, side: Color, mv: Move, bonus: i32) {
        let clamped = bonus.clamp(-MAX_HISTORY, MAX_HISTORY);
        let entry = &mut self.history[side.index()][mv.from().index()][mv.to().index()];
        // Gravity clamping keeps values bounded without saturation cliff.
        *entry += clamped - (*entry * clamped.abs()) / MAX_HISTORY;
    }

    #[inline(always)]
    pub fn score_move(&self, board: &Board, mv: Move, tt_move: Move, ply: usize) -> i32 {
        if mv == tt_move {
            return TT_SCORE;
        }
        if mv.is_capture() {
            let victim = if mv.is_en_passant() {
                Piece::Pawn
            } else if let Some((_, p)) = board.piece_at(mv.to()) {
                p
            } else {
                Piece::Pawn
            };
            let attacker = board
                .piece_at(mv.from())
                .map(|(_, p)| p)
                .unwrap_or(Piece::Pawn);
            let mvv_lva = piece_value(victim) * 16 - piece_value(attacker);
            if mv.is_promotion() || see_ge(board, mv, 0) {
                return GOOD_CAPTURE_BASE + mvv_lva;
            } else {
                return BAD_CAPTURE_BASE + mvv_lva;
            }
        }
        if let Some(promo) = mv.promotion_piece() {
            return PROMO_BASE + piece_value(promo);
        }
        if ply < MAX_PLY {
            if mv == self.killers[ply][0] {
                return KILLER_1_SCORE;
            }
            if mv == self.killers[ply][1] {
                return KILLER_2_SCORE;
            }
        }
        self.history[board.side().index()][mv.from().index()][mv.to().index()]
    }

    #[inline(always)]
    pub fn score_capture(&self, board: &Board, mv: Move, tt_move: Move) -> i32 {
        if mv == tt_move {
            return TT_SCORE;
        }
        let victim = if mv.is_en_passant() {
            Piece::Pawn
        } else if let Some((_, p)) = board.piece_at(mv.to()) {
            p
        } else {
            Piece::Pawn
        };
        let attacker = board
            .piece_at(mv.from())
            .map(|(_, p)| p)
            .unwrap_or(Piece::Pawn);
        let promo_bonus = mv.promotion_piece().map(piece_value).unwrap_or(0);
        GOOD_CAPTURE_BASE + piece_value(victim) * 16 - piece_value(attacker) + promo_bonus
    }
}

/// Scores all moves in `list` into `scores`.
#[inline]
pub fn score_moves(
    board: &Board,
    list: &MoveList,
    scores: &mut [i32; 256],
    heuristics: &MoveHeuristics,
    tt_move: Move,
    ply: usize,
) {
    for (i, &mv) in list.as_slice().iter().enumerate() {
        scores[i] = heuristics.score_move(board, mv, tt_move, ply);
    }
}

/// Scores captures/promotions in `list` into `scores`.
#[inline]
pub fn score_captures(
    board: &Board,
    list: &MoveList,
    scores: &mut [i32; 256],
    heuristics: &MoveHeuristics,
    tt_move: Move,
) {
    for (i, &mv) in list.as_slice().iter().enumerate() {
        scores[i] = heuristics.score_capture(board, mv, tt_move);
    }
}

/// Lazy selection sort: swaps the highest-scoring move in `idx..len` into `idx` and returns it.
#[inline(always)]
pub fn pick_next_move(list: &mut MoveList, scores: &mut [i32; 256], idx: usize) -> Move {
    let len = list.len();
    let mut best = idx;
    let mut best_score = scores[idx];
    for j in (idx + 1)..len {
        if scores[j] > best_score {
            best_score = scores[j];
            best = j;
        }
    }
    if best != idx {
        list.swap(idx, best);
        scores.swap(idx, best);
    }
    list.get(idx)
}
