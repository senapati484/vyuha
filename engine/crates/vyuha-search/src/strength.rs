//! Strength limiting knobs, MultiPV root scoring, and softmax move sampling.
//!
//! Full-strength search remains completely untouched when `limit_strength` is disabled.
//! Phase 8 layers human-like tactical blind spots cleanly on top of `CandidateMove`.

use vyuha_core::{Board, Move, MoveList};

use crate::score::{mated_in, DRAW_SCORE, INFINITY};
use crate::search::{SearchLimits, SearchResult, Searcher};

/// Knobs controlling playing strength and personality weakening.
#[derive(Copy, Clone, Debug)]
pub struct StrengthKnobs {
    pub max_depth: u8,         // 0 = unlimited
    pub max_nodes: u64,        // 0 = unlimited
    pub eval_noise_cp: u32,    // 0 = deterministic
    pub multipv_count: usize,  // 1 = pick top move only
    pub softmax_temp_cp: u32,  // 0 = deterministic argmax
    pub book_max_ply: u8,      // opening book ply depth (reserved for book lookup)
    pub rng_seed: u64,         // deterministic seed when non-zero
    pub mistake_elo: u16,      // 0 = disabled, <1900 applies human-style blind spots
}

impl Default for StrengthKnobs {
    fn default() -> Self {
        Self::full_strength()
    }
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
        }
    }

    /// Initial heuristic seed mapping `UCI_Elo` (250..=3200) to search knobs.
    /// Production ratings are measured and stored in `docs/ladder.json`.
    pub fn from_elo(elo: u16) -> Self {
        let e = elo.clamp(250, 3200);
        match e {
            ..=400 => Self { max_depth: 1, max_nodes: 0, eval_noise_cp: 260, multipv_count: 10, softmax_temp_cp: 220, book_max_ply: 0, rng_seed: 0, mistake_elo: e },
            401..=650 => Self { max_depth: 1, max_nodes: 0, eval_noise_cp: 160, multipv_count: 8, softmax_temp_cp: 140, book_max_ply: 2, rng_seed: 0, mistake_elo: e },
            651..=900 => Self { max_depth: 2, max_nodes: 0, eval_noise_cp: 110, multipv_count: 6, softmax_temp_cp: 95, book_max_ply: 3, rng_seed: 0, mistake_elo: e },
            901..=1150 => Self { max_depth: 2, max_nodes: 0, eval_noise_cp: 65, multipv_count: 5, softmax_temp_cp: 65, book_max_ply: 4, rng_seed: 0, mistake_elo: e },
            1151..=1400 => Self { max_depth: 3, max_nodes: 0, eval_noise_cp: 40, multipv_count: 4, softmax_temp_cp: 45, book_max_ply: 6, rng_seed: 0, mistake_elo: e },
            1401..=1650 => Self { max_depth: 4, max_nodes: 2_500, eval_noise_cp: 25, multipv_count: 3, softmax_temp_cp: 30, book_max_ply: 8, rng_seed: 0, mistake_elo: e },
            1651..=1900 => Self { max_depth: 5, max_nodes: 8_000, eval_noise_cp: 15, multipv_count: 3, softmax_temp_cp: 20, book_max_ply: 8, rng_seed: 0, mistake_elo: 0 },
            1901..=2150 => Self { max_depth: 6, max_nodes: 28_000, eval_noise_cp: 8, multipv_count: 2, softmax_temp_cp: 12, book_max_ply: 10, rng_seed: 0, mistake_elo: 0 },
            2151..=2450 => Self { max_depth: 8, max_nodes: 100_000, eval_noise_cp: 0, multipv_count: 1, softmax_temp_cp: 0, book_max_ply: 12, rng_seed: 0, mistake_elo: 0 },
            2451..=2800 => Self { max_depth: 10, max_nodes: 350_000, eval_noise_cp: 0, multipv_count: 1, softmax_temp_cp: 0, book_max_ply: 14, rng_seed: 0, mistake_elo: 0 },
            _ => Self::full_strength(),
        }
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
        let score = if child_depth == 0 {
            -crate::eval::evaluate(board)
        } else {
            let res = searcher.search(board, &limits);
            total_nodes += res.nodes;
            -res.score
        };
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

    // Fast path: no MultiPV / noise / softmax weakening -> standard full search with cap.
    if knobs.multipv_count <= 1 && knobs.eval_noise_cp == 0 && knobs.softmax_temp_cp == 0 {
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
    let effective_candidates = if knobs.mistake_elo > 0 && knobs.mistake_elo < 1900 {
        crate::mistake::apply_mistake_model(board, &candidates, knobs.mistake_elo, seed)
    } else {
        candidates
    };
    let picked = sample_candidate(
        &effective_candidates,
        knobs.multipv_count,
        knobs.eval_noise_cp,
        knobs.softmax_temp_cp,
        seed,
    );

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
        let weak = StrengthKnobs::from_elo(400);
        let strong = StrengthKnobs::from_elo(3000);
        assert!(weak.max_depth <= 2);
        assert!(weak.eval_noise_cp > 0);
        assert_eq!(strong.max_depth, 0);
        assert_eq!(strong.eval_noise_cp, 0);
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
}
