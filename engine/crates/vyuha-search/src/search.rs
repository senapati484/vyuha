//! Phase 2.6: Full PVS search with aspiration windows, check extensions, NMP, RFP,
//! razoring, IIR, futility pruning, LMP, and log-table LMR.

use std::sync::atomic::AtomicBool;
use std::sync::{Arc, OnceLock};
use vyuha_core::{Board, Color, Move, MoveList, Piece};

#[cfg(not(feature = "nnue"))]
use crate::eval::evaluate;
#[cfg(feature = "nnue")]
use crate::eval::nnue::{embedded_network, AccDelta, Accumulator};
use crate::ordering::{
    pick_next_move, piece_idx, score_captures, score_moves, ContContext, MoveHeuristics,
};
use crate::score::{is_mate_score, mated_in, piece_value, DRAW_SCORE, INFINITY, MATE_THRESHOLD};
use crate::see::see_ge;
use crate::time::{TimeManager, MAX_PLY};
use crate::tt::{Bound, TranspositionTable};

/// Precomputed LMR reduction table `[depth][move_index]`.
fn lmr_table() -> &'static [[u8; 64]; 64] {
    static LMR: OnceLock<[[u8; 64]; 64]> = OnceLock::new();
    LMR.get_or_init(|| {
        let mut table = [[0u8; 64]; 64];
        for (d, row) in table.iter_mut().enumerate().skip(1) {
            for (m, cell) in row.iter_mut().enumerate().skip(1) {
                let r = 0.75 + (d as f64).ln() * (m as f64).ln() / 2.25;
                *cell = r.max(0.0) as u8;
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
    eval_stack: [i32; MAX_PLY],
    piece_stack: [usize; MAX_PLY],
    to_stack: [usize; MAX_PLY],
    excluded: [Move; MAX_PLY],
    #[cfg(feature = "nnue")]
    acc_stack: Vec<Accumulator>,
    #[cfg(feature = "nnue")]
    acc_deltas: [AccDelta; MAX_PLY + 2],
    #[cfg(feature = "nnue")]
    acc_computed: [bool; MAX_PLY + 2],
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
            eval_stack: [0; MAX_PLY],
            piece_stack: [12; MAX_PLY],
            to_stack: [0; MAX_PLY],
            excluded: [Move::NONE; MAX_PLY],
            #[cfg(feature = "nnue")]
            acc_stack: vec![Accumulator::new(); MAX_PLY + 2],
            #[cfg(feature = "nnue")]
            acc_deltas: [AccDelta::EMPTY; MAX_PLY + 2],
            #[cfg(feature = "nnue")]
            acc_computed: [false; MAX_PLY + 2],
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

    /// Creates a helper worker sharing this searcher's lockless TT.
    fn spawn_helper(&self) -> Self {
        let mut h = Self {
            nodes: 0,
            seldepth: 0,
            pv: PvTable::new(),
            tt: self.tt.clone(),
            heuristics: MoveHeuristics::new(),
            eval_stack: [0; MAX_PLY],
            piece_stack: [12; MAX_PLY],
            to_stack: [0; MAX_PLY],
            excluded: [Move::NONE; MAX_PLY],
            #[cfg(feature = "nnue")]
            acc_stack: vec![Accumulator::new(); MAX_PLY + 2],
            #[cfg(feature = "nnue")]
            acc_deltas: [AccDelta::EMPTY; MAX_PLY + 2],
            #[cfg(feature = "nnue")]
            acc_computed: [false; MAX_PLY + 2],
            stop_flag: None,
            tm: TimeManager::new(&SearchLimits::default(), true, None),
        };
        let _ = &mut h;
        h
    }

    /// Lazy SMP multi-threaded search sharing the lockless TT across `threads` workers.
    /// Falls back directly to single-threaded `search_with_info` when `threads <= 1`.
    pub fn search_smp_with_info<F: FnMut(&SearchInfo)>(
        &mut self,
        board: &mut Board,
        limits: &SearchLimits,
        threads: usize,
        mut on_info: F,
    ) -> SearchResult {
        let threads = threads.clamp(1, 64);
        if threads <= 1 {
            return self.search_with_info(board, limits, on_info);
        }

        let shared_stop = Arc::new(AtomicBool::new(false));
        let prev_flag = self.stop_flag.clone();

        // Bridge external UCI `stop` flag if present, or drive via `shared_stop` directly.
        let main_flag = if let Some(ext) = &prev_flag {
            ext.clone()
        } else {
            shared_stop.clone()
        };
        self.stop_flag = Some(main_flag.clone());

        let helper_limits = SearchLimits {
            max_depth: limits.max_depth,
            max_nodes: None,
            movetime_ms: None,
            wtime_ms: None,
            btime_ms: None,
            winc_ms: None,
            binc_ms: None,
            movestogo: None,
            move_overhead_ms: limits.move_overhead_ms,
            infinite: true,
        };

        let mut helper_nodes = 0u64;
        let mut best_helper: Option<SearchResult> = None;

        let main_res = std::thread::scope(|scope| {
            let mut handles = Vec::with_capacity(threads - 1);
            for tid in 1..threads {
                let mut helper = self.spawn_helper();
                helper.set_stop_flag(main_flag.clone());
                let mut b_copy = board.clone();
                let mut hl = helper_limits.clone();
                // Slight depth offset keeps helpers exploring complementary subtrees.
                if let Some(d) = limits.max_depth {
                    hl.max_depth = Some(d.saturating_add((tid & 1) as u8).min((MAX_PLY - 1) as u8));
                }
                handles.push(scope.spawn(move || {
                    helper.search_helper(&mut b_copy, &hl, tid)
                }));
            }

            let res = self.search_with_info(board, limits, &mut on_info);
            main_flag.store(true, std::sync::atomic::Ordering::Relaxed);

            for h in handles {
                if let Ok(hr) = h.join() {
                    helper_nodes += hr.nodes;
                    if hr.depth > res.depth && !hr.best_move.is_none() {
                        match &best_helper {
                            Some(cur) if cur.depth >= hr.depth => {}
                            _ => best_helper = Some(hr),
                        }
                    }
                }
            }
            res
        });

        self.stop_flag = prev_flag;

        let main_nodes = main_res.nodes;
        let main_elapsed = main_res.elapsed_ms;
        let (mut final_res, picked_helper) = if let Some(h) = best_helper {
            if h.depth > main_res.depth && main_elapsed > 0 {
                (h, true)
            } else {
                (main_res, false)
            }
        } else {
            (main_res, false)
        };
        final_res.nodes = main_nodes + helper_nodes;
        final_res.elapsed_ms = main_elapsed;
        if picked_helper {
            let nps = if main_elapsed == 0 {
                final_res.nodes
            } else {
                (final_res.nodes as u128 * 1000 / main_elapsed as u128) as u64
            };
            on_info(&SearchInfo {
                depth: final_res.depth,
                seldepth: final_res.seldepth,
                score: final_res.score,
                nodes: final_res.nodes,
                elapsed_ms: main_elapsed,
                nps,
                hashfull: final_res.hashfull,
                pv: final_res.pv.clone(),
            });
        }
        final_res
    }

    fn search_helper(&mut self, board: &mut Board, limits: &SearchLimits, tid: usize) -> SearchResult {
        self.nodes = 0;
        self.seldepth = 0;
        self.pv = PvTable::new();
        self.heuristics.age_history();
        self.tm = TimeManager::new(limits, board.side() == Color::White, self.stop_flag.clone());
        #[cfg(feature = "nnue")]
        {
            self.acc_stack[0].refresh(embedded_network(), board);
            self.acc_computed[0] = true;
        }

        let max_depth = limits.max_depth.unwrap_or((MAX_PLY - 1) as u8).min((MAX_PLY - 1) as u8);
        let mut best_score = 0;
        let mut completed_depth = 0;
        let mut best_pv = Vec::new();
        let mut root_moves = MoveList::new();
        board.generate_legal_moves(&mut root_moves);
        if root_moves.is_empty() {
            return SearchResult {
                best_move: Move::NONE,
                score: 0,
                depth: 0,
                seldepth: 0,
                nodes: 0,
                elapsed_ms: 0,
                hashfull: 0,
                pv: vec![],
            };
        }
        let mut best_move = root_moves.get(0);

        for depth in 1..=max_depth {
            // Skip alternating depths on half the helpers to widen search diversity.
            if (tid & 1) == 1 && depth >= 4 && (depth & 1) == 1 && depth < max_depth {
                continue;
            }
            let mut delta = 50i32 + ((tid as i32) * 5).min(25);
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
            if self.tm.aborted {
                break;
            }
            best_score = score;
            completed_depth = depth;
            best_pv = self.pv.root_pv();
            if let Some(&m) = best_pv.first() {
                best_move = m;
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

    pub fn clear(&mut self) {
        self.nodes = 0;
        self.seldepth = 0;
        self.pv = PvTable::new();
        self.tt.clear();
        self.heuristics.clear();
        self.eval_stack = [0; MAX_PLY];
        self.piece_stack = [12; MAX_PLY];
        self.to_stack = [0; MAX_PLY];
        self.excluded = [Move::NONE; MAX_PLY];
    }

    #[inline(always)]
    fn eval_pos(&mut self, board: &Board, ply: usize) -> i32 {
        #[cfg(feature = "nnue")]
        {
            let net = embedded_network();
            let mut k = ply;
            while !self.acc_computed[k] {
                k -= 1;
            }
            while k < ply {
                let delta = self.acc_deltas[k + 1];
                let (left, right) = self.acc_stack.split_at_mut(k + 1);
                right[0].copy_from(&left[k]);
                if delta != AccDelta::EMPTY {
                    delta.apply_to(net, &mut right[0]);
                }
                self.acc_computed[k + 1] = true;
                k += 1;
            }
            #[cfg(debug_assertions)]
            {
                let mut fresh = Accumulator::new();
                fresh.refresh(net, board);
                debug_assert_eq!(self.acc_stack[ply], fresh, "acc_stack desync at ply {ply}");
            }
            net.evaluate_accumulator(&self.acc_stack[ply], board.side())
        }
        #[cfg(not(feature = "nnue"))]
        {
            let _ = ply;
            evaluate(board)
        }
    }

    #[inline(always)]
    fn push_acc(&mut self, board: &Board, ply: usize, mv: Move) {
        #[cfg(feature = "nnue")]
        {
            self.acc_deltas[ply + 1] = AccDelta::from_move(board, mv);
            self.acc_computed[ply + 1] = false;
        }
        #[cfg(not(feature = "nnue"))]
        {
            let _ = (board, ply, mv);
        }
    }

    #[inline(always)]
    fn push_null_acc(&mut self, ply: usize) {
        #[cfg(feature = "nnue")]
        {
            self.acc_deltas[ply + 1] = AccDelta::EMPTY;
            self.acc_computed[ply + 1] = false;
        }
        #[cfg(not(feature = "nnue"))]
        {
            let _ = ply;
        }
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
        #[cfg(feature = "nnue")]
        {
            self.acc_stack[0].refresh(embedded_network(), board);
            self.acc_computed[0] = true;
        }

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
            return self.eval_pos(board, ply);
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
        let excluded_move = self.excluded[ply];
        let in_singular = !excluded_move.is_none();
        let mut tt_move = Move::NONE;
        let mut tt_score = 0i32;
        let mut tt_depth = 0i8;
        let mut tt_bound = Bound::None;
        if !in_singular {
            if let Some(entry) = self.tt.probe(hash, ply) {
                tt_move = entry.best_move;
                tt_score = entry.score;
                tt_depth = entry.depth;
                tt_bound = entry.bound;
                if !is_pv && entry.depth >= depth as i8 {
                    match entry.bound {
                        Bound::Exact => return entry.score,
                        Bound::Lower if entry.score >= beta => return entry.score,
                        Bound::Upper if entry.score <= alpha => return entry.score,
                        _ => {}
                    }
                }
            }
        }

        if depth == 0 {
            return self.qsearch(board, ply, 0, alpha, beta);
        }

        let raw_eval = self.eval_pos(board, ply);
        let static_eval = if in_check {
            raw_eval
        } else {
            self.heuristics.correct_eval(board, raw_eval)
        };
        if !in_singular {
            self.eval_stack[ply] = static_eval;
        }
        let improving = !in_check
            && !in_singular
            && ply >= 2
            && static_eval > self.eval_stack[ply - 2];

        let ctx = ContContext {
            prev1_piece: if ply >= 1 { self.piece_stack[ply - 1] } else { 12 },
            prev1_to: if ply >= 1 { self.to_stack[ply - 1] } else { 0 },
            prev2_piece: if ply >= 2 { self.piece_stack[ply - 2] } else { 12 },
            prev2_to: if ply >= 2 { self.to_stack[ply - 2] } else { 0 },
        };

        // Forward pruning (only outside PV, not in check, not inside singular probe, not near mate).
        if !is_pv
            && !in_check
            && !in_singular
            && alpha.abs() < MATE_THRESHOLD
            && beta.abs() < MATE_THRESHOLD
        {
            // Reverse Futility Pruning (RFP / static null-move pruning), tighter when not improving.
            let rfp_margin = 85 * depth as i32 - if improving { 35 } else { 0 };
            if depth <= 7 && static_eval - rfp_margin >= beta {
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
                self.piece_stack[ply] = 12;
                self.to_stack[ply] = 0;
                self.push_null_acc(ply);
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

            // ProbCut: if a good capture beats `beta + margin` at reduced depth, prune node.
            if depth >= 5
                && beta + 190 < MATE_THRESHOLD
                && (tt_bound != Bound::Upper || tt_score >= beta + 190)
            {
                let prob_beta = beta + 190;
                let mut pc_moves = MoveList::new();
                for m_idx in 0..moves.len() {
                    let m = moves.get(m_idx);
                    if m.is_capture() || m.is_promotion() {
                        pc_moves.push(m);
                    }
                }
                let mut pc_scores = [0i32; 256];
                score_captures(board, &pc_moves, &mut pc_scores, &self.heuristics, tt_move);
                for k in 0..pc_moves.len() {
                    let mv = pick_next_move(&mut pc_moves, &mut pc_scores, k);
                    if !see_ge(board, mv, prob_beta - static_eval) {
                        continue;
                    }
                    let (ac, ap) = board
                        .piece_at(mv.from())
                        .unwrap_or((board.side(), vyuha_core::Piece::Pawn));
                    self.piece_stack[ply] = piece_idx(ac, ap);
                    self.to_stack[ply] = mv.to().index();
                    self.push_acc(board, ply, mv);
                    board.make_move(mv);
                    let mut pc_score = -self.qsearch(board, ply + 1, 0, -prob_beta, -prob_beta + 1);
                    if pc_score >= prob_beta {
                        pc_score = -self.negamax(
                            board,
                            depth.saturating_sub(4),
                            ply + 1,
                            -prob_beta,
                            -prob_beta + 1,
                            true,
                        );
                    }
                    board.unmake_move(mv);
                    if self.tm.aborted {
                        return 0;
                    }
                    if pc_score >= prob_beta {
                        self.tt.store(hash, (depth.saturating_sub(3)) as i8, pc_score, Bound::Lower, mv, ply);
                        return pc_score;
                    }
                }
            }
        }

        // Internal Iterative Reduction (IIR): explore slightly shallower at non-PV nodes without a TT move.
        if !is_root && !is_pv && depth >= 4 && tt_move.is_none() && !in_check && !in_singular {
            depth -= 1;
        }

        let mut scores = [0i32; 256];
        score_moves(board, &moves, &mut scores, &self.heuristics, tt_move, ply, ctx);

        let mut best_score = -INFINITY;
        let mut best_move = Move::NONE;
        let mut quiets_searched = 0usize;
        let lmr = lmr_table();

        for i in 0..moves.len() {
            let mv = pick_next_move(&mut moves, &mut scores, i);
            if mv == excluded_move {
                continue;
            }
            let is_capture = mv.is_capture();
            let is_quiet = !is_capture && !mv.is_promotion();
            let (att_color, att_piece) = board
                .piece_at(mv.from())
                .unwrap_or((board.side(), vyuha_core::Piece::Pawn));
            let att_idx = piece_idx(att_color, att_piece);
            let hist_score = if is_quiet {
                self.heuristics.quiet_history_score(board.side(), mv, att_idx, ctx)
            } else {
                0
            };

            // Quiet-move pruning (LMP & futility) at non-PV shallow nodes outside mate windows.
            if !is_root
                && !is_pv
                && !in_check
                && !in_singular
                && is_quiet
                && alpha.abs() < MATE_THRESHOLD
                && beta.abs() < MATE_THRESHOLD
                && best_score > -MATE_THRESHOLD
            {
                let base_lmp = 3 + (depth as usize) * (depth as usize);
                let lmp_limit = if improving { base_lmp } else { (base_lmp / 2).max(2) };
                if depth <= 3 && quiets_searched >= lmp_limit {
                    continue;
                }
                let fut_margin = 120 * depth as i32 + if improving { 30 } else { 0 };
                if depth <= 2 && static_eval + fut_margin <= alpha {
                    continue;
                }
            }

            // Singular / Multi-Cut / Negative extensions for the TT move.
            let mut ext: i8 = 0;
            if !is_root
                && !in_singular
                && depth >= 7
                && mv == tt_move
                && tt_depth >= (depth.saturating_sub(3)) as i8
                && tt_bound != Bound::Upper
                && tt_score.abs() < MATE_THRESHOLD
                && ply < MAX_PLY - 8
            {
                let singular_beta = (tt_score - (depth as i32) * 2).max(-MATE_THRESHOLD + 1);
                let singular_depth = (depth - 1) / 2;
                self.excluded[ply] = mv;
                let s_score = self.negamax(board, singular_depth, ply, singular_beta - 1, singular_beta, true);
                self.excluded[ply] = Move::NONE;
                if self.tm.aborted {
                    return 0;
                }
                if s_score < singular_beta {
                    ext = if !is_pv && s_score < singular_beta - 25 && ply < MAX_PLY - 14 {
                        2
                    } else {
                        1
                    };
                } else if singular_beta >= beta {
                    return singular_beta;
                } else if tt_score >= beta {
                    ext = -1;
                }
            }

            let new_depth = (depth as i32 - 1 + ext as i32).max(0) as u8;

            let victim_piece = if is_capture {
                if mv.is_en_passant() {
                    vyuha_core::Piece::Pawn
                } else {
                    board.piece_at(mv.to()).map(|(_, p)| p).unwrap_or(vyuha_core::Piece::Pawn)
                }
            } else {
                vyuha_core::Piece::Pawn
            };

            self.piece_stack[ply] = att_idx;
            self.to_stack[ply] = mv.to().index();

            self.push_acc(board, ply, mv);
            board.make_move(mv);
            let gives_check = board.in_check();
            if is_quiet {
                quiets_searched += 1;
            }

            let score = if i == 0 {
                -self.negamax(board, new_depth, ply + 1, -beta, -alpha, true)
            } else {
                // History- & improving-aware Late Move Reductions (LMR).
                let mut reduction = 0u8;
                if depth >= 3 && i >= 3 && is_quiet && !in_check && !gives_check {
                    reduction = lmr[(depth as usize).min(63)][i.min(63)];
                    if is_pv {
                        reduction = reduction.saturating_sub(1);
                    }
                    if !improving {
                        reduction = reduction.saturating_add(1);
                    }
                    if hist_score > 4_000 {
                        reduction = reduction.saturating_sub(1);
                    } else if hist_score < -4_000 {
                        reduction = reduction.saturating_add(1);
                    }
                    reduction = reduction.min(new_depth.saturating_sub(1));
                }

                let reduced_depth = new_depth.saturating_sub(reduction);
                let mut s = -self.negamax(board, reduced_depth, ply + 1, -alpha - 1, -alpha, true);

                // Re-search at full depth if reduced search beat alpha.
                if s > alpha && reduction > 0 {
                    s = -self.negamax(board, new_depth, ply + 1, -alpha - 1, -alpha, true);
                }
                // Full-window re-search if zero-window probe fell inside (alpha, beta).
                if s > alpha && s < beta {
                    s = -self.negamax(board, new_depth, ply + 1, -beta, -alpha, true);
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
                        let bonus = ((depth as i32) * (depth as i32) * 32).min(4_096);
                        if is_quiet {
                            self.heuristics.record_killer(ply, mv);
                            self.heuristics.update_history(board.side(), mv, bonus);
                            self.heuristics.update_cont_history(ctx, att_idx, mv.to().index(), bonus);
                            for j in 0..i {
                                let prev = moves.get(j);
                                if !prev.is_capture() && !prev.is_promotion() {
                                    let (pc, pp) = board
                                        .piece_at(prev.from())
                                        .unwrap_or((board.side(), vyuha_core::Piece::Pawn));
                                    self.heuristics.update_history(board.side(), prev, -bonus);
                                    self.heuristics.update_cont_history(
                                        ctx,
                                        piece_idx(pc, pp),
                                        prev.to().index(),
                                        -bonus,
                                    );
                                }
                            }
                        } else if is_capture {
                            self.heuristics.update_capture_history(att_idx, mv.to().index(), victim_piece, bonus);
                            for j in 0..i {
                                let prev = moves.get(j);
                                if prev.is_capture() {
                                    let (pc, pp) = board
                                        .piece_at(prev.from())
                                        .unwrap_or((board.side(), vyuha_core::Piece::Pawn));
                                    let pv_piece = if prev.is_en_passant() {
                                        vyuha_core::Piece::Pawn
                                    } else {
                                        board.piece_at(prev.to()).map(|(_, p)| p).unwrap_or(vyuha_core::Piece::Pawn)
                                    };
                                    self.heuristics.update_capture_history(
                                        piece_idx(pc, pp),
                                        prev.to().index(),
                                        pv_piece,
                                        -bonus,
                                    );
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

        // Update static-eval correction history & TT only outside singular exclusion probes.
        if !in_singular {
            if !in_check
                && (best_move.is_none() || (!best_move.is_capture() && !best_move.is_promotion()))
                && best_score.abs() < MATE_THRESHOLD
                && static_eval.abs() < MATE_THRESHOLD
                && !(bound == Bound::Lower && best_score <= raw_eval)
                && !(bound == Bound::Upper && best_score >= raw_eval)
            {
                self.heuristics.update_corr(board, depth, best_score - raw_eval);
            }

            self.tt.store(hash, depth as i8, best_score, bound, best_move, ply);
        }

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
            return self.eval_pos(board, ply);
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
            score_moves(
                board,
                &moves,
                &mut scores,
                &self.heuristics,
                tt_move,
                ply,
                ContContext::default(),
            );
            let mut best_score = -INFINITY;
            for i in 0..moves.len() {
                let mv = pick_next_move(&mut moves, &mut scores, i);
                self.push_acc(board, ply, mv);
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

        let stand_pat = self.eval_pos(board, ply);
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

            self.push_acc(board, ply, mv);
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
