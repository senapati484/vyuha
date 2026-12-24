//! Move scoring, killer moves, countermoves, quiet/capture/pawn/continuation history,
//! granular correction history (pawn, non-pawn, minor, major, continuation),
//! and in-place lazy selection sorting.

use vyuha_core::{Board, Color, Move, MoveList, Piece};

use crate::score::{piece_value, MATE_THRESHOLD};
use crate::see::see_ge;
use crate::time::MAX_PLY;

pub const TT_SCORE: i32 = 10_000_000;
pub const GOOD_CAPTURE_BASE: i32 = 2_000_000;
pub const PROMO_BASE: i32 = 1_500_000;
pub const KILLER_1_SCORE: i32 = 900_000;
pub const KILLER_2_SCORE: i32 = 800_000;
pub const COUNTERMOVE_SCORE: i32 = 750_000;
pub const BAD_CAPTURE_BASE: i32 = -1_000_000;

const MAX_HISTORY: i32 = 16_384;
const PAWN_HIST_SIZE: usize = 512;
const PAWN_HIST_MASK: usize = PAWN_HIST_SIZE - 1;
const CORR_TABLE_SIZE: usize = 16_384;
const CORR_MASK: usize = CORR_TABLE_SIZE - 1;
const CORR_SCALE: i32 = 256;
const CORR_MAX: i32 = CORR_SCALE * 96;

/// Encodes `(Color, Piece)` into `0..12` (`12` = none/sentinel).
#[inline(always)]
pub fn piece_idx(color: Color, piece: Piece) -> usize {
    color.index() * 6 + piece.index()
}

/// Fast pawn-structure hash from White & Black pawn bitboards.
#[inline(always)]
pub fn pawn_structure_hash(board: &Board) -> usize {
    let wp = board.piece_bb(Color::White, Piece::Pawn).0;
    let bp = board.piece_bb(Color::Black, Piece::Pawn).0;
    let h = wp
        .wrapping_mul(0x9E37_79B9_7F4A_7C15)
        .wrapping_add(bp.wrapping_mul(0xBF58_476D_1CE4_E5B9));
    ((h ^ (h >> 32)) as usize) & CORR_MASK
}

/// Fast non-pawn piece hash (minors, majors) for correction history.
#[inline(always)]
pub fn non_pawn_hash(board: &Board) -> usize {
    let mut h = 0u64;
    for c in [Color::White, Color::Black] {
        let base = if c == Color::White { 0x94D0_49BB_1331_11EB } else { 0xD6E8_FEB8_6659_FD93 };
        h ^= board.piece_bb(c, Piece::Knight).0.wrapping_mul(base ^ 0x1111_2222);
        h ^= board.piece_bb(c, Piece::Bishop).0.wrapping_mul(base ^ 0x3333_4444);
        h ^= board.piece_bb(c, Piece::Rook).0.wrapping_mul(base ^ 0x5555_6666);
        h ^= board.piece_bb(c, Piece::Queen).0.wrapping_mul(base ^ 0x7777_8888);
    }
    ((h ^ (h >> 32)) as usize) & CORR_MASK
}

/// Fast minor-piece + king hash (knights, bishops, kings) for minor correction history.
#[inline(always)]
pub fn minor_hash(board: &Board) -> usize {
    let mut h = 0u64;
    for c in [Color::White, Color::Black] {
        let base = if c == Color::White { 0xA24B_AED4_963E_E407 } else { 0x9FB2_1C65_1E98_DF25 };
        h ^= board.piece_bb(c, Piece::Knight).0.wrapping_mul(base ^ 0x2222_3333);
        h ^= board.piece_bb(c, Piece::Bishop).0.wrapping_mul(base ^ 0x4444_5555);
        h ^= board.piece_bb(c, Piece::King).0.wrapping_mul(base ^ 0x6666_7777);
    }
    ((h ^ (h >> 32)) as usize) & CORR_MASK
}

/// Fast major-piece + king hash (rooks, queens, kings) for major correction history.
#[inline(always)]
pub fn major_hash(board: &Board) -> usize {
    let mut h = 0u64;
    for c in [Color::White, Color::Black] {
        let base = if c == Color::White { 0xD1B5_4A32_D192_ED03 } else { 0x8CB9_2BA7_2F3D_8DD7 };
        h ^= board.piece_bb(c, Piece::Rook).0.wrapping_mul(base ^ 0x8888_9999);
        h ^= board.piece_bb(c, Piece::Queen).0.wrapping_mul(base ^ 0xAAAA_BBBB);
        h ^= board.piece_bb(c, Piece::King).0.wrapping_mul(base ^ 0xCCCC_DDDD);
    }
    ((h ^ (h >> 32)) as usize) & CORR_MASK
}

/// Optional continuation context from the previous 1-ply, 2-ply, and 4-ply moves.
#[derive(Copy, Clone, Debug)]
pub struct ContContext {
    pub prev1_piece: usize,
    pub prev1_to: usize,
    pub prev2_piece: usize,
    pub prev2_to: usize,
    pub prev4_piece: usize,
    pub prev4_to: usize,
}

impl Default for ContContext {
    fn default() -> Self {
        Self {
            prev1_piece: 12,
            prev1_to: 0,
            prev2_piece: 12,
            prev2_to: 0,
            prev4_piece: 12,
            prev4_to: 0,
        }
    }
}

/// Killers, countermoves, butterfly history, capture history, pawn-structure history,
/// 1-ply/2-ply continuation history, and 5-way static-eval correction history tables.
/// Large arrays live in `Box` so `Searcher` keeps a tiny stack footprint on WASM/mobile.
pub struct MoveHeuristics {
    killers: [[Move; 2]; MAX_PLY],
    countermoves: Box<[[Move; 64]; 12]>,
    history: Box<[[[i32; 64]; 64]; 2]>,
    cap_history: Box<[[[i32; 6]; 64]; 12]>,
    pawn_history: Box<[[[i16; 64]; 12]; PAWN_HIST_SIZE]>,
    cont_history: Box<[[[[i16; 64]; 12]; 64]; 12]>,
    pawn_corr: Box<[[i32; CORR_TABLE_SIZE]; 2]>,
    non_pawn_corr: Box<[[i32; CORR_TABLE_SIZE]; 2]>,
    minor_corr: Box<[[i32; CORR_TABLE_SIZE]; 2]>,
    major_corr: Box<[[i32; CORR_TABLE_SIZE]; 2]>,
    cont_corr: Box<[[[i32; 64]; 12]; 2]>,
}

impl Default for MoveHeuristics {
    fn default() -> Self {
        Self::new()
    }
}

impl MoveHeuristics {
    pub fn new() -> Self {
        Self {
            killers: [[Move::NONE; 2]; MAX_PLY],
            countermoves: vec![[Move::NONE; 64]; 12].try_into().unwrap(),
            history: vec![[[0; 64]; 64]; 2].try_into().unwrap(),
            cap_history: vec![[[0; 6]; 64]; 12].try_into().unwrap(),
            pawn_history: vec![[[0i16; 64]; 12]; PAWN_HIST_SIZE].try_into().unwrap(),
            cont_history: vec![[[[0i16; 64]; 12]; 64]; 12].try_into().unwrap(),
            pawn_corr: vec![[0i32; CORR_TABLE_SIZE]; 2].try_into().unwrap(),
            non_pawn_corr: vec![[0i32; CORR_TABLE_SIZE]; 2].try_into().unwrap(),
            minor_corr: vec![[0i32; CORR_TABLE_SIZE]; 2].try_into().unwrap(),
            major_corr: vec![[0i32; CORR_TABLE_SIZE]; 2].try_into().unwrap(),
            cont_corr: vec![[[0i32; 64]; 12]; 2].try_into().unwrap(),
        }
    }

    pub fn clear(&mut self) {
        self.killers = [[Move::NONE; 2]; MAX_PLY];
        for p in 0..12 {
            self.countermoves[p].fill(Move::NONE);
        }
        for c in 0..2 {
            for f in 0..64 {
                self.history[c][f].fill(0);
            }
            self.pawn_corr[c].fill(0);
            self.non_pawn_corr[c].fill(0);
            self.minor_corr[c].fill(0);
            self.major_corr[c].fill(0);
            for p in 0..12 {
                self.cont_corr[c][p].fill(0);
            }
        }
        for p in 0..12 {
            for sq in 0..64 {
                self.cap_history[p][sq].fill(0);
            }
        }
        for ph in 0..PAWN_HIST_SIZE {
            for p in 0..12 {
                self.pawn_history[ph][p].fill(0);
            }
        }
        for pp in 0..12 {
            for pt in 0..64 {
                for cp in 0..12 {
                    self.cont_history[pp][pt][cp].fill(0);
                }
            }
        }
    }

    pub fn age_history(&mut self) {
        for c in 0..2 {
            for f in 0..64 {
                for t in 0..64 {
                    self.history[c][f][t] /= 2;
                }
            }
        }
        for p in 0..12 {
            for sq in 0..64 {
                for cap in 0..6 {
                    self.cap_history[p][sq][cap] /= 2;
                }
            }
        }
        for ph in 0..PAWN_HIST_SIZE {
            for p in 0..12 {
                for sq in 0..64 {
                    self.pawn_history[ph][p][sq] /= 2;
                }
            }
        }
        for pp in 0..12 {
            for pt in 0..64 {
                for cp in 0..12 {
                    for ct in 0..64 {
                        self.cont_history[pp][pt][cp][ct] /= 2;
                    }
                }
            }
        }
    }

    #[inline(always)]
    pub fn record_killer(&mut self, ply: usize, mv: Move) {
        if ply < MAX_PLY && self.killers[ply][0] != mv {
            self.killers[ply][1] = self.killers[ply][0];
            self.killers[ply][0] = mv;
        }
    }

    #[inline(always)]
    pub fn is_killer(&self, ply: usize, mv: Move) -> bool {
        ply < MAX_PLY && (self.killers[ply][0] == mv || self.killers[ply][1] == mv)
    }

    #[inline(always)]
    pub fn record_countermove(&mut self, ctx: ContContext, mv: Move) {
        if ctx.prev1_piece < 12 && ctx.prev1_to < 64 {
            self.countermoves[ctx.prev1_piece][ctx.prev1_to] = mv;
        }
    }

    #[inline(always)]
    fn gravity_update_i32(entry: &mut i32, bonus: i32) {
        let clamped = bonus.clamp(-MAX_HISTORY, MAX_HISTORY);
        *entry += clamped - (*entry * clamped.abs()) / MAX_HISTORY;
    }

    #[inline(always)]
    fn gravity_update_i16(entry: &mut i16, bonus: i32) {
        let clamped = bonus.clamp(-MAX_HISTORY, MAX_HISTORY);
        let cur = *entry as i32;
        let next = cur + clamped - (cur * clamped.abs()) / MAX_HISTORY;
        *entry = next.clamp(-MAX_HISTORY, MAX_HISTORY) as i16;
    }

    #[inline(always)]
    pub fn update_history(&mut self, side: Color, mv: Move, bonus: i32) {
        Self::gravity_update_i32(
            &mut self.history[side.index()][mv.from().index()][mv.to().index()],
            bonus,
        );
    }

    #[inline(always)]
    pub fn update_pawn_history(&mut self, pawn_hash: usize, cur_piece: usize, cur_to: usize, bonus: i32) {
        if cur_piece < 12 && cur_to < 64 {
            Self::gravity_update_i16(
                &mut self.pawn_history[pawn_hash & PAWN_HIST_MASK][cur_piece][cur_to],
                bonus,
            );
        }
    }

    #[inline(always)]
    pub fn update_capture_history(
        &mut self,
        attacker_idx: usize,
        to_sq: usize,
        victim_piece: Piece,
        bonus: i32,
    ) {
        if attacker_idx < 12 && to_sq < 64 {
            Self::gravity_update_i32(
                &mut self.cap_history[attacker_idx][to_sq][victim_piece.index()],
                bonus,
            );
        }
    }

    #[inline(always)]
    pub fn update_cont_history(
        &mut self,
        ctx: ContContext,
        cur_piece: usize,
        cur_to: usize,
        bonus: i32,
    ) {
        if cur_piece >= 12 || cur_to >= 64 {
            return;
        }
        if ctx.prev1_piece < 12 {
            Self::gravity_update_i16(
                &mut self.cont_history[ctx.prev1_piece][ctx.prev1_to][cur_piece][cur_to],
                bonus,
            );
        }
        if ctx.prev2_piece < 12 {
            Self::gravity_update_i16(
                &mut self.cont_history[ctx.prev2_piece][ctx.prev2_to][cur_piece][cur_to],
                bonus / 2,
            );
        }
        if ctx.prev4_piece < 12 {
            Self::gravity_update_i16(
                &mut self.cont_history[ctx.prev4_piece][ctx.prev4_to][cur_piece][cur_to],
                bonus / 4,
            );
        }
    }

    #[inline(always)]
    pub fn quiet_history_score(
        &self,
        side: Color,
        mv: Move,
        cur_piece: usize,
        ctx: ContContext,
        pawn_hash: usize,
    ) -> i32 {
        let mut s = self.history[side.index()][mv.from().index()][mv.to().index()];
        let to = mv.to().index();
        if cur_piece < 12 {
            s += (self.pawn_history[pawn_hash & PAWN_HIST_MASK][cur_piece][to] as i32) / 2;
            if ctx.prev1_piece < 12 {
                s += self.cont_history[ctx.prev1_piece][ctx.prev1_to][cur_piece][to] as i32;
            }
            if ctx.prev2_piece < 12 {
                s += self.cont_history[ctx.prev2_piece][ctx.prev2_to][cur_piece][to] as i32;
            }
            if ctx.prev4_piece < 12 {
                s += (self.cont_history[ctx.prev4_piece][ctx.prev4_to][cur_piece][to] as i32) / 2;
            }
        }
        s
    }

    /// Applies 5-way static-eval correction history (pawn, non-pawn, minor, major, continuation),
    /// clamped safely so learned offsets never overwhelm true material evaluations.
    #[inline(always)]
    pub fn correct_eval(&self, board: &Board, raw_eval: i32, pawn_hash: usize, ctx: ContContext) -> i32 {
        let side = board.side().index();
        let p_corr = self.pawn_corr[side][pawn_hash];
        let np_corr = self.non_pawn_corr[side][non_pawn_hash(board)];
        let min_corr = self.minor_corr[side][minor_hash(board)];
        let maj_corr = self.major_corr[side][major_hash(board)];
        let c_corr = if ctx.prev1_piece < 12 && ctx.prev1_to < 64 {
            self.cont_corr[side][ctx.prev1_piece][ctx.prev1_to]
        } else {
            0
        };
        let adj = ((p_corr * 5 + np_corr * 3 + min_corr * 2 + maj_corr * 2 + c_corr * 3)
            / (CORR_SCALE * 10))
            .clamp(-180, 180);
        (raw_eval + adj).clamp(-MATE_THRESHOLD + 1, MATE_THRESHOLD - 1)
    }

    #[inline(always)]
    pub fn update_corr(
        &mut self,
        board: &Board,
        depth: u8,
        diff: i32,
        pawn_hash: usize,
        ctx: ContContext,
    ) {
        let side = board.side().index();
        let weight = ((depth as i32 + 1).min(16)) * 2;
        let scaled = (diff * CORR_SCALE).clamp(-CORR_MAX, CORR_MAX);

        let update_slot = |slot: &mut i32| {
            *slot = ((*slot * (CORR_SCALE - weight) + scaled * weight) / CORR_SCALE)
                .clamp(-CORR_MAX, CORR_MAX);
        };

        update_slot(&mut self.pawn_corr[side][pawn_hash]);
        update_slot(&mut self.non_pawn_corr[side][non_pawn_hash(board)]);
        update_slot(&mut self.minor_corr[side][minor_hash(board)]);
        update_slot(&mut self.major_corr[side][major_hash(board)]);
        if ctx.prev1_piece < 12 && ctx.prev1_to < 64 {
            update_slot(&mut self.cont_corr[side][ctx.prev1_piece][ctx.prev1_to]);
        }
    }

    #[allow(clippy::too_many_arguments)]
    #[inline(always)]
    pub fn score_move(
        &self,
        board: &Board,
        mv: Move,
        tt_move: Move,
        ply: usize,
        ctx: ContContext,
        pawn_hash: usize,
    ) -> i32 {
        if mv == tt_move {
            return TT_SCORE;
        }
        let attacker_info = board.piece_at(mv.from());
        let (att_color, att_piece) = attacker_info.unwrap_or((board.side(), Piece::Pawn));
        let att_idx = piece_idx(att_color, att_piece);

        if mv.is_capture() {
            let victim = if mv.is_en_passant() {
                Piece::Pawn
            } else if let Some((_, p)) = board.piece_at(mv.to()) {
                p
            } else {
                Piece::Pawn
            };
            let mvv_lva = piece_value(victim) * 16 - piece_value(att_piece);
            let ch = self.cap_history[att_idx][mv.to().index()][victim.index()] / 32;
            if mv.is_promotion() || see_ge(board, mv, 0) {
                return GOOD_CAPTURE_BASE + mvv_lva + ch;
            } else {
                return BAD_CAPTURE_BASE + mvv_lva + ch;
            }
        }
        if let Some(promo) = mv.promotion_piece() {
            return PROMO_BASE + piece_value(promo);
        }
        if ply < MAX_PLY {
            if mv == self.killers[ply][0] {
                return KILLER_1_SCORE;
            }
            if mv == self.killers[ply][1] {
                return KILLER_2_SCORE;
            }
        }
        if ctx.prev1_piece < 12
            && ctx.prev1_to < 64
            && mv == self.countermoves[ctx.prev1_piece][ctx.prev1_to]
        {
            return COUNTERMOVE_SCORE;
        }
        self.quiet_history_score(board.side(), mv, att_idx, ctx, pawn_hash)
    }

    #[inline(always)]
    pub fn score_capture(&self, board: &Board, mv: Move, tt_move: Move) -> i32 {
        if mv == tt_move {
            return TT_SCORE;
        }
        let victim = if mv.is_en_passant() {
            Piece::Pawn
        } else if let Some((_, p)) = board.piece_at(mv.to()) {
            p
        } else {
            Piece::Pawn
        };
        let (att_color, att_piece) = board
            .piece_at(mv.from())
            .unwrap_or((board.side(), Piece::Pawn));
        let ch = self.cap_history[piece_idx(att_color, att_piece)][mv.to().index()][victim.index()] / 32;
        let promo_bonus = mv.promotion_piece().map(piece_value).unwrap_or(0);
        GOOD_CAPTURE_BASE + piece_value(victim) * 16 - piece_value(att_piece) + promo_bonus + ch
    }
}

/// Scores all moves in `list` into `scores`.
#[allow(clippy::too_many_arguments)]
#[inline]
pub fn score_moves(
    board: &Board,
    list: &MoveList,
    scores: &mut [i32; 256],
    heuristics: &MoveHeuristics,
    tt_move: Move,
    ply: usize,
    ctx: ContContext,
    pawn_hash: usize,
) {
    for (i, &mv) in list.as_slice().iter().enumerate() {
        scores[i] = heuristics.score_move(board, mv, tt_move, ply, ctx, pawn_hash);
    }
}

/// Scores captures/promotions in `list` into `scores`.
#[inline]
pub fn score_captures(
    board: &Board,
    list: &MoveList,
    scores: &mut [i32; 256],
    heuristics: &MoveHeuristics,
    tt_move: Move,
) {
    for (i, &mv) in list.as_slice().iter().enumerate() {
        scores[i] = heuristics.score_capture(board, mv, tt_move);
    }
}

/// Lazy selection sort: swaps the highest-scoring move in `idx..len` into `idx` and returns it.
#[inline(always)]
pub fn pick_next_move(list: &mut MoveList, scores: &mut [i32; 256], idx: usize) -> Move {
    let len = list.len();
    let mut best = idx;
    let mut best_score = scores[idx];
    for (j, &s) in scores.iter().enumerate().take(len).skip(idx + 1) {
        if s > best_score {
            best_score = s;
            best = j;
        }
    }
    if best != idx {
        list.swap(idx, best);
        scores.swap(idx, best);
    }
    list.get(idx)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn correction_and_pawn_history_clamp_and_update() {
        let mut h = MoveHeuristics::new();
        let b = Board::startpos();
        let ph = pawn_structure_hash(&b);
        let ctx = ContContext::default();
        assert_eq!(h.correct_eval(&b, 100, ph, ctx), 100);
        for _ in 0..40 {
            h.update_corr(&b, 8, 500, ph, ctx);
        }
        let corrected = h.correct_eval(&b, 100, ph, ctx);
        assert!(corrected > 100 && corrected <= 400, "unexpected corrected eval {corrected}");

        h.update_pawn_history(ph, piece_idx(Color::White, Piece::Knight), 21, 1000);
        let mv = Move::from_uci(&b, "g1f3").unwrap();
        assert!(h.quiet_history_score(Color::White, mv, piece_idx(Color::White, Piece::Knight), ctx, ph) > 0);
        h.age_history();
        h.clear();
        assert_eq!(h.correct_eval(&b, 100, ph, ctx), 100);
    }
}
