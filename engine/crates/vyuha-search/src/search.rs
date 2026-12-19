//! Phase 2.2: Iterative deepening, time manager, atomic stop flag, and triangular PV table.

use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use vyuha_core::{Board, Color, Move, MoveList};

use crate::score::{eval_material, mated_in, piece_value, DRAW_SCORE, INFINITY};
use crate::see::see_ge;
use crate::time::{TimeManager, MAX_PLY};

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

/// Triangular principal variation table.
pub struct PvTable {
    len: [usize; MAX_PLY],
    table: [[Move; MAX_PLY]; MAX_PLY],
}

impl Default for PvTable {
    fn default() -> Self {
        Self::new()
    }
}

impl PvTable {
    pub fn new() -> Self {
        Self {
            len: [0; MAX_PLY],
            table: [[Move::NONE; MAX_PLY]; MAX_PLY],
        }
    }

    #[inline(always)]
    pub fn clear_ply(&mut self, ply: usize) {
        self.len[ply] = 0;
    }

    #[inline(always)]
    pub fn update(&mut self, ply: usize, mv: Move) {
        self.table[ply][0] = mv;
        let child_len = if ply + 1 < MAX_PLY { self.len[ply + 1] } else { 0 };
        let max_copy = child_len.min(MAX_PLY - 1 - ply);
        for i in 0..max_copy {
            self.table[ply][i + 1] = self.table[ply + 1][i];
        }
        self.len[ply] = max_copy + 1;
    }

    pub fn root_pv(&self) -> Vec<Move> {
        self.table[0][..self.len[0]].to_vec()
    }
}

pub struct Searcher {
    nodes: u64,
    seldepth: u8,
    pv: PvTable,
    stop_flag: Option<Arc<AtomicBool>>,
    tm: TimeManager,
}

impl Searcher {
    pub fn new(_hash_mb: usize) -> Self {
        Self {
            nodes: 0,
            seldepth: 0,
            pv: PvTable::new(),
            stop_flag: None,
            tm: TimeManager::new(&SearchLimits::default(), true, None),
        }
    }

    pub fn set_stop_flag(&mut self, flag: Arc<AtomicBool>) {
        self.stop_flag = Some(flag);
    }

    pub fn clear(&mut self) {
        self.nodes = 0;
        self.seldepth = 0;
        self.pv = PvTable::new();
    }

    pub fn search(&mut self, board: &mut Board, limits: &SearchLimits) -> SearchResult {
        self.nodes = 0;
        self.seldepth = 0;
        self.pv = PvTable::new();
        self.tm = TimeManager::new(limits, board.side() == Color::White, self.stop_flag.clone());

        let max_depth = limits.max_depth.unwrap_or((MAX_PLY - 1) as u8).min((MAX_PLY - 1) as u8);
        let mut best_score = 0;
        let mut completed_depth = 0;
        let mut best_pv = Vec::new();

        // Fallback legal move so even an immediate abort returns a legal move.
        let mut root_moves = MoveList::new();
        board.generate_legal_moves(&mut root_moves);
        if root_moves.is_empty() {
            return SearchResult {
                best_move: Move::NONE,
                score: if board.in_check() { mated_in(0) } else { DRAW_SCORE },
                depth: 0,
                seldepth: 0,
                nodes: 0,
                elapsed_ms: 0,
                pv: vec![],
            };
        }
        let mut best_move = root_moves.get(0);

        for depth in 1..=max_depth {
            self.pv.clear_ply(0);
            let score = self.negamax(board, depth, 0, -INFINITY, INFINITY);
            if self.tm.aborted && depth > 1 {
                break;
            }
            best_score = score;
            completed_depth = depth;
            best_pv = self.pv.root_pv();
            if let Some(&m) = best_pv.first() {
                best_move = m;
            }
            if self.tm.should_stop_soft(self.nodes) {
                break;
            }
        }

        SearchResult {
            best_move,
            score: best_score,
            depth: completed_depth,
            seldepth: self.seldepth,
            nodes: self.nodes,
            elapsed_ms: self.tm.elapsed_ms(),
            pv: best_pv,
        }
    }

    fn negamax(&mut self, board: &mut Board, depth: u8, ply: usize, mut alpha: i32, beta: i32) -> i32 {
        if self.tm.check_abort(self.nodes) {
            return 0;
        }
        self.nodes += 1;
        if ply as u8 > self.seldepth {
            self.seldepth = ply as u8;
        }
        if ply >= MAX_PLY - 1 {
            return eval_material(board);
        }

        self.pv.clear_ply(ply);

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
            return self.qsearch(board, ply, 0, alpha, beta);
        }

        let mut best_score = -INFINITY;
        for &mv in moves.as_slice() {
            board.make_move(mv);
            let score = -self.negamax(board, depth - 1, ply + 1, -beta, -alpha);
            board.unmake_move(mv);

            if self.tm.aborted {
                return 0;
            }
            if score > best_score {
                best_score = score;
                if score > alpha {
                    alpha = score;
                    self.pv.update(ply, mv);
                    if alpha >= beta {
                        break;
                    }
                }
            }
        }
        best_score
    }

    /// Quiescence search: resolves tactical captures and promotions to avoid the horizon effect.
    fn qsearch(&mut self, board: &mut Board, ply: usize, qply: u8, mut alpha: i32, beta: i32) -> i32 {
        if self.tm.check_abort(self.nodes) {
            return 0;
        }
        self.nodes += 1;
        if ply as u8 > self.seldepth {
            self.seldepth = ply as u8;
        }
        if ply >= MAX_PLY - 1 || qply >= 12 {
            return eval_material(board);
        }
        if board.is_fifty_move_draw() || board.is_repetition(1) || board.is_insufficient_material() {
            return DRAW_SCORE;
        }

        let in_check = board.in_check();
        if in_check {
            // In check we must consider all legal evasions (cannot stand pat).
            let mut moves = MoveList::new();
            board.generate_legal_moves(&mut moves);
            if moves.is_empty() {
                return mated_in(ply);
            }
            let mut best_score = -INFINITY;
            for &mv in moves.as_slice() {
                board.make_move(mv);
                let score = -self.qsearch(board, ply + 1, qply + 1, -beta, -alpha);
                board.unmake_move(mv);
                if self.tm.aborted {
                    return 0;
                }
                if score > best_score {
                    best_score = score;
                    if score > alpha {
                        alpha = score;
                        if alpha >= beta {
                            break;
                        }
                    }
                }
            }
            return best_score;
        }

        let stand_pat = eval_material(board);
        if stand_pat >= beta {
            return beta;
        }
        if stand_pat > alpha {
            alpha = stand_pat;
        }

        // Big delta pruning: even winning a queen + margin cannot reach alpha.
        const DELTA_MARGIN: i32 = 200;
        if stand_pat + 900 + DELTA_MARGIN < alpha {
            return alpha;
        }

        let mut captures = MoveList::new();
        board.generate_legal_captures(&mut captures);
        let mut best_score = stand_pat;

        for &mv in captures.as_slice() {
            // Skip clearly losing captures unless it's a promotion.
            if !mv.is_promotion() {
                let victim_val = if mv.is_en_passant() {
                    piece_value(vyuha_core::Piece::Pawn)
                } else if let Some((_, p)) = board.piece_at(mv.to()) {
                    piece_value(p)
                } else {
                    0
                };
                if stand_pat + victim_val + DELTA_MARGIN < alpha {
                    continue;
                }
                if !see_ge(board, mv, 0) {
                    continue;
                }
            }

            board.make_move(mv);
            let score = -self.qsearch(board, ply + 1, qply + 1, -beta, -alpha);
            board.unmake_move(mv);

            if self.tm.aborted {
                return 0;
            }
            if score > best_score {
                best_score = score;
                if score > alpha {
                    alpha = score;
                    if alpha >= beta {
                        break;
                    }
                }
            }
        }
        best_score
    }
}
