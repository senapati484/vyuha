//! Phase 2.6: Full PVS search with aspiration windows, check extensions, NMP, RFP,
//! razoring, IIR, futility pruning, LMP, and log-table LMR.

use std::sync::atomic::AtomicBool;
use std::sync::{Arc, OnceLock};
use vyuha_core::{Board, Color, Move, MoveList, Piece};

use crate::eval::evaluate;
use crate::ordering::{pick_next_move, score_captures, score_moves, MoveHeuristics};
use crate::score::{is_mate_score, mated_in, piece_value, DRAW_SCORE, INFINITY, MATE_THRESHOLD};
use crate::see::see_ge;
use crate::time::{TimeManager, MAX_PLY};
use crate::tt::{Bound, TranspositionTable};

/// Precomputed LMR reduction table `[depth][move_index]`.
fn lmr_table() -> &'static [[u8; 64]; 64] {
    static LMR: OnceLock<[[u8; 64]; 64]> = OnceLock::new();
    LMR.get_or_init(|| {
        let mut table = [[0u8; 64]; 64];
        for d in 1..64 {
            for m in 1..64 {
                let r = 0.75 + (d as f64).ln() * (m as f64).ln() / 2.25;
                table[d][m] = r.max(0.0) as u8;
            }
        }
        table
    })
}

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

/// Live iteration info emitted by iterative deepening for UCI / Web Worker thinking bar.
#[derive(Clone, Debug)]
pub struct SearchInfo {
    pub depth: u8,
    pub seldepth: u8,
    pub score: i32,
    pub nodes: u64,
    pub elapsed_ms: u64,
    pub nps: u64,
    pub hashfull: u32,
    pub pv: Vec<Move>,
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
        let _ = lmr_table();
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
        self.search_with_info(board, limits, |_| {})
    }

    pub fn search_with_info<F: FnMut(&SearchInfo)>(
        &mut self,
        board: &mut Board,
        limits: &SearchLimits,
        mut on_info: F,
    ) -> SearchResult {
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
            // Aspiration windows starting at depth 4 when previous score is not a mate score.
            let mut delta = 50i32;
            let (mut alpha, mut beta) = if depth >= 4 && !is_mate_score(best_score) {
                (best_score - delta, best_score + delta)
            } else {
                (-INFINITY, INFINITY)
            };

            let score = loop {
                self.pv.clear_ply(0);
                let s = self.negamax(board, depth, 0, alpha, beta, true);
                if self.tm.aborted {
                    break s;
                }
                if s <= alpha {
                    alpha = (alpha - delta).max(-INFINITY);
                    delta = (delta * 2).min(INFINITY);
                    if alpha <= -MATE_THRESHOLD {
                        alpha = -INFINITY;
                    }
                } else if s >= beta {
                    beta = (beta + delta).min(INFINITY);
                    delta = (delta * 2).min(INFINITY);
                    if beta >= MATE_THRESHOLD {
                        beta = INFINITY;
                    }
                } else {
                    break s;
                }
                if delta >= 1000 {
                    alpha = -INFINITY;
                    beta = INFINITY;
                }
            };

            if self.tm.aborted && depth > 1 {
                break;
            }
            if self.tm.aborted && self.nodes == 0 {
                break;
            }
            best_score = score;
            completed_depth = depth;
            best_pv = self.pv.root_pv();
            if let Some(&m) = best_pv.first() {
                best_move = m;
            }
            let elapsed_ms = self.tm.elapsed_ms();
            let nps = if elapsed_ms == 0 {
                self.nodes
            } else {
                (self.nodes as u128 * 1000 / elapsed_ms as u128) as u64
            };
            on_info(&SearchInfo {
                depth: completed_depth,
                seldepth: self.seldepth,
                score: best_score,
                nodes: self.nodes,
                elapsed_ms,
                nps,
                hashfull: self.tt.hashfull(),
                pv: best_pv.clone(),
            });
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

    fn negamax(
        &mut self,
        board: &mut Board,
        mut depth: u8,
        ply: usize,
        mut alpha: i32,
        beta: i32,
        allow_null: bool,
    ) -> i32 {
        if self.tm.check_abort(self.nodes) {
            return 0;
        }
        let orig_alpha = alpha;
        let is_root = ply == 0;
        let is_pv = beta - alpha > 1;
        let in_check = board.in_check();

        self.nodes += 1;
        if ply as u8 > self.seldepth {
            self.seldepth = ply as u8;
        }
        if ply >= MAX_PLY - 1 {
            return evaluate(board);
        }

        // Check extension (capped safely below MAX_PLY).
        if in_check && ply < MAX_PLY - 4 {
            depth = depth.saturating_add(1);
        }

        self.pv.clear_ply(ply);

        let mut moves = MoveList::new();
        board.generate_legal_moves(&mut moves);

        // Checkmate / stalemate priority over 50-move / repetition draws.
        if moves.is_empty() {
            return if in_check {
                mated_in(ply)
            } else {
                DRAW_SCORE
            };
        }

        // Check draws BEFORE TT cutoff.
        if !is_root
            && (board.is_fifty_move_draw()
                || board.is_repetition(1)
                || board.is_insufficient_material())
        {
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

        let static_eval = evaluate(board);

        // Forward pruning (only outside PV, not in check, not near mate scores).
        if !is_pv && !in_check && alpha.abs() < MATE_THRESHOLD && beta.abs() < MATE_THRESHOLD {
            // Reverse Futility Pruning (RFP / static null-move pruning).
            if depth <= 6 && static_eval - 85 * depth as i32 >= beta {
                return static_eval;
            }

            // Razoring: drop straight into quiescence search at depth 1 if well below alpha.
            if depth == 1 && static_eval + 350 <= alpha {
                let q = self.qsearch(board, ply, 0, alpha, beta);
                if q <= alpha {
                    return q;
                }
            }

            // Null-Move Pruning (NMP) guarded against zugzwang/pawn-only endgames.
            if allow_null
                && depth >= 3
                && static_eval >= beta
                && board.has_non_pawn_material(board.side())
            {
                let reduction = 2 + depth / 4;
                let next_depth = depth.saturating_sub(1 + reduction);
                board.make_null_move();
                let null_score = -self.negamax(board, next_depth, ply + 1, -beta, -beta + 1, false);
                board.unmake_null_move();
                if self.tm.aborted {
                    return 0;
                }
                if null_score >= beta && null_score < MATE_THRESHOLD {
                    return beta;
                }
            }
        }

        // Internal Iterative Reduction (IIR): explore slightly shallower at non-PV nodes without a TT move.
        if !is_root && !is_pv && depth >= 4 && tt_move.is_none() && !in_check {
            depth -= 1;
        }

        let mut scores = [0i32; 256];
        score_moves(board, &moves, &mut scores, &self.heuristics, tt_move, ply);

        let mut best_score = -INFINITY;
        let mut best_move = Move::NONE;
        let mut quiets_searched = 0usize;
        let lmr = lmr_table();

        for i in 0..moves.len() {
            let mv = pick_next_move(&mut moves, &mut scores, i);
            let is_quiet = !mv.is_capture() && !mv.is_promotion();

            // Quiet-move pruning (LMP & futility) at non-PV shallow nodes outside mate windows.
            if !is_root
                && !is_pv
                && !in_check
                && is_quiet
                && alpha.abs() < MATE_THRESHOLD
                && beta.abs() < MATE_THRESHOLD
                && best_score > -MATE_THRESHOLD
            {
                let lmp_limit = 3 + (depth as usize) * (depth as usize);
                if depth <= 3 && quiets_searched >= lmp_limit {
                    continue;
                }
                if depth <= 2 && static_eval + 120 * depth as i32 <= alpha {
                    continue;
                }
            }

            board.make_move(mv);
            let gives_check = board.in_check();
            if is_quiet {
                quiets_searched += 1;
            }

            let score = if i == 0 {
                -self.negamax(board, depth - 1, ply + 1, -beta, -alpha, true)
            } else {
                // Late Move Reductions (LMR) for quiet non-checking moves after the first few moves.
                let mut reduction = 0u8;
                if depth >= 3 && i >= 3 && is_quiet && !in_check && !gives_check {
                    reduction = lmr[(depth as usize).min(63)][i.min(63)];
                    if is_pv {
                        reduction = reduction.saturating_sub(1);
                    }
                    reduction = reduction.min(depth.saturating_sub(2));
                }

                let reduced_depth = depth - 1 - reduction;
                let mut s = -self.negamax(board, reduced_depth, ply + 1, -alpha - 1, -alpha, true);

                // Re-search at full depth if reduced search beat alpha.
                if s > alpha && reduction > 0 {
                    s = -self.negamax(board, depth - 1, ply + 1, -alpha - 1, -alpha, true);
                }
                // Full-window re-search if zero-window probe fell inside (alpha, beta).
                if s > alpha && s < beta {
                    s = -self.negamax(board, depth - 1, ply + 1, -beta, -alpha, true);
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
                        if is_quiet {
                            self.heuristics.record_killer(ply, mv);
                            let bonus = (depth as i32) * (depth as i32);
                            self.heuristics.update_history(board.side(), mv, bonus);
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
            return evaluate(board);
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

        let stand_pat = evaluate(board);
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
