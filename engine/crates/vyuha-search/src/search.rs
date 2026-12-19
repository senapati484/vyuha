//! Phase 2.1 baseline: Negamax with alpha-beta, material evaluation, mate & draw scoring.

use std::time::Instant;
use vyuha_core::{Board, Move, MoveList};

use crate::score::{mated_in, eval_material, DRAW_SCORE, INFINITY};

/// Search termination constraints.
#[derive(Clone, Debug, Default)]
pub struct SearchLimits {
    pub max_depth: Option<u8>,
    pub max_nodes: Option<u64>,
    pub movetime_ms: Option<u64>,
    pub wtime_ms: Option<u64>,
    pub btime_ms: Option<u64>,
    pub winc_ms: Option<u64>,
    pub binc_ms: Option<u64>,
    pub movestogo: Option<u64>,
    pub move_overhead_ms: u64,
    pub infinite: bool,
}

impl SearchLimits {
    pub fn fixed_depth(depth: u8) -> Self {
        Self {
            max_depth: Some(depth),
            ..Self::default()
        }
    }

    pub fn fixed_nodes(nodes: u64) -> Self {
        Self {
            max_nodes: Some(nodes),
            ..Self::default()
        }
    }

    pub fn movetime(ms: u64) -> Self {
        Self {
            movetime_ms: Some(ms),
            ..Self::default()
        }
    }
}

/// Result returned by a completed search.
#[derive(Clone, Debug)]
pub struct SearchResult {
    pub best_move: Move,
    pub score: i32,
    pub depth: u8,
    pub seldepth: u8,
    pub nodes: u64,
    pub elapsed_ms: u64,
    pub pv: Vec<Move>,
}

pub struct Searcher {
    nodes: u64,
    seldepth: u8,
}

impl Searcher {
    pub fn new(_hash_mb: usize) -> Self {
        Self {
            nodes: 0,
            seldepth: 0,
        }
    }

    pub fn clear(&mut self) {
        self.nodes = 0;
        self.seldepth = 0;
    }

    pub fn search(&mut self, board: &mut Board, limits: &SearchLimits) -> SearchResult {
        self.nodes = 0;
        self.seldepth = 0;
        let depth = limits.max_depth.unwrap_or(4);
        let start = Instant::now();

        let (score, best_move) = self.negamax_root(board, depth);
        let elapsed_ms = start.elapsed().as_millis() as u64;

        SearchResult {
            best_move,
            score,
            depth,
            seldepth: self.seldepth,
            nodes: self.nodes,
            elapsed_ms,
            pv: if best_move.is_none() { vec![] } else { vec![best_move] },
        }
    }

    fn negamax_root(&mut self, board: &mut Board, depth: u8) -> (i32, Move) {
        let mut moves = MoveList::new();
        board.generate_legal_moves(&mut moves);
        if moves.is_empty() {
            return (if board.in_check() { mated_in(0) } else { DRAW_SCORE }, Move::NONE);
        }

        let mut alpha = -INFINITY;
        let beta = INFINITY;
        let mut best_score = -INFINITY;
        let mut best_move = moves.get(0);

        for &mv in moves.as_slice() {
            board.make_move(mv);
            let score = -self.negamax(board, depth.saturating_sub(1), 1, -beta, -alpha);
            board.unmake_move(mv);

            if score > best_score {
                best_score = score;
                best_move = mv;
                if score > alpha {
                    alpha = score;
                }
            }
        }
        (best_score, best_move)
    }

    fn negamax(&mut self, board: &mut Board, depth: u8, ply: usize, mut alpha: i32, beta: i32) -> i32 {
        self.nodes += 1;
        if ply as u8 > self.seldepth {
            self.seldepth = ply as u8;
        }

        let mut moves = MoveList::new();
        board.generate_legal_moves(&mut moves);

        // Checkmate / stalemate priority over 50-move/repetition draws.
        if moves.is_empty() {
            return if board.in_check() {
                mated_in(ply)
            } else {
                DRAW_SCORE
            };
        }

        if ply > 0 && (board.is_fifty_move_draw() || board.is_repetition(1) || board.is_insufficient_material()) {
            return DRAW_SCORE;
        }

        if depth == 0 {
            return eval_material(board);
        }

        let mut best_score = -INFINITY;
        for &mv in moves.as_slice() {
            board.make_move(mv);
            let score = -self.negamax(board, depth - 1, ply + 1, -beta, -alpha);
            board.unmake_move(mv);

            if score > best_score {
                best_score = score;
            }
            if score > alpha {
                alpha = score;
            }
            if alpha >= beta {
                break;
            }
        }
        best_score
    }
}
