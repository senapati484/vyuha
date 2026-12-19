//! Phase 2.4: Transposition table + staged move ordering (TT, SEE/MVV-LVA, promos, killers, history).

use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use vyuha_core::{Board, Color, Move, MoveList, Piece};

use crate::ordering::{pick_next_move, score_captures, score_moves, MoveHeuristics};
use crate::score::{eval_material, mated_in, piece_value, DRAW_SCORE, INFINITY};
use crate::see::see_ge;
use crate::time::{TimeManager, MAX_PLY};
use crate::tt::{Bound, TranspositionTable};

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
    pub hashfull: u32,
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
    tt: TranspositionTable,
    heuristics: MoveHeuristics,
    stop_flag: Option<Arc<AtomicBool>>,
    tm: TimeManager,
}

impl Searcher {
    pub fn new(hash_mb: usize) -> Self {
        Self {
            nodes: 0,
            seldepth: 0,
            pv: PvTable::new(),
            tt: TranspositionTable::new(hash_mb),
            heuristics: MoveHeuristics::new(),
            stop_flag: None,
            tm: TimeManager::new(&SearchLimits::default(), true, None),
        }
    }

    pub fn set_stop_flag(&mut self, flag: Arc<AtomicBool>) {
        self.stop_flag = Some(flag);
    }

    pub fn resize_tt(&mut self, mb: usize) {
        self.tt.resize(mb);
    }

    pub fn hashfull(&self) -> u32 {
        self.tt.hashfull()
    }

    pub fn clear(&mut self) {
        self.nodes = 0;
        self.seldepth = 0;
        self.pv = PvTable::new();
        self.tt.clear();
        self.heuristics.clear();
    }

    pub fn search(&mut self, board: &mut Board, limits: &SearchLimits) -> SearchResult {
        self.nodes = 0;
        self.seldepth = 0;
        self.pv = PvTable::new();
        self.tt.new_search();
        self.heuristics.age_history();
        self.tm = TimeManager::new(limits, board.side() == Color::White, self.stop_flag.clone());

        let max_depth = limits.max_depth.unwrap_or((MAX_PLY - 1) as u8).min((MAX_PLY - 1) as u8);
        let mut best_score = 0;
        let mut completed_depth = 0;
        let mut best_pv = Vec::new();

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
                hashfull: self.tt.hashfull(),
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
            hashfull: self.tt.hashfull(),
            pv: best_pv,
        }
    }

    fn negamax(&mut self, board: &mut Board, depth: u8, ply: usize, mut alpha: i32, beta: i32) -> i32 {
        if self.tm.check_abort(self.nodes) {
            return 0;
        }
        let orig_alpha = alpha;
        let is_root = ply == 0;
        let is_pv = beta - alpha > 1;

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

        // Checkmate / stalemate priority over 50-move / repetition draws.
        if moves.is_empty() {
            return if board.in_check() {
                mated_in(ply)
            } else {
                DRAW_SCORE
            };
        }

        // Check draws BEFORE TT cutoff.
        if !is_root && (board.is_fifty_move_draw() || board.is_repetition(1) || board.is_insufficient_material()) {
            return DRAW_SCORE;
        }

        let hash = board.hash();
        let mut tt_move = Move::NONE;
        if let Some(entry) = self.tt.probe(hash, ply) {
            tt_move = entry.best_move;
            if !is_pv && entry.depth >= depth as i8 {
                match entry.bound {
                    Bound::Exact => return entry.score,
                    Bound::Lower if entry.score >= beta => return entry.score,
                    Bound::Upper if entry.score <= alpha => return entry.score,
                    _ => {}
                }
            }
        }

        if depth == 0 {
            return self.qsearch(board, ply, 0, alpha, beta);
        }

        let mut scores = [0i32; 256];
        score_moves(board, &moves, &mut scores, &self.heuristics, tt_move, ply);

        let mut best_score = -INFINITY;
        let mut best_move = Move::NONE;

        for i in 0..moves.len() {
            let mv = pick_next_move(&mut moves, &mut scores, i);
            board.make_move(mv);

            let score = if i == 0 {
                // Full window on the first (likely best) move.
                -self.negamax(board, depth - 1, ply + 1, -beta, -alpha)
            } else {
                // Principal Variation Search: zero-window probe first, re-search on fail-high.
                let mut s = -self.negamax(board, depth - 1, ply + 1, -alpha - 1, -alpha);
                if s > alpha && s < beta {
                    s = -self.negamax(board, depth - 1, ply + 1, -beta, -alpha);
                }
                s
            };
            board.unmake_move(mv);

            if self.tm.aborted {
                return 0;
            }
            if score > best_score {
                best_score = score;
                best_move = mv;
                if score > alpha {
                    alpha = score;
                    self.pv.update(ply, mv);
                    if alpha >= beta {
                        if !mv.is_capture() && !mv.is_promotion() {
                            self.heuristics.record_killer(ply, mv);
                            let bonus = (depth as i32) * (depth as i32);
                            self.heuristics.update_history(board.side(), mv, bonus);
                            // Penalize earlier quiet moves that failed to cause a cutoff.
                            for j in 0..i {
                                let prev = moves.get(j);
                                if !prev.is_capture() && !prev.is_promotion() {
                                    self.heuristics.update_history(board.side(), prev, -bonus);
                                }
                            }
                        }
                        break;
                    }
                }
            }
        }

        let bound = if best_score <= orig_alpha {
            Bound::Upper
        } else if best_score >= beta {
            Bound::Lower
        } else {
            Bound::Exact
        };
        self.tt.store(hash, depth as i8, best_score, bound, best_move, ply);

        best_score
    }

    /// Quiescence search with TT move ordering, MVV-LVA, SEE pruning, and delta pruning.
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

        let hash = board.hash();
        let mut tt_move = Move::NONE;
        if let Some(entry) = self.tt.probe(hash, ply) {
            tt_move = entry.best_move;
            match entry.bound {
                Bound::Exact => return entry.score,
                Bound::Lower if entry.score >= beta => return entry.score,
                Bound::Upper if entry.score <= alpha => return entry.score,
                _ => {}
            }
        }

        let in_check = board.in_check();
        if in_check {
            let mut moves = MoveList::new();
            board.generate_legal_moves(&mut moves);
            if moves.is_empty() {
                return mated_in(ply);
            }
            let mut scores = [0i32; 256];
            score_moves(board, &moves, &mut scores, &self.heuristics, tt_move, ply);
            let mut best_score = -INFINITY;
            for i in 0..moves.len() {
                let mv = pick_next_move(&mut moves, &mut scores, i);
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

        const DELTA_MARGIN: i32 = 200;
        if stand_pat + 900 + DELTA_MARGIN < alpha {
            return alpha;
        }

        let mut captures = MoveList::new();
        board.generate_legal_captures(&mut captures);
        let mut scores = [0i32; 256];
        score_captures(board, &captures, &mut scores, &self.heuristics, tt_move);

        let mut best_score = stand_pat;
        for i in 0..captures.len() {
            let mv = pick_next_move(&mut captures, &mut scores, i);
            if !mv.is_promotion() {
                let victim_val = if mv.is_en_passant() {
                    piece_value(Piece::Pawn)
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
