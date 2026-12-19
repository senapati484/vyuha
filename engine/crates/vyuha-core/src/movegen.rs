//! Pin- and check-aware legal move generator (all moves or captures/promotions).

use crate::attacks::{between, bishop_attacks, king_attacks, knight_attacks, line, pawn_attacks, queen_attacks, rook_attacks};
use crate::bitboard::{Bitboard, RANK_2, RANK_3, RANK_6, RANK_7};
use crate::board::Board;
use crate::types::{CastlingRights, Color, Move, MoveFlag, MoveList, Piece, Square};

#[inline(always)]
fn push_promotions(list: &mut MoveList, from: Square, to: Square, is_capture: bool) {
    if is_capture {
        list.push(Move::new(from, to, MoveFlag::PromoCaptureQ));
        list.push(Move::new(from, to, MoveFlag::PromoCaptureR));
        list.push(Move::new(from, to, MoveFlag::PromoCaptureB));
        list.push(Move::new(from, to, MoveFlag::PromoCaptureN));
    } else {
        list.push(Move::new(from, to, MoveFlag::PromoQ));
        list.push(Move::new(from, to, MoveFlag::PromoR));
        list.push(Move::new(from, to, MoveFlag::PromoB));
        list.push(Move::new(from, to, MoveFlag::PromoN));
    }
}

impl Board {
    /// Generates all strictly legal moves into `list`.
    #[inline]
    pub fn generate_legal_moves(&self, list: &mut MoveList) {
        self.generate_moves_inner::<false>(list);
    }

    /// Generates all strictly legal captures (including EP) and promotions into `list`.
    /// Intended for quiescence search.
    #[inline]
    pub fn generate_legal_captures(&self, list: &mut MoveList) {
        self.generate_moves_inner::<true>(list);
    }

    fn generate_moves_inner<const CAPTURES_ONLY: bool>(&self, list: &mut MoveList) {
        list.clear();
        let us = self.side();
        let them = us.flip();
        let ksq = self.king_square(us);
        let occ = self.all_occ();
        let our_occ = self.occ(us);
        let their_occ = self.occ(them);
        let checkers = self.checkers();

        // Always generate legal king moves first.
        let king_occ = occ ^ Bitboard::from_square(ksq);
        let mut king_targets = king_attacks(ksq) & !our_occ;
        if CAPTURES_ONLY {
            king_targets &= their_occ;
        }
        while king_targets.any() {
            let to = king_targets.pop_lsb();
            if !self.is_square_attacked(to, them, king_occ) {
                let flag = if their_occ.contains(to) {
                    MoveFlag::Capture
                } else {
                    MoveFlag::Quiet
                };
                list.push(Move::new(ksq, to, flag));
            }
        }

        // Double check: only king moves are legal.
        if checkers.more_than_one() {
            return;
        }

        let pinned = self.blockers_for_king(us) & our_occ;
        let in_check = checkers.any();

        // Allowed destination squares for non-king moves.
        let target_mask = if in_check {
            let checker_sq = checkers.lsb_square();
            between(ksq, checker_sq) | checkers
        } else {
            Bitboard::FULL
        };

        // Castling (only when not in check and generating all moves).
        if !CAPTURES_ONLY && !in_check {
            let rights = self.castling();
            match us {
                Color::White => {
                    if rights.has(CastlingRights::WK)
                        && (occ.0 & ((1u64 << 5) | (1u64 << 6))) == 0
                        && !self.is_square_attacked(Square::F1, them, occ)
                        && !self.is_square_attacked(Square::G1, them, occ)
                    {
                        list.push(Move::new(Square::E1, Square::G1, MoveFlag::KingCastle));
                    }
                    if rights.has(CastlingRights::WQ)
                        && (occ.0 & ((1u64 << 1) | (1u64 << 2) | (1u64 << 3))) == 0
                        && !self.is_square_attacked(Square::D1, them, occ)
                        && !self.is_square_attacked(Square::C1, them, occ)
                    {
                        list.push(Move::new(Square::E1, Square::C1, MoveFlag::QueenCastle));
                    }
                }
                Color::Black => {
                    if rights.has(CastlingRights::BK)
                        && (occ.0 & ((1u64 << 61) | (1u64 << 62))) == 0
                        && !self.is_square_attacked(Square::F8, them, occ)
                        && !self.is_square_attacked(Square::G8, them, occ)
                    {
                        list.push(Move::new(Square::E8, Square::G8, MoveFlag::KingCastle));
                    }
                    if rights.has(CastlingRights::BQ)
                        && (occ.0 & ((1u64 << 57) | (1u64 << 58) | (1u64 << 59))) == 0
                        && !self.is_square_attacked(Square::D8, them, occ)
                        && !self.is_square_attacked(Square::C8, them, occ)
                    {
                        list.push(Move::new(Square::E8, Square::C8, MoveFlag::QueenCastle));
                    }
                }
            }
        }

        let move_mask = if CAPTURES_ONLY {
            target_mask & their_occ
        } else {
            target_mask & !our_occ
        };

        // Pawns
        self.generate_pawn_moves::<CAPTURES_ONLY>(list, us, ksq, occ, their_occ, pinned, target_mask);

        // Knights (a pinned knight can never move legally)
        let mut knights = self.piece_bb(us, Piece::Knight) & !pinned;
        while knights.any() {
            let from = knights.pop_lsb();
            let mut attacks = knight_attacks(from) & move_mask;
            while attacks.any() {
                let to = attacks.pop_lsb();
                let flag = if their_occ.contains(to) {
                    MoveFlag::Capture
                } else {
                    MoveFlag::Quiet
                };
                list.push(Move::new(from, to, flag));
            }
        }

        // Bishops & Queens (diagonal)
        let mut diag_sliders =
            self.piece_bb(us, Piece::Bishop) | self.piece_bb(us, Piece::Queen);
        while diag_sliders.any() {
            let from = diag_sliders.pop_lsb();
            let mut attacks = bishop_attacks(from, occ) & move_mask;
            if pinned.contains(from) {
                attacks &= line(ksq, from);
            }
            while attacks.any() {
                let to = attacks.pop_lsb();
                let flag = if their_occ.contains(to) {
                    MoveFlag::Capture
                } else {
                    MoveFlag::Quiet
                };
                list.push(Move::new(from, to, flag));
            }
        }

        // Rooks & Queens (orthogonal)
        let mut ortho_sliders = self.piece_bb(us, Piece::Rook) | self.piece_bb(us, Piece::Queen);
        while ortho_sliders.any() {
            let from = ortho_sliders.pop_lsb();
            let mut attacks = rook_attacks(from, occ) & move_mask;
            if pinned.contains(from) {
                attacks &= line(ksq, from);
            }
            while attacks.any() {
                let to = attacks.pop_lsb();
                let flag = if their_occ.contains(to) {
                    MoveFlag::Capture
                } else {
                    MoveFlag::Quiet
                };
                list.push(Move::new(from, to, flag));
            }
        }

        let _ = queen_attacks; // reserved helper used in eval/search
    }

    #[allow(clippy::too_many_arguments)]
    fn generate_pawn_moves<const CAPTURES_ONLY: bool>(
        &self,
        list: &mut MoveList,
        us: Color,
        ksq: Square,
        occ: Bitboard,
        their_occ: Bitboard,
        pinned: Bitboard,
        target_mask: Bitboard,
    ) {
        let empty = !occ;
        let pawns = self.piece_bb(us, Piece::Pawn);
        let promo_rank = match us {
            Color::White => Bitboard(RANK_7),
            Color::Black => Bitboard(RANK_2),
        };
        let double_rank = match us {
            Color::White => Bitboard(RANK_3),
            Color::Black => Bitboard(RANK_6),
        };
        let (push_delta, cap_left_delta, cap_right_delta): (i8, i8, i8) = match us {
            Color::White => (8, 7, 9),
            Color::Black => (-8, -9, -7),
        };

        // Helper for shifting pawns by color.
        let shift_up = |bb: Bitboard| match us {
            Color::White => bb.north(),
            Color::Black => bb.south(),
        };
        let shift_cap_left = |bb: Bitboard| match us {
            Color::White => bb.north_west(),
            Color::Black => bb.south_west(),
        };
        let shift_cap_right = |bb: Bitboard| match us {
            Color::White => bb.north_east(),
            Color::Black => bb.south_east(),
        };

        // Non-promotion pushes (skipped when CAPTURES_ONLY)
        let normal_pawns = pawns & !promo_rank;
        if !CAPTURES_ONLY {
            let mut single = shift_up(normal_pawns) & empty;
            let mut double = shift_up(single & double_rank) & empty & target_mask;
            single &= target_mask;

            while single.any() {
                let to = single.pop_lsb();
                let from = Square::from_index((to.0 as i8 - push_delta) as u8);
                if !pinned.contains(from) || line(ksq, from).contains(to) {
                    list.push(Move::new(from, to, MoveFlag::Quiet));
                }
            }
            while double.any() {
                let to = double.pop_lsb();
                let from = Square::from_index((to.0 as i8 - 2 * push_delta) as u8);
                if !pinned.contains(from) || line(ksq, from).contains(to) {
                    list.push(Move::new(from, to, MoveFlag::DoublePawnPush));
                }
            }
        }

        // Non-promotion captures
        let mut cap_l = shift_cap_left(normal_pawns) & their_occ & target_mask;
        while cap_l.any() {
            let to = cap_l.pop_lsb();
            let from = Square::from_index((to.0 as i8 - cap_left_delta) as u8);
            if !pinned.contains(from) || line(ksq, from).contains(to) {
                list.push(Move::new(from, to, MoveFlag::Capture));
            }
        }
        let mut cap_r = shift_cap_right(normal_pawns) & their_occ & target_mask;
        while cap_r.any() {
            let to = cap_r.pop_lsb();
            let from = Square::from_index((to.0 as i8 - cap_right_delta) as u8);
            if !pinned.contains(from) || line(ksq, from).contains(to) {
                list.push(Move::new(from, to, MoveFlag::Capture));
            }
        }

        // Promotions (quiet & capture promotions are always included even in CAPTURES_ONLY)
        let promo_pawns = pawns & promo_rank;
        if promo_pawns.any() {
            let mut p_push = shift_up(promo_pawns) & empty & target_mask;
            while p_push.any() {
                let to = p_push.pop_lsb();
                let from = Square::from_index((to.0 as i8 - push_delta) as u8);
                if !pinned.contains(from) || line(ksq, from).contains(to) {
                    push_promotions(list, from, to, false);
                }
            }
            let mut p_cap_l = shift_cap_left(promo_pawns) & their_occ & target_mask;
            while p_cap_l.any() {
                let to = p_cap_l.pop_lsb();
                let from = Square::from_index((to.0 as i8 - cap_left_delta) as u8);
                if !pinned.contains(from) || line(ksq, from).contains(to) {
                    push_promotions(list, from, to, true);
                }
            }
            let mut p_cap_r = shift_cap_right(promo_pawns) & their_occ & target_mask;
            while p_cap_r.any() {
                let to = p_cap_r.pop_lsb();
                let from = Square::from_index((to.0 as i8 - cap_right_delta) as u8);
                if !pinned.contains(from) || line(ksq, from).contains(to) {
                    push_promotions(list, from, to, true);
                }
            }
        }

        // En passant
        if let Some(ep_sq) = self.ep_square() {
            let cap_sq = match us {
                Color::White => Square::from_index(ep_sq.0 - 8),
                Color::Black => Square::from_index(ep_sq.0 + 8),
            };
            // If in check, EP is only legal if the captured pawn is the checker or ep_sq blocks.
            if target_mask.contains(ep_sq) || target_mask.contains(cap_sq) {
                let mut attackers = pawn_attacks(us.flip(), ep_sq) & pawns;
                while attackers.any() {
                    let from = attackers.pop_lsb();
                    if self.is_ep_legal(from, ep_sq) {
                        list.push(Move::new(from, ep_sq, MoveFlag::EnPassant));
                    }
                }
            }
        }
    }
}
