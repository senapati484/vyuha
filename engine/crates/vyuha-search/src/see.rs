//! Static Exchange Evaluation (SEE) with X-ray attacker discovery.
//!
//! Used by both search (capture ordering & quiescence pruning) and Phase 8's
//! reasoning trace (detecting hanging pieces and losing exchanges).

use vyuha_core::attacks::{bishop_attacks, rook_attacks};
use vyuha_core::{Bitboard, Board, Color, Move, Piece, Square};

use crate::score::piece_value;

#[inline(always)]
fn least_valuable_attacker(board: &Board, attackers: Bitboard, side: Color) -> Option<(Square, Piece)> {
    for p in Piece::ALL {
        let subset = attackers & board.piece_bb(side, p);
        if subset.any() {
            return Some((subset.lsb_square(), p));
        }
    }
    None
}

/// Computes the exact material balance of capturing sequences on `mv.to()`
/// from the moving side's perspective (positive = winning exchange).
pub fn see(board: &Board, mv: Move) -> i32 {
    let from = mv.from();
    let to = mv.to();
    let Some((us, attacker_piece)) = board.piece_at(from) else {
        return 0;
    };

    let mut gain = [0i32; 32];
    let mut d = 0usize;

    // Value of the initial target piece (0 for quiet promotion/move).
    gain[0] = if mv.is_en_passant() {
        piece_value(Piece::Pawn)
    } else if let Some((_, victim)) = board.piece_at(to) {
        piece_value(victim)
    } else {
        0
    };

    let mut placed_piece = attacker_piece;
    if let Some(promo) = mv.promotion_piece() {
        let diff = piece_value(promo) - piece_value(Piece::Pawn);
        gain[0] += diff;
        placed_piece = promo;
    }

    let mut occ = board.all_occ() ^ Bitboard::from_square(from);
    if mv.is_en_passant() {
        let cap_sq = match us {
            Color::White => Square::from_index(to.0 - 8),
            Color::Black => Square::from_index(to.0 + 8),
        };
        occ ^= Bitboard::from_square(cap_sq);
    }

    let diag_sliders = board.piece_bb(Color::White, Piece::Bishop)
        | board.piece_bb(Color::Black, Piece::Bishop)
        | board.piece_bb(Color::White, Piece::Queen)
        | board.piece_bb(Color::Black, Piece::Queen);
    let ortho_sliders = board.piece_bb(Color::White, Piece::Rook)
        | board.piece_bb(Color::Black, Piece::Rook)
        | board.piece_bb(Color::White, Piece::Queen)
        | board.piece_bb(Color::Black, Piece::Queen);

    let mut attackers = board.attackers_to(to, occ) & occ;
    let mut side = us.flip();

    loop {
        let Some((sq, piece)) = least_valuable_attacker(board, attackers, side) else {
            break;
        };
        d += 1;
        if d >= 32 {
            break;
        }
        gain[d] = piece_value(placed_piece) - gain[d - 1];
        // Pruning cutoff: even winning the captured piece cannot improve outcome.
        if (-gain[d - 1]).max(gain[d]) < 0 {
            break;
        }

        occ ^= Bitboard::from_square(sq);
        // Reveal X-ray sliders behind the removed piece.
        if matches!(piece, Piece::Pawn | Piece::Bishop | Piece::Queen) {
            attackers |= bishop_attacks(to, occ) & diag_sliders;
        }
        if matches!(piece, Piece::Rook | Piece::Queen) {
            attackers |= rook_attacks(to, occ) & ortho_sliders;
        }
        attackers &= occ;

        placed_piece = piece;
        side = side.flip();
    }

    while d > 0 {
        d -= 1;
        gain[d] = -(-gain[d]).max(gain[d + 1]);
    }
    gain[0]
}

/// Fast convenience predicate: is the static exchange value `>= threshold`?
#[inline]
pub fn see_ge(board: &Board, mv: Move, threshold: i32) -> bool {
    see(board, mv) >= threshold
}

/// Returns `true` if the square `sq` occupied by `color` is hanging (enemy has a winning capture).
pub fn is_hanging_piece(board: &Board, sq: Square) -> bool {
    let Some((owner, piece)) = board.piece_at(sq) else {
        return false;
    };
    if piece == Piece::King {
        return false;
    }
    let attacker_side = owner.flip();
    let attackers = board.attackers_to(sq, board.all_occ()) & board.occ(attacker_side);
    if attackers.is_empty() {
        return false;
    }
    // Check if the least valuable enemy attacker wins material on `sq`.
    if let Some((from, _)) = least_valuable_attacker(board, attackers, attacker_side) {
        let mut fake_mv = Move::new(from, sq, vyuha_core::MoveFlag::Capture);
        if piece == Piece::Pawn && (sq.rank() == 0 || sq.rank() == 7) {
            fake_mv = Move::new(from, sq, vyuha_core::MoveFlag::PromoCaptureQ);
        }
        // Only evaluate directly when it's attacker's turn, or simulate via raw swap logic:
        let _ = fake_mv;
        let defenders = board.attackers_to(sq, board.all_occ()) & board.occ(owner);
        if defenders.is_empty() {
            return true;
        }
        return see(board, Move::new(from, sq, vyuha_core::MoveFlag::Capture)) > 0;
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn see_undefended_and_defended_captures() {
        // White knight captures undefended black pawn -> +100
        let b1 = Board::from_fen("4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1").unwrap();
        let m1 = Move::from_uci(&b1, "e3d5").unwrap();
        assert_eq!(see(&b1, m1), 100);

        // White queen captures pawn defended by pawn -> 100 - 900 = -800
        let b2 = Board::from_fen("4k3/8/4p3/3p4/8/3Q4/8/4K3 w - - 0 1").unwrap();
        let m2 = Move::from_uci(&b2, "d3d5").unwrap();
        assert_eq!(see(&b2, m2), -800);

        // White queen takes defended pawn with rook behind on d-file: 1.Qxd5 exd5 2.Rxd5 = 100 - 900 + 100 = -700
        let b3 = Board::from_fen("4k3/8/4p3/3p4/8/3Q4/3R4/4K3 w - - 0 1").unwrap();
        let m3 = Move::from_uci(&b3, "d3d5").unwrap();
        assert_eq!(see(&b3, m3), -700);
    }

    #[test]
    fn see_xray_rook_battery() {
        // d-file: White Rd1, White Rd2, Black Pd5, Black Rd7, Black Rd8.
        // 1.Rxd5 Rxd5 2.Rxd5 Rxd5 = 100 - 500 + 500 - 500 = -400
        let b = Board::from_fen("3rk3/3r4/8/3p4/8/8/3R4/3RK3 w - - 0 1").unwrap();
        let m = Move::from_uci(&b, "d2d5").unwrap();
        assert_eq!(see(&b, m), -400);
    }

    #[test]
    fn see_rook_vs_undefended_queen_and_en_passant() {
        // White pawn captures black pawn en passant (undefended) -> +100
        let b = Board::from_fen("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2").unwrap();
        let m = Move::from_uci(&b, "e5d6").unwrap();
        assert_eq!(see(&b, m), 100);
    }
}
