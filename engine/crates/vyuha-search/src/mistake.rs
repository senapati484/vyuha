//! Human-style mistake model for bots under 1900 Elo.
//!
//! Instead of pure random noise, masks candidate root moves exhibiting specific
//! human tactical blind spots with Elo-dependent probability, and falls back to
//! plausible top-N moves rather than arbitrary illegal-looking blunders.

use vyuha_core::{Board, Color, Move, Piece};

use crate::strength::RootCandidate;
use crate::trace::piece_attacks;

/// Per-bot tactical blind-spot probabilities (0.0 ..= 0.85).
#[derive(Copy, Clone, Debug, Default)]
pub struct BlindSpots {
    pub long_range_capture: f64,
    pub knight_fork: f64,
    pub discovered_check: f64,
    pub back_rank_check: f64,
}

impl BlindSpots {
    pub fn for_elo(elo: u16) -> Self {
        if elo >= 1900 {
            return Self::default();
        }
        // Smooth linear taper from heavy (250) to zero (1900).
        let t = ((1900.0 - elo.max(250) as f64) / (1900.0 - 250.0)).clamp(0.0, 1.0);
        Self {
            long_range_capture: 0.45 * t,
            knight_fork: 0.55 * t,
            discovered_check: 0.60 * t,
            back_rank_check: 0.40 * t,
        }
    }
}

/// Checks whether `mv` matches a specific human blind-spot tactical pattern.
pub fn blind_spot_probability(board: &Board, mv: Move, spots: &BlindSpots) -> f64 {
    let mut prob = 0.0f64;
    let from = mv.from();
    let to = mv.to();
    let mover = board.side();
    let enemy = mover.flip();
    let piece = board.piece_at(from).map(|(_, p)| p);

    // 1) Long-range diagonal/file capture (>= 4 squares distance)
    if mv.is_capture() {
        let df = (from.file() as i32 - to.file() as i32).abs();
        let dr = (from.rank() as i32 - to.rank() as i32).abs();
        if df.max(dr) >= 4 && matches!(piece, Some(Piece::Bishop | Piece::Rook | Piece::Queen)) {
            prob = prob.max(spots.long_range_capture);
        }
    }

    let mut after = board.clone();
    after.make_move(mv);

    // 2) Discovered check
    if after.in_check() && !after.checkers().contains(to) {
        prob = prob.max(spots.discovered_check);
    }

    // 3) Back-rank check
    let back_rank = match enemy {
        Color::White => 0,
        Color::Black => 7,
    };
    if after.in_check()
        && after.king_square(enemy).rank() == back_rank
        && to.rank() == back_rank
        && matches!(piece, Some(Piece::Rook | Piece::Queen))
    {
        prob = prob.max(spots.back_rank_check);
    }

    // 4) Knight fork
    if piece == Some(Piece::Knight) {
        let mut att = piece_attacks(&after, mover, Piece::Knight, to) & after.occ(enemy);
        let mut valuable = 0u32;
        while att.any() {
            let sq = att.pop_lsb();
            if let Some((_, ep)) = after.piece_at(sq) {
                if !matches!(ep, Piece::Pawn) {
                    valuable += 1;
                }
            }
        }
        if valuable >= 2 {
            prob = prob.max(spots.knight_fork);
        }
    }

    prob
}

/// Applies blind-spot masking to sorted root `candidates`.
/// Never drops mate-in-1 for >= 700 Elo, never leaves the candidate list empty,
/// and enforces realistic Elo-scaled centipawn blunder caps.
pub fn apply_mistake_model(
    board: &Board,
    candidates: &[RootCandidate],
    elo: u16,
    seed: u64,
    max_drop_override: u16,
) -> Vec<RootCandidate> {
    if elo >= 1900 || candidates.len() <= 1 {
        return candidates.to_vec();
    }
    let best_score = candidates[0].score;
    // Never mask a forced mate-in-1 for developing players (>= 700 Elo).
    if elo >= 700 && best_score >= crate::score::MATE_THRESHOLD - 1 {
        return vec![candidates[0]];
    }

    let spots = BlindSpots::for_elo(elo);
    let max_drop = if max_drop_override > 0 {
        max_drop_override as i32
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

    // Obvious tactical recapture / hanging queen-rook capture: dramatically lower blind-spot rate for >= 700 Elo.
    let second_score = candidates.get(1).map(|c| c.score).unwrap_or(-30_000);
    let obvious_capture = elo >= 700
        && candidates[0].mv.is_capture()
        && (best_score - second_score) >= 180;
    let spot_scale = if obvious_capture { 0.2 } else { 1.0 };

    let mut state = if seed == 0 { 0xCAFE_BABE_1234_5678 } else { seed };
    let mut next_unit = || {
        state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        ((z ^ (z >> 31)) >> 11) as f64 * (1.0 / ((1u64 << 53) as f64))
    };

    let pool_limit = if elo < 600 { 28 } else if elo < 1000 { 16 } else { 12 };
    let within_drop: Vec<RootCandidate> = candidates
        .iter()
        .copied()
        .take(pool_limit)
        .filter(|c| best_score - c.score <= max_drop)
        .collect();
    let pool = if within_drop.is_empty() {
        vec![candidates[0]]
    } else {
        within_drop
    };

    let filtered: Vec<RootCandidate> = pool
        .iter()
        .copied()
        .filter(|c| {
            // Never blind-spot the only move that keeps the position alive (>250cp worse otherwise).
            if pool.len() == 1 {
                return true;
            }
            let p_miss = blind_spot_probability(board, c.mv, &spots) * spot_scale;
            if p_miss <= 0.0 {
                return true;
            }
            next_unit() >= p_miss
        })
        .collect();

    if filtered.is_empty() {
        pool.into_iter().take(2).collect()
    } else {
        filtered
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blind_spots_zero_at_1900_plus_and_active_below() {
        let high = BlindSpots::for_elo(2000);
        assert_eq!(high.long_range_capture, 0.0);
        assert_eq!(high.knight_fork, 0.0);

        let low = BlindSpots::for_elo(800);
        let mid = BlindSpots::for_elo(1500);
        assert!(low.knight_fork > mid.knight_fork);
        assert!(mid.discovered_check > 0.0);
    }

    #[test]
    fn tags_long_range_capture_and_knight_fork() {
        let b = Board::from_fen("1r3k2/8/8/4N3/8/8/8/4K3 w - - 0 1").unwrap();
        let fork = Move::from_uci(&b, "e5d7").unwrap();
        let p = blind_spot_probability(&b, fork, &BlindSpots::for_elo(800));
        assert!(p > 0.25);

        let b2 = Board::from_fen("k6r/8/8/8/8/8/8/B3K3 w - - 0 1").unwrap();
        let long_cap = Move::from_uci(&b2, "a1h8").unwrap();
        let p2 = blind_spot_probability(&b2, long_cap, &BlindSpots::for_elo(800));
        assert!(p2 > 0.2);
    }
}
