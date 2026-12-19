//! Score constants, mate-distance helpers, and Phase 2 baseline material evaluation.

use vyuha_core::{Board, Color, Piece};

pub const INFINITY: i32 = 32_000;
pub const MATE_SCORE: i32 = 30_000;
pub const MATE_THRESHOLD: i32 = 29_000;
pub const DRAW_SCORE: i32 = 0;

/// Standard centipawn material values used by Phase 2 search and MVV-LVA/SEE.
pub const PIECE_VALUES: [i32; 6] = [100, 320, 330, 500, 900, 20_000];

#[inline(always)]
pub const fn piece_value(piece: Piece) -> i32 {
    PIECE_VALUES[piece.index()]
}

#[inline(always)]
pub const fn is_mate_score(score: i32) -> bool {
    score > MATE_THRESHOLD || score < -MATE_THRESHOLD
}

#[inline(always)]
pub const fn mate_in(ply: usize) -> i32 {
    MATE_SCORE - ply as i32
}

#[inline(always)]
pub const fn mated_in(ply: usize) -> i32 {
    -MATE_SCORE + ply as i32
}

/// Converts a search score relative to root into a TT score relative to the current node.
#[inline(always)]
pub const fn score_to_tt(score: i32, ply: usize) -> i16 {
    if score > MATE_THRESHOLD {
        (score + ply as i32) as i16
    } else if score < -MATE_THRESHOLD {
        (score - ply as i32) as i16
    } else {
        score as i16
    }
}

/// Converts a TT score back to a search score relative to root.
#[inline(always)]
pub const fn score_from_tt(score: i16, ply: usize) -> i32 {
    let s = score as i32;
    if s > MATE_THRESHOLD {
        s - ply as i32
    } else if s < -MATE_THRESHOLD {
        s + ply as i32
    } else {
        s
    }
}

/// Converts a mate score to UCI `mate N` (positive = side to move mates in N moves).
pub fn score_to_mate_moves(score: i32) -> Option<i32> {
    if score > MATE_THRESHOLD {
        let plies = MATE_SCORE - score;
        Some((plies + 1) / 2)
    } else if score < -MATE_THRESHOLD {
        let plies = MATE_SCORE + score;
        Some(-((plies + 1) / 2))
    } else {
        None
    }
}

/// Simple material-only static evaluation from the perspective of `board.side()`.
#[inline]
pub fn eval_material(board: &Board) -> i32 {
    let mut white = 0i32;
    let mut black = 0i32;
    for p in [Piece::Pawn, Piece::Knight, Piece::Bishop, Piece::Rook, Piece::Queen] {
        let val = piece_value(p);
        white += board.piece_bb(Color::White, p).count() as i32 * val;
        black += board.piece_bb(Color::Black, p).count() as i32 * val;
    }
    let score = white - black;
    match board.side() {
        Color::White => score,
        Color::Black => -score,
    }
}
