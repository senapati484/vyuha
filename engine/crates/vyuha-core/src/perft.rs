//! Perft (performance test) with bulk counting at depth 1.

use crate::board::Board;
use crate::types::{Move, MoveList};

/// Counts leaf nodes at `depth` from the given board position.
pub fn perft(board: &mut Board, depth: u32) -> u64 {
    if depth == 0 {
        return 1;
    }
    let mut list = MoveList::new();
    board.generate_legal_moves(&mut list);
    if depth == 1 {
        return list.len() as u64;
    }
    let mut nodes = 0u64;
    for &mv in list.as_slice() {
        board.make_move(mv);
        nodes += perft(board, depth - 1);
        board.unmake_move(mv);
    }
    nodes
}

/// Returns per-root-move perft counts (useful for diagnosing movegen discrepancies).
pub fn perft_divide(board: &mut Board, depth: u32) -> Vec<(Move, u64)> {
    let mut list = MoveList::new();
    board.generate_legal_moves(&mut list);
    let mut out = Vec::with_capacity(list.len());
    for &mv in list.as_slice() {
        board.make_move(mv);
        let count = if depth <= 1 { 1 } else { perft(board, depth - 1) };
        board.unmake_move(mv);
        out.push((mv, count));
    }
    out
}
