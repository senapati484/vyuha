//! Strength limiting knobs, MultiPV root scoring, and softmax move sampling.
//!
//! Full-strength search remains completely untouched when `limit_strength` is disabled.
//! Phase 8 layers human-like tactical blind spots cleanly on top of `CandidateMove`.

use vyuha_core::{Board, Move, MoveList, Piece};

use crate::score::{mated_in, score_from_tt, score_to_tt, DRAW_SCORE, INFINITY, MATE_THRESHOLD};
use crate::search::{SearchLimits, SearchResult, Searcher};

/// Knobs controlling playing strength and human-like move selection.
#[derive(Copy, Clone, Debug)]
pub struct StrengthKnobs {
    pub max_depth: u8,         // 0 = unlimited
    pub max_nodes: u64,        // 0 = unlimited
    pub eval_noise_cp: u32,    // optional legacy Gaussian noise (0 when using mixture softmax)
    pub multipv_count: usize,  // 1 = pick top move only
    pub softmax_temp_cp: u32,  // base-move softmax temperature (0 = argmax)
    pub book_max_ply: u8,      // opening book ply depth
    pub rng_seed: u64,         // deterministic seed when non-zero
    pub mistake_elo: u16,      // 0 = disabled, <1900 applies human-style blind spots & mixture model
    pub slip_prob_pct: u8,     // 0..=100 chance of a human-like inaccuracy/mistake on a move
    pub max_drop_cp: u16,      // max centipawn loss allowed on a slip (0 = uncapped)
    pub tight_cap_cp: u16,     // max centipawn loss allowed on normal (non-slip) moves (0 = derived)
    pub slip_temp_cp: u16,     // softmax temperature used inside the slip pool (0 = derived)
}

impl Default for StrengthKnobs {
    fn default() -> Self {
        Self::full_strength()
    }
}

fn lerp_u32(a: u32, b: u32, t: f64) -> u32 {
    (a as f64 + (b as f64 - a as f64) * t).round().max(0.0) as u32
}

fn lerp_u64(a: u64, b: u64, t: f64) -> u64 {
    (a as f64 + (b as f64 - a as f64) * t).round().max(0.0) as u64
}

impl StrengthKnobs {
    pub const fn full_strength() -> Self {
        Self {
            max_depth: 0,
            max_nodes: 0,
            eval_noise_cp: 0,
            multipv_count: 1,
            softmax_temp_cp: 0,
            book_max_ply: 0,
            rng_seed: 0,
            mistake_elo: 0,
            slip_prob_pct: 0,
            max_drop_cp: 0,
            tight_cap_cp: 0,
            slip_temp_cp: 0,
        }
    }

    /// Continuous calibrated mapping across `100..=3000+` Elo (clamped `100..=3200`).
    /// Uses a two-tier human mixture model below 1950 Elo so bots play sensible moves
    /// most of the time (developing, recapturing, taking mate-in-1) with realistic,
    /// bounded Elo-scaled inaccuracies and tactical slips — no erratic double-noise.
    pub fn from_elo(elo: u16) -> Self {
        let e = elo.clamp(100, 3200);
        if e >= 2950 {
            return Self::full_strength();
        }

        struct EloAnchor {
            elo: u16,
            depth: u8,
            nodes: u64,
            multipv: usize,
            base_temp: u32,
            tight_cap: u16,
            slip_pct: u8,
            slip_temp: u16,
            max_drop: u16,
            book_ply: u8,
        }
        const ANCHORS: &[EloAnchor] = &[
            EloAnchor { elo: 100, depth: 1, nodes: 0, multipv: 32, base_temp: 480, tight_cap: 2400, slip_pct: 96, slip_temp: 580, max_drop: 2800, book_ply: 0 },
            EloAnchor { elo: 250, depth: 1, nodes: 0, multipv: 28, base_temp: 360, tight_cap: 1850, slip_pct: 92, slip_temp: 470, max_drop: 2100, book_ply: 0 },
            EloAnchor { elo: 400, depth: 1, nodes: 0, multipv: 24, base_temp: 280, tight_cap: 1400, slip_pct: 88, slip_temp: 380, max_drop: 1600, book_ply: 0 },
            EloAnchor { elo: 550, depth: 1, nodes: 0, multipv: 18, base_temp: 190, tight_cap: 900, slip_pct: 78, slip_temp: 290, max_drop: 1150, book_ply: 1 },
            EloAnchor { elo: 700, depth: 1, nodes: 0, multipv: 14, base_temp: 115, tight_cap: 520, slip_pct: 68, slip_temp: 225, max_drop: 820, book_ply: 2 },
            EloAnchor { elo: 850, depth: 1, nodes: 0, multipv: 12, base_temp: 58, tight_cap: 180, slip_pct: 52, slip_temp: 185, max_drop: 540, book_ply: 3 },
            EloAnchor { elo: 1000, depth: 1, nodes: 0, multipv: 10, base_temp: 36, tight_cap: 105, slip_pct: 38, slip_temp: 155, max_drop: 400, book_ply: 4 },
            EloAnchor { elo: 1150, depth: 2, nodes: 0, multipv: 10, base_temp: 38, tight_cap: 120, slip_pct: 46, slip_temp: 180, max_drop: 460, book_ply: 5 },
            EloAnchor { elo: 1320, depth: 2, nodes: 0, multipv: 9, base_temp: 32, tight_cap: 95, slip_pct: 40, slip_temp: 165, max_drop: 390, book_ply: 6 },
            EloAnchor { elo: 1500, depth: 2, nodes: 0, multipv: 6, base_temp: 18, tight_cap: 60, slip_pct: 19, slip_temp: 115, max_drop: 250, book_ply: 6 },
            EloAnchor { elo: 1650, depth: 3, nodes: 0, multipv: 5, base_temp: 14, tight_cap: 48, slip_pct: 13, slip_temp: 95, max_drop: 210, book_ply: 8 },
            EloAnchor { elo: 1800, depth: 3, nodes: 0, multipv: 4, base_temp: 10, tight_cap: 32, slip_pct: 7, slip_temp: 72, max_drop: 165, book_ply: 8 },
            EloAnchor { elo: 1950, depth: 4, nodes: 0, multipv: 3, base_temp: 6, tight_cap: 20, slip_pct: 3, slip_temp: 55, max_drop: 110, book_ply: 9 },
            EloAnchor { elo: 2100, depth: 5, nodes: 3_800, multipv: 1, base_temp: 0, tight_cap: 0, slip_pct: 0, slip_temp: 0, max_drop: 0, book_ply: 10 },
            EloAnchor { elo: 2300, depth: 6, nodes: 28_000, multipv: 1, base_temp: 0, tight_cap: 0, slip_pct: 0, slip_temp: 0, max_drop: 0, book_ply: 11 },
            EloAnchor { elo: 2500, depth: 7, nodes: 60_000, multipv: 1, base_temp: 0, tight_cap: 0, slip_pct: 0, slip_temp: 0, max_drop: 0, book_ply: 12 },
            EloAnchor { elo: 2700, depth: 8, nodes: 65_000, multipv: 1, base_temp: 0, tight_cap: 0, slip_pct: 0, slip_temp: 0, max_drop: 0, book_ply: 13 },
            EloAnchor { elo: 2850, depth: 10, nodes: 420_000, multipv: 1, base_temp: 0, tight_cap: 0, slip_pct: 0, slip_temp: 0, max_drop: 0, book_ply: 14 },
            EloAnchor { elo: 2950, depth: 0, nodes: 0, multipv: 1, base_temp: 0, tight_cap: 0, slip_pct: 0, slip_temp: 0, max_drop: 0, book_ply: 14 },
        ];

        for w in ANCHORS.windows(2) {
            let lo = &w[0];
            let hi = &w[1];
            if e <= hi.elo {
                let t = (e.saturating_sub(lo.elo)) as f64 / (hi.elo - lo.elo).max(1) as f64;
                let max_depth = if t < 0.5 { lo.depth } else { hi.depth };
                let max_nodes = lerp_u64(lo.nodes, hi.nodes, t);
                let multipv_count = lerp_u32(lo.multipv as u32, hi.multipv as u32, t).max(1) as usize;
                let softmax_temp_cp = lerp_u32(lo.base_temp, hi.base_temp, t);
                let tight_cap_cp = lerp_u32(lo.tight_cap as u32, hi.tight_cap as u32, t) as u16;
                let slip_prob_pct = lerp_u32(lo.slip_pct as u32, hi.slip_pct as u32, t).min(100) as u8;
                let slip_temp_cp = lerp_u32(lo.slip_temp as u32, hi.slip_temp as u32, t) as u16;
                let max_drop_cp = lerp_u32(lo.max_drop as u32, hi.max_drop as u32, t) as u16;
                let book_max_ply = lerp_u32(lo.book_ply as u32, hi.book_ply as u32, t) as u8;
                return Self {
                    max_depth,
                    max_nodes,
                    eval_noise_cp: 0,
                    multipv_count,
                    softmax_temp_cp,
                    book_max_ply,
                    rng_seed: 0,
                    mistake_elo: if e < 1900 { e } else { 0 },
                    slip_prob_pct,
                    max_drop_cp,
                    tight_cap_cp,
                    slip_temp_cp,
                };
            }
        }
        Self::full_strength()
    }
}

/// Candidate root move with its evaluated score (reused by Phase 8 mistake model & trace).
#[derive(Copy, Clone, Debug)]
pub struct RootCandidate {
    pub mv: Move,
    pub score: i32,
}

/// Small deterministic SplitMix64 PRNG for reproducible noise/sampling.
struct SeededRng(u64);

impl SeededRng {
    fn new(seed: u64) -> Self {
        Self(if seed == 0 { 0x9E37_79B9_7F4A_7C15 } else { seed })
    }

    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    fn next_f64(&mut self) -> f64 {
        ((self.next_u64() >> 11) as f64) * (1.0 / ((1u64 << 53) as f64))
    }

    /// Approximate zero-mean Gaussian with standard deviation `sigma` via central limit sum.
    fn next_normal(&mut self, sigma: f64) -> f64 {
        let sum = self.next_f64() + self.next_f64() + self.next_f64() + self.next_f64()
            + self.next_f64() + self.next_f64() - 3.0;
        sum * sigma * std::f64::consts::SQRT_2
    }
}

/// Scores all legal root moves at `depth` and returns them sorted best-first.
pub fn score_root_candidates(
    searcher: &mut Searcher,
    board: &mut Board,
    depth: u8,
    max_nodes_per_move: u64,
) -> (Vec<RootCandidate>, u64) {
    let mut moves = MoveList::new();
    board.generate_legal_moves(&mut moves);
    let mut out = Vec::with_capacity(moves.len());
    let mut total_nodes = 0u64;

    if moves.is_empty() {
        return (out, 0);
    }

    let child_depth = depth.saturating_sub(1);
    for &mv in moves.as_slice() {
        board.make_move(mv);
        let limits = SearchLimits {
            max_depth: Some(child_depth),
            max_nodes: if max_nodes_per_move > 0 { Some(max_nodes_per_move) } else { None },
            ..SearchLimits::default()
        };
        let (raw_child, child_nodes) = if child_depth == 0 {
            let s = searcher.eval_quiesce(board);
            (s, searcher.last_nodes())
        } else {
            let res = searcher.search(board, &limits);
            (res.score, res.nodes)
        };
        total_nodes += child_nodes;
        // Shift mate distance from child ply 0 to root ply 1 (mate-in-1 => +29999, UCI `mate 1`).
        let score = score_from_tt(score_to_tt(-raw_child, 0), 1);
        board.unmake_move(mv);
        out.push(RootCandidate { mv, score });
    }

    out.sort_by_key(|c| std::cmp::Reverse(c.score));
    (out, total_nodes)
}

/// Picks a move from sorted `candidates` using Gaussian noise + softmax temperature sampling.
pub fn sample_candidate(
    candidates: &[RootCandidate],
    multipv_count: usize,
    noise_cp: u32,
    temp_cp: u32,
    seed: u64,
) -> RootCandidate {
    if candidates.len() <= 1 || (multipv_count <= 1 && noise_cp == 0 && temp_cp == 0) {
        return candidates[0];
    }

    let mut rng = SeededRng::new(seed);
    let k = multipv_count.clamp(1, candidates.len());
    let mut noisy: Vec<(Move, f64, i32)> = candidates[..k]
        .iter()
        .map(|c| {
            let jitter = if noise_cp > 0 {
                rng.next_normal(noise_cp as f64)
            } else {
                0.0
            };
            (c.mv, c.score as f64 + jitter, c.score)
        })
        .collect();

    noisy.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(core::cmp::Ordering::Equal));

    if temp_cp == 0 {
        return RootCandidate { mv: noisy[0].0, score: noisy[0].2 };
    }

    let best = noisy[0].1;
    let temp = temp_cp as f64;
    let weights: Vec<f64> = noisy
        .iter()
        .map(|(_, s, _)| ((s - best) / temp).clamp(-30.0, 0.0).exp())
        .collect();
    let total: f64 = weights.iter().sum();
    let mut pick = rng.next_f64() * total;
    for (i, w) in weights.iter().enumerate() {
        pick -= *w;
        if pick <= 0.0 {
            return RootCandidate { mv: noisy[i].0, score: noisy[i].2 };
        }
    }
    RootCandidate { mv: noisy[0].0, score: noisy[0].2 }
}

/// Scores the top `count` legal root moves at `depth` (sorted best-first, mover POV).
pub fn top_candidates(
    searcher: &mut Searcher,
    board: &mut Board,
    depth: u8,
    max_nodes_per_move: u64,
    count: usize,
) -> (Vec<RootCandidate>, u64) {
    let (mut cands, nodes) = score_root_candidates(searcher, board, depth.clamp(1, 5), max_nodes_per_move);
    cands.truncate(count.max(1));
    (cands, nodes)
}

/// Checks if `mv` is an aimless non-castling king move in the opening (when not in check).
#[inline]
fn is_opening_king_walk(board: &Board, mv: Move) -> bool {
    board.fullmove() <= 10
        && !board.in_check()
        && !mv.is_castle()
        && matches!(board.piece_at(mv.from()), Some((_, Piece::King)))
}

/// Human-calibrated two-tier move selector:
/// - Plays cleanly from a tight centipawn pool on most moves (`1 - slip_prob`).
/// - Applies bounded inaccuracies / blind spots on `slip_prob` of moves.
/// - Takes mate-in-1 reliably for `>= 700` Elo and avoids dumb opening king walks for `>= 650` Elo.
/// - Never stacks heavy Gaussian noise on top of softmax temperature.
fn pick_human_candidate(
    board: &Board,
    candidates: &[RootCandidate],
    knobs: &StrengthKnobs,
    seed: u64,
) -> RootCandidate {
    if candidates.len() <= 1 {
        return candidates[0];
    }
    let best_score = candidates[0].score;
    let elo = if knobs.mistake_elo > 0 { knobs.mistake_elo } else { 1500 };
    let mut rng = SeededRng::new(seed ^ 0xA5A5_5A5A_1234_5678);

    // 1) Take mate-in-1 reliably for developing+ players (and often for mid-beginners).
    if best_score >= MATE_THRESHOLD - 1 {
        if elo >= 700 {
            return candidates[0];
        }
        if elo >= 400 {
            let p_spot = 0.65 + ((elo - 400) as f64 / 300.0) * 0.35;
            if rng.next_f64() < p_spot {
                return candidates[0];
            }
        }
    }

    // 2) Decide whether this ply is a normal solid move or a human slip.
    let base_slip = if knobs.slip_prob_pct > 0 {
        (knobs.slip_prob_pct as f64 / 100.0).clamp(0.0, 0.95)
    } else if elo < 1900 {
        let t = ((1900.0 - elo as f64) / 1800.0).clamp(0.0, 1.0);
        (t * t * 0.72).clamp(0.03, 0.9)
    } else {
        0.0
    };

    // Obvious winning recapture / hanging piece: humans >= 700 rarely ignore it.
    let second_score = candidates.get(1).map(|c| c.score).unwrap_or(-INFINITY);
    let obvious_capture =
        elo >= 700 && candidates[0].mv.is_capture() && (best_score - second_score) >= 180;
    let eff_slip = if obvious_capture {
        base_slip * if elo >= 850 { 0.25 } else { 0.38 }
    } else {
        base_slip
    };
    let is_slip = rng.next_f64() < eff_slip;

    let max_drop = if knobs.max_drop_cp > 0 {
        knobs.max_drop_cp as i32
    } else if elo >= 1500 {
        190
    } else if elo >= 1200 {
        260
    } else if elo >= 850 {
        340
    } else if elo >= 550 {
        520
    } else {
        950
    };

    if is_slip {
        // Mistake pool: apply blind-spot filter + capped drop, avoiding silly opening king walks >= 650.
        let masked = crate::mistake::apply_mistake_model(
            board,
            candidates,
            elo,
            seed,
            max_drop as u16,
        );
        let mut slip_pool: Vec<RootCandidate> = masked
            .into_iter()
            .filter(|c| best_score - c.score <= max_drop)
            .collect();
        if elo >= 650 {
            let sane: Vec<RootCandidate> = slip_pool
                .iter()
                .copied()
                .filter(|c| c.mv == candidates[0].mv || !is_opening_king_walk(board, c.mv))
                .collect();
            if !sane.is_empty() {
                slip_pool = sane;
            }
        }
        if slip_pool.is_empty() {
            slip_pool.push(candidates[0]);
        }
        let slip_temp = if knobs.slip_temp_cp > 0 {
            knobs.slip_temp_cp as u32
        } else {
            (knobs.softmax_temp_cp.saturating_mul(2)).max(90)
        };
        let k = knobs.multipv_count.max(3).min(slip_pool.len());
        // Pure softmax over true scores inside slip pool (no double-noise stacking!).
        return sample_candidate(&slip_pool, k, 0, slip_temp, seed.wrapping_add(17));
    }

    // Normal solid move: pick from tight sensible pool using pure softmax (zero stacked Gaussian noise!).
    let tight_cap = if knobs.tight_cap_cp > 0 {
        knobs.tight_cap_cp as i32
    } else if elo >= 1400 {
        35
    } else if elo >= 850 {
        65
    } else {
        max_drop
    };
    let mut base_pool: Vec<RootCandidate> = candidates
        .iter()
        .copied()
        .take(knobs.multipv_count.max(1))
        .filter(|c| best_score - c.score <= tight_cap)
        .collect();
    if elo >= 650 && base_pool.len() > 1 {
        let sane: Vec<RootCandidate> = base_pool
            .iter()
            .copied()
            .filter(|c| c.mv == candidates[0].mv || !is_opening_king_walk(board, c.mv))
            .collect();
        if !sane.is_empty() {
            base_pool = sane;
        }
    }
    if base_pool.is_empty() {
        return candidates[0];
    }
    let base_temp = knobs.softmax_temp_cp.min(if elo >= 850 { 45 } else { 280 });
    sample_candidate(&base_pool, base_pool.len(), 0, base_temp, seed.wrapping_add(31))
}

/// Runs a strength-limited search using `knobs` while capping by `limits`,
/// also returning the raw top-6 legal root candidates (mover POV, before noise/mistakes)
/// so persona/style selectors can pick signature moves at zero extra search cost.
pub fn search_with_strength_candidates(
    searcher: &mut Searcher,
    board: &mut Board,
    limits: &SearchLimits,
    knobs: &StrengthKnobs,
) -> (SearchResult, Vec<RootCandidate>) {
    // Merge external search limits with bot knob caps.
    let effective_depth = match (limits.max_depth, knobs.max_depth) {
        (Some(a), 0) => Some(a),
        (Some(a), b) => Some(a.min(b)),
        (None, 0) => None,
        (None, b) => Some(b),
    };
    let effective_nodes = match (limits.max_nodes, knobs.max_nodes) {
        (Some(a), 0) => Some(a),
        (Some(a), b) => Some(a.min(b)),
        (None, 0) => None,
        (None, b) => Some(b),
    };

    // Fast path: no MultiPV / noise / softmax / slip weakening -> standard full search with cap.
    if knobs.multipv_count <= 1
        && knobs.eval_noise_cp == 0
        && knobs.softmax_temp_cp == 0
        && knobs.slip_prob_pct == 0
    {
        let mut capped = limits.clone();
        capped.max_depth = effective_depth;
        capped.max_nodes = effective_nodes;
        let res = searcher.search(board, &capped);
        let cands = if res.best_move != Move::NONE {
            vec![RootCandidate { mv: res.best_move, score: res.score }]
        } else {
            vec![]
        };
        return (res, cands);
    }

    let mut legal = MoveList::new();
    board.generate_legal_moves(&mut legal);
    if legal.is_empty() {
        return (
            SearchResult {
                best_move: Move::NONE,
                score: if board.in_check() { mated_in(0) } else { DRAW_SCORE },
                depth: 0,
                seldepth: 0,
                nodes: 0,
                elapsed_ms: 0,
                hashfull: searcher.hashfull(),
                pv: vec![],
            },
            vec![],
        );
    }

    let depth = effective_depth.unwrap_or(2).clamp(1, 5);
    // Only apply per-move node cap when it gives each root move a meaningful search budget.
    let per_move_nodes = effective_nodes
        .map(|n| (n / legal.len().max(1) as u64).max(250))
        .unwrap_or(0);

    let (candidates, nodes) = score_root_candidates(searcher, board, depth, per_move_nodes);
    let top_raw: Vec<RootCandidate> = candidates.iter().copied().take(6).collect();
    let seed = if knobs.rng_seed != 0 {
        knobs.rng_seed
    } else {
        board.hash() ^ (board.fullmove() as u64).wrapping_mul(0x9E37_79B9)
    };
    let picked = if knobs.slip_prob_pct > 0 || (knobs.mistake_elo > 0 && knobs.mistake_elo < 1900) {
        pick_human_candidate(board, &candidates, knobs, seed)
    } else {
        // Legacy explicit-noise fallback (only when mistake_elo == 0 and slip_prob_pct == 0).
        let eff_temp = if knobs.eval_noise_cp > 0 { 0 } else { knobs.softmax_temp_cp };
        sample_candidate(&candidates, knobs.multipv_count, knobs.eval_noise_cp, eff_temp, seed)
    };

    let _ = INFINITY;
    (
        SearchResult {
            best_move: picked.mv,
            score: picked.score,
            depth,
            seldepth: depth,
            nodes,
            elapsed_ms: 1,
            hashfull: searcher.hashfull(),
            pv: vec![picked.mv],
        },
        top_raw,
    )
}

/// Runs a strength-limited search using `knobs` while capping by `limits`.
pub fn search_with_strength(
    searcher: &mut Searcher,
    board: &mut Board,
    limits: &SearchLimits,
    knobs: &StrengthKnobs,
) -> SearchResult {
    search_with_strength_candidates(searcher, board, limits, knobs).0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn softmax_sampling_varies_and_stays_legal() {
        let mut b = Board::startpos();
        let mut s = Searcher::new(8);
        let (cands, _) = score_root_candidates(&mut s, &mut b, 2, 0);
        assert_eq!(cands.len(), 20);

        let mut seen = std::collections::HashSet::new();
        for seed in 1..=30u64 {
            let p = sample_candidate(&cands, 10, 180, 200, seed);
            seen.insert(p.mv.to_uci());
        }
        assert!(seen.len() >= 3, "expected varied moves under high noise/temp, got {seen:?}");
    }

    #[test]
    fn low_elo_knobs_differ_from_high_elo() {
        let floor = StrengthKnobs::from_elo(100);
        let rohan = StrengthKnobs::from_elo(850);
        let strong = StrengthKnobs::from_elo(3000);
        assert!(floor.max_depth == 1 && floor.slip_prob_pct >= 80);
        assert!(rohan.slip_prob_pct > 0 && rohan.slip_prob_pct < floor.slip_prob_pct);
        assert!(rohan.max_drop_cp > 0 && rohan.max_drop_cp <= 600 && rohan.max_drop_cp < floor.max_drop_cp);
        assert_eq!(strong.max_depth, 0);
        assert_eq!(strong.slip_prob_pct, 0);
    }

    #[test]
    fn developing_bot_always_takes_mate_in_one() {
        let mut b = Board::from_fen("6k1/5ppp/8/8/8/8/8/4Q1K1 w - - 0 1").unwrap();
        let mut s = Searcher::new(8);
        let knobs = StrengthKnobs::from_elo(850);
        for seed in 1..=25u64 {
            let mut k = knobs;
            k.rng_seed = seed;
            let res = search_with_strength(&mut s, &mut b, &SearchLimits::default(), &k);
            assert_eq!(res.best_move.to_uci(), "e1e8", "850 bot missed mate-in-1 on seed {seed}");
        }
    }

    #[test]
    fn top_candidates_returns_sorted_legal_moves() {
        let mut b = Board::startpos();
        let mut s = Searcher::new(8);
        let (cands, _) = top_candidates(&mut s, &mut b, 2, 0, 5);
        assert_eq!(cands.len(), 5);
        for w in cands.windows(2) {
            assert!(w[0].score >= w[1].score);
        }
        let mut legal = MoveList::new();
        b.generate_legal_moves(&mut legal);
        for c in cands {
            assert!(legal.as_slice().contains(&c.mv));
        }
    }

    #[test]
    fn score_root_candidates_reports_mate_in_one_and_nodes_at_depth_one() {
        let mut b = Board::from_fen("6k1/5ppp/8/8/8/8/8/4Q1K1 w - - 0 1").unwrap();
        let mut s = Searcher::new(8);
        let (cands, nodes) = score_root_candidates(&mut s, &mut b, 1, 0);
        assert!(nodes > 0, "expected non-zero nodes for depth-1 root scoring");
        assert_eq!(cands[0].mv.to_uci(), "e1e8");
        assert_eq!(crate::score::score_to_mate_moves(cands[0].score), Some(1));
    }

    #[test]
    fn eval_quiesce_scores_stalemate_as_draw_and_ignores_stale_tt() {
        // Stalemate: Black king h8, White queen g6, White king f6, Black to move.
        let mut stale = Board::from_fen("7k/8/5KQ1/8/8/8/8/8 b - - 0 1").unwrap();
        let mut s = Searcher::new(8);
        assert_eq!(s.eval_quiesce(&mut stale), DRAW_SCORE);

        // Non-terminal position: poison TT with a bogus exact score and confirm pure qsearch ignores it.
        let mut quiet = Board::from_fen("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1").unwrap();
        let baseline = s.eval_quiesce(&mut quiet);
        assert_ne!(baseline, 12_345);
        s.tt_store_for_test(quiet.hash(), 8, 12_345);
        assert_eq!(s.eval_quiesce(&mut quiet), baseline);
    }

    #[test]
    fn smp_search_does_not_poison_stop_flag() {
        use std::sync::{
            atomic::{AtomicBool, Ordering},
            Arc,
        };

        let mut b = Board::startpos();
        let mut s = Searcher::new(8);
        let ext_stop = Arc::new(AtomicBool::new(false));
        s.set_stop_flag(Arc::clone(&ext_stop));

        let smp = s.search_smp_with_info(&mut b, &SearchLimits { max_depth: Some(4), ..SearchLimits::default() }, 2, |_| {});
        assert!(smp.nodes > 0);
        assert!(!ext_stop.load(Ordering::Relaxed), "SMP search must not mutate caller stop flag");

        // Subsequent depth>=2 root candidate search must not abort with all-zero scores.
        let mut tac = Board::from_fen("6k1/5ppp/8/8/8/8/8/4Q1K1 w - - 0 1").unwrap();
        let (cands, nodes) = top_candidates(&mut s, &mut tac, 2, 0, 5);
        assert!(nodes > 0, "top_candidates aborted with 0 nodes after SMP search");
        assert_eq!(cands[0].mv.to_uci(), "e1e8");
        assert!(
            cands[0].score >= MATE_THRESHOLD - 1,
            "expected forced mate-in-1 score, got {}",
            cands[0].score
        );
    }
}
