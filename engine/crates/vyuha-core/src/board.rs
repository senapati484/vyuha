//! Board representation, incremental Zobrist hashing, make/unmake, FEN, and draw detection.

use crate::attacks::{bishop_attacks, king_attacks, knight_attacks, pawn_attacks, rook_attacks};
use crate::bitboard::{Bitboard, DARK_SQUARES, LIGHT_SQUARES};
use crate::types::{CastlingRights, Color, Move, MoveFlag, Piece, Square, CASTLING_SPOIL};
use crate::zobrist;

pub const STARTPOS_FEN: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/// Irreversible per-ply metadata pushed on `make_move` and popped on `unmake_move`.
#[derive(Copy, Clone, Debug)]
pub struct StateInfo {
    pub castling: CastlingRights,
    pub ep_square: Option<Square>,
    pub halfmove: u16,
    pub hash: u64,
    pub captured: Option<Piece>,
    pub checkers: Bitboard,
    pub blockers_for_king: [Bitboard; 2],
    pub pinners: [Bitboard; 2],
}

impl Default for StateInfo {
    fn default() -> Self {
        Self {
            castling: CastlingRights::NONE,
            ep_square: None,
            halfmove: 0,
            hash: 0,
            captured: None,
            checkers: Bitboard::EMPTY,
            blockers_for_king: [Bitboard::EMPTY; 2],
            pinners: [Bitboard::EMPTY; 2],
        }
    }
}

#[derive(Clone)]
pub struct Board {
    pieces: [[Bitboard; 6]; 2],
    occ: [Bitboard; 2],
    all_occ: Bitboard,
    mailbox: [Option<(Color, Piece)>; 64],
    side: Color,
    fullmove: u16,
    history: Vec<StateInfo>,
}

impl Board {
    pub fn startpos() -> Self {
        Self::from_fen(STARTPOS_FEN).expect("valid startpos FEN")
    }

    pub fn from_fen(fen: &str) -> Result<Self, String> {
        let parts: Vec<&str> = fen.split_whitespace().collect();
        if parts.len() < 4 {
            return Err(format!("FEN has fewer than 4 fields: {fen}"));
        }

        let mut board = Board {
            pieces: [[Bitboard::EMPTY; 6]; 2],
            occ: [Bitboard::EMPTY; 2],
            all_occ: Bitboard::EMPTY,
            mailbox: [None; 64],
            side: Color::White,
            fullmove: 1,
            history: Vec::with_capacity(256),
        };

        let ranks: Vec<&str> = parts[0].split('/').collect();
        if ranks.len() != 8 {
            return Err(format!("FEN must have 8 ranks: {fen}"));
        }

        for (r_idx, rank_str) in ranks.iter().enumerate() {
            let rank = (7 - r_idx) as u8;
            let mut file = 0u8;
            for ch in rank_str.chars() {
                if let Some(d) = ch.to_digit(10) {
                    if d == 0 || file + d as u8 > 8 {
                        return Err(format!("invalid empty run '{ch}' in FEN: {fen}"));
                    }
                    file += d as u8;
                } else {
                    if file >= 8 {
                        return Err(format!("rank overflow in FEN: {fen}"));
                    }
                    let (color, piece) = Piece::from_char(ch)
                        .ok_or_else(|| format!("invalid piece '{ch}' in FEN: {fen}"))?;
                    let sq = Square::from_coords(file, rank);
                    board.put_piece_raw(color, piece, sq);
                    file += 1;
                }
            }
            if file != 8 {
                return Err(format!("rank {rank} incomplete in FEN: {fen}"));
            }
        }

        board.side = match parts[1] {
            "w" => Color::White,
            "b" => Color::Black,
            other => return Err(format!("invalid side to move '{other}' in FEN")),
        };

        let castling = CastlingRights::from_fen(parts[2])
            .ok_or_else(|| format!("invalid castling field '{}' in FEN", parts[2]))?;

        let ep_square = if parts[3] == "-" {
            None
        } else {
            Some(
                Square::from_algebraic(parts[3])
                    .ok_or_else(|| format!("invalid en passant square '{}' in FEN", parts[3]))?,
            )
        };

        let halfmove = if parts.len() > 4 {
            parts[4]
                .parse::<u16>()
                .map_err(|_| format!("invalid halfmove clock '{}' in FEN", parts[4]))?
        } else {
            0
        };

        board.fullmove = if parts.len() > 5 {
            parts[5]
                .parse::<u16>()
                .map_err(|_| format!("invalid fullmove number '{}' in FEN", parts[5]))?
        } else {
            1
        };

        if board.pieces[Color::White.index()][Piece::King.index()].is_empty()
            || board.pieces[Color::Black.index()][Piece::King.index()].is_empty()
        {
            return Err("FEN must contain both kings".to_string());
        }

        let mut st = StateInfo {
            castling,
            ep_square,
            halfmove,
            hash: 0,
            captured: None,
            checkers: Bitboard::EMPTY,
            blockers_for_king: [Bitboard::EMPTY; 2],
            pinners: [Bitboard::EMPTY; 2],
        };
        st.hash = board.compute_hash(&st);
        board.history.push(st);
        board.update_check_info();
        Ok(board)
    }

    pub fn to_fen(&self) -> String {
        let mut s = String::with_capacity(64);
        for rank in (0..8u8).rev() {
            let mut empty = 0u8;
            for file in 0..8u8 {
                let sq = Square::from_coords(file, rank);
                match self.mailbox[sq.index()] {
                    Some((c, p)) => {
                        if empty > 0 {
                            s.push((b'0' + empty) as char);
                            empty = 0;
                        }
                        s.push(p.to_char(c));
                    }
                    None => empty += 1,
                }
            }
            if empty > 0 {
                s.push((b'0' + empty) as char);
            }
            if rank > 0 {
                s.push('/');
            }
        }
        s.push(' ');
        s.push(match self.side {
            Color::White => 'w',
            Color::Black => 'b',
        });
        s.push(' ');
        s.push_str(&self.state().castling.to_fen());
        s.push(' ');
        match self.state().ep_square {
            Some(sq) => s.push_str(&sq.to_algebraic()),
            None => s.push('-'),
        }
        s.push(' ');
        s.push_str(&self.state().halfmove.to_string());
        s.push(' ');
        s.push_str(&self.fullmove.to_string());
        s
    }

    #[inline(always)]
    pub fn state(&self) -> &StateInfo {
        self.history.last().expect("state stack never empty")
    }

    #[inline(always)]
    fn state_mut(&mut self) -> &mut StateInfo {
        self.history.last_mut().expect("state stack never empty")
    }

    #[inline(always)]
    pub fn side(&self) -> Color {
        self.side
    }

    #[inline(always)]
    pub fn fullmove(&self) -> u16 {
        self.fullmove
    }

    #[inline(always)]
    pub fn hash(&self) -> u64 {
        self.state().hash
    }

    #[inline(always)]
    pub fn halfmove(&self) -> u16 {
        self.state().halfmove
    }

    #[inline(always)]
    pub fn castling(&self) -> CastlingRights {
        self.state().castling
    }

    #[inline(always)]
    pub fn ep_square(&self) -> Option<Square> {
        self.state().ep_square
    }

    #[inline(always)]
    pub fn checkers(&self) -> Bitboard {
        self.state().checkers
    }

    #[inline(always)]
    pub fn in_check(&self) -> bool {
        self.state().checkers.any()
    }

    #[inline(always)]
    pub fn blockers_for_king(&self, color: Color) -> Bitboard {
        self.state().blockers_for_king[color.index()]
    }

    #[inline(always)]
    pub fn piece_bb(&self, color: Color, piece: Piece) -> Bitboard {
        self.pieces[color.index()][piece.index()]
    }

    #[inline(always)]
    pub fn occ(&self, color: Color) -> Bitboard {
        self.occ[color.index()]
    }

    #[inline(always)]
    pub fn all_occ(&self) -> Bitboard {
        self.all_occ
    }

    #[inline(always)]
    pub fn piece_at(&self, sq: Square) -> Option<(Color, Piece)> {
        self.mailbox[sq.index()]
    }

    #[inline(always)]
    pub fn king_square(&self, color: Color) -> Square {
        self.pieces[color.index()][Piece::King.index()].lsb_square()
    }

    #[inline(always)]
    pub fn last_captured(&self) -> Option<Piece> {
        self.state().captured
    }

    #[inline(always)]
    pub fn ply_count(&self) -> usize {
        self.history.len().saturating_sub(1)
    }

    #[inline(always)]
    pub fn is_square_attacked(&self, sq: Square, by: Color, occ: Bitboard) -> bool {
        let b = by.index();
        if (pawn_attacks(by.flip(), sq) & self.pieces[b][Piece::Pawn.index()]).any() {
            return true;
        }
        if (knight_attacks(sq) & self.pieces[b][Piece::Knight.index()]).any() {
            return true;
        }
        if (king_attacks(sq) & self.pieces[b][Piece::King.index()]).any() {
            return true;
        }
        let diag = self.pieces[b][Piece::Bishop.index()] | self.pieces[b][Piece::Queen.index()];
        if (bishop_attacks(sq, occ) & diag).any() {
            return true;
        }
        let ortho = self.pieces[b][Piece::Rook.index()] | self.pieces[b][Piece::Queen.index()];
        (rook_attacks(sq, occ) & ortho).any()
    }

    /// All pieces (of either color) attacking `sq` with given occupancy `occ`.
    #[inline(always)]
    pub fn attackers_to(&self, sq: Square, occ: Bitboard) -> Bitboard {
        let w = Color::White.index();
        let b = Color::Black.index();
        let white_pawns = pawn_attacks(Color::Black, sq) & self.pieces[w][Piece::Pawn.index()];
        let black_pawns = pawn_attacks(Color::White, sq) & self.pieces[b][Piece::Pawn.index()];
        let knights = knight_attacks(sq)
            & (self.pieces[w][Piece::Knight.index()] | self.pieces[b][Piece::Knight.index()]);
        let kings = king_attacks(sq)
            & (self.pieces[w][Piece::King.index()] | self.pieces[b][Piece::King.index()]);
        let bishops = bishop_attacks(sq, occ)
            & (self.pieces[w][Piece::Bishop.index()]
                | self.pieces[b][Piece::Bishop.index()]
                | self.pieces[w][Piece::Queen.index()]
                | self.pieces[b][Piece::Queen.index()]);
        let rooks = rook_attacks(sq, occ)
            & (self.pieces[w][Piece::Rook.index()]
                | self.pieces[b][Piece::Rook.index()]
                | self.pieces[w][Piece::Queen.index()]
                | self.pieces[b][Piece::Queen.index()]);
        white_pawns | black_pawns | knights | kings | bishops | rooks
    }

    #[inline(always)]
    fn put_piece_raw(&mut self, color: Color, piece: Piece, sq: Square) {
        let bb = Bitboard::from_square(sq);
        self.pieces[color.index()][piece.index()] |= bb;
        self.occ[color.index()] |= bb;
        self.all_occ |= bb;
        self.mailbox[sq.index()] = Some((color, piece));
    }

    #[inline(always)]
    fn remove_piece_raw(&mut self, color: Color, piece: Piece, sq: Square) {
        let bb = Bitboard::from_square(sq);
        self.pieces[color.index()][piece.index()] ^= bb;
        self.occ[color.index()] ^= bb;
        self.all_occ ^= bb;
        self.mailbox[sq.index()] = None;
    }

    #[inline(always)]
    fn move_piece_raw(&mut self, color: Color, piece: Piece, from: Square, to: Square) {
        let from_to = Bitboard::from_square(from) | Bitboard::from_square(to);
        self.pieces[color.index()][piece.index()] ^= from_to;
        self.occ[color.index()] ^= from_to;
        self.all_occ ^= from_to;
        self.mailbox[from.index()] = None;
        self.mailbox[to.index()] = Some((color, piece));
    }

    fn compute_hash(&self, st: &StateInfo) -> u64 {
        let mut h = 0u64;
        for c in Color::ALL {
            for p in Piece::ALL {
                let mut bb = self.pieces[c.index()][p.index()];
                while bb.any() {
                    let sq = bb.pop_lsb();
                    h ^= zobrist::piece_key(c, p, sq);
                }
            }
        }
        h ^= zobrist::castling_key(st.castling);
        if let Some(ep) = st.ep_square {
            h ^= zobrist::ep_key(ep.file());
        }
        if self.side == Color::Black {
            h ^= zobrist::side_key();
        }
        h
    }

    /// Recomputes `checkers` (for side to move), `blockers_for_king`, and `pinners`.
    #[inline]
    fn update_check_info(&mut self) {
        let us = self.side;
        let them = us.flip();
        let our_king = self.king_square(us);
        let occ = self.all_occ;

        let t = them.index();
        let mut checkers = (pawn_attacks(us, our_king) & self.pieces[t][Piece::Pawn.index()])
            | (knight_attacks(our_king) & self.pieces[t][Piece::Knight.index()]);
        let enemy_diag = self.pieces[t][Piece::Bishop.index()] | self.pieces[t][Piece::Queen.index()];
        let enemy_ortho = self.pieces[t][Piece::Rook.index()] | self.pieces[t][Piece::Queen.index()];
        checkers |= bishop_attacks(our_king, occ) & enemy_diag;
        checkers |= rook_attacks(our_king, occ) & enemy_ortho;

        let mut blockers = [Bitboard::EMPTY; 2];
        let mut pinners = [Bitboard::EMPTY; 2];

        for c in Color::ALL {
            let ksq = self.king_square(c);
            let e = c.flip().index();
            let snipers = (bishop_attacks(ksq, Bitboard::EMPTY)
                & (self.pieces[e][Piece::Bishop.index()] | self.pieces[e][Piece::Queen.index()]))
                | (rook_attacks(ksq, Bitboard::EMPTY)
                    & (self.pieces[e][Piece::Rook.index()] | self.pieces[e][Piece::Queen.index()]));
            let mut sbb = snipers;
            while sbb.any() {
                let sniper_sq = sbb.pop_lsb();
                let b = crate::attacks::between(ksq, sniper_sq) & occ;
                if b.any() && !b.more_than_one() {
                    blockers[c.index()] |= b;
                    if (b & self.occ[c.index()]).any() {
                        pinners[e] |= Bitboard::from_square(sniper_sq);
                    }
                }
            }
        }

        let st = self.state_mut();
        st.checkers = checkers;
        st.blockers_for_king = blockers;
        st.pinners = pinners;
    }

    /// Makes a **legal** move and updates incremental hash & check/pin state.
    pub fn make_move(&mut self, mv: Move) {
        let prev = *self.state();
        let us = self.side;
        let them = us.flip();
        let from = mv.from();
        let to = mv.to();
        let flag = mv.flag();

        let (_, moving_piece) = self.mailbox[from.index()].expect("source square occupied");
        let mut hash = prev.hash;
        if let Some(ep) = prev.ep_square {
            hash ^= zobrist::ep_key(ep.file());
        }
        hash ^= zobrist::castling_key(prev.castling);

        let mut captured = None;
        let mut halfmove = prev.halfmove + 1;
        let mut ep_square = None;

        // Handle capture (normal or en passant)
        if flag == MoveFlag::EnPassant as u8 {
            let cap_sq = match us {
                Color::White => Square::from_index(to.0 - 8),
                Color::Black => Square::from_index(to.0 + 8),
            };
            self.remove_piece_raw(them, Piece::Pawn, cap_sq);
            hash ^= zobrist::piece_key(them, Piece::Pawn, cap_sq);
            captured = Some(Piece::Pawn);
            halfmove = 0;
        } else if mv.is_capture() {
            let (_, cap_piece) = self.mailbox[to.index()].expect("capture target occupied");
            self.remove_piece_raw(them, cap_piece, to);
            hash ^= zobrist::piece_key(them, cap_piece, to);
            captured = Some(cap_piece);
            halfmove = 0;
        }

        // Move the piece (handling promotions)
        hash ^= zobrist::piece_key(us, moving_piece, from);
        if let Some(promo_piece) = mv.promotion_piece() {
            self.remove_piece_raw(us, Piece::Pawn, from);
            self.put_piece_raw(us, promo_piece, to);
            hash ^= zobrist::piece_key(us, promo_piece, to);
            halfmove = 0;
        } else {
            self.move_piece_raw(us, moving_piece, from, to);
            hash ^= zobrist::piece_key(us, moving_piece, to);
        }

        if moving_piece == Piece::Pawn {
            halfmove = 0;
            if flag == MoveFlag::DoublePawnPush as u8 {
                let ep = match us {
                    Color::White => Square::from_index(from.0 + 8),
                    Color::Black => Square::from_index(from.0 - 8),
                };
                ep_square = Some(ep);
                hash ^= zobrist::ep_key(ep.file());
            }
        } else if flag == MoveFlag::KingCastle as u8 {
            let (r_from, r_to) = match us {
                Color::White => (Square::H1, Square::F1),
                Color::Black => (Square::H8, Square::F8),
            };
            self.move_piece_raw(us, Piece::Rook, r_from, r_to);
            hash ^= zobrist::piece_key(us, Piece::Rook, r_from);
            hash ^= zobrist::piece_key(us, Piece::Rook, r_to);
        } else if flag == MoveFlag::QueenCastle as u8 {
            let (r_from, r_to) = match us {
                Color::White => (Square::A1, Square::D1),
                Color::Black => (Square::A8, Square::D8),
            };
            self.move_piece_raw(us, Piece::Rook, r_from, r_to);
            hash ^= zobrist::piece_key(us, Piece::Rook, r_from);
            hash ^= zobrist::piece_key(us, Piece::Rook, r_to);
        }

        let castling = CastlingRights(
            prev.castling.0 & CASTLING_SPOIL[from.index()] & CASTLING_SPOIL[to.index()],
        );
        hash ^= zobrist::castling_key(castling);
        hash ^= zobrist::side_key();

        self.side = them;
        if us == Color::Black {
            self.fullmove += 1;
        }

        self.history.push(StateInfo {
            castling,
            ep_square,
            halfmove,
            hash,
            captured,
            checkers: Bitboard::EMPTY,
            blockers_for_king: [Bitboard::EMPTY; 2],
            pinners: [Bitboard::EMPTY; 2],
        });
        self.update_check_info();

        debug_assert_eq!(self.state().hash, self.compute_hash(self.state()));
    }

    /// Reverts the last move made by `make_move`.
    pub fn unmake_move(&mut self, mv: Move) {
        let popped = self.history.pop().expect("cannot unmake initial state");
        self.side = self.side.flip();
        let us = self.side;
        let them = us.flip();
        if us == Color::Black {
            self.fullmove -= 1;
        }

        let from = mv.from();
        let to = mv.to();
        let flag = mv.flag();

        if mv.is_promotion() {
            let promo_piece = mv.promotion_piece().unwrap();
            self.remove_piece_raw(us, promo_piece, to);
            self.put_piece_raw(us, Piece::Pawn, from);
        } else {
            let (_, piece) = self.mailbox[to.index()].expect("dest square occupied on unmake");
            self.move_piece_raw(us, piece, to, from);
        }

        if flag == MoveFlag::KingCastle as u8 {
            let (r_from, r_to) = match us {
                Color::White => (Square::H1, Square::F1),
                Color::Black => (Square::H8, Square::F8),
            };
            self.move_piece_raw(us, Piece::Rook, r_to, r_from);
        } else if flag == MoveFlag::QueenCastle as u8 {
            let (r_from, r_to) = match us {
                Color::White => (Square::A1, Square::D1),
                Color::Black => (Square::A8, Square::D8),
            };
            self.move_piece_raw(us, Piece::Rook, r_to, r_from);
        }

        if flag == MoveFlag::EnPassant as u8 {
            let cap_sq = match us {
                Color::White => Square::from_index(to.0 - 8),
                Color::Black => Square::from_index(to.0 + 8),
            };
            self.put_piece_raw(them, Piece::Pawn, cap_sq);
        } else if let Some(cap_piece) = popped.captured {
            self.put_piece_raw(them, cap_piece, to);
        }

        debug_assert_eq!(self.state().hash, self.compute_hash(self.state()));
    }

    /// Passes the turn (for Null-Move Pruning in search). Caller must ensure not in check.
    pub fn make_null_move(&mut self) {
        let prev = *self.state();
        let mut hash = prev.hash ^ zobrist::side_key();
        if let Some(ep) = prev.ep_square {
            hash ^= zobrist::ep_key(ep.file());
        }
        self.side = self.side.flip();
        self.history.push(StateInfo {
            castling: prev.castling,
            ep_square: None,
            halfmove: 0, // break repetition detection across null moves
            hash,
            captured: None,
            checkers: Bitboard::EMPTY,
            blockers_for_king: prev.blockers_for_king,
            pinners: prev.pinners,
        });
        self.update_check_info();
    }

    pub fn unmake_null_move(&mut self) {
        self.history.pop();
        self.side = self.side.flip();
    }

    /// Returns `true` if the current position hash has appeared at least `threshold`
    /// earlier times within the reversible halfmove window (`1` = 2-fold, `2` = 3-fold).
    pub fn is_repetition(&self, threshold: usize) -> bool {
        let len = self.history.len();
        let hm = self.state().halfmove as usize;
        if len <= 2 || hm < 4 {
            return false;
        }
        let target = self.state().hash;
        let max_back = hm.min(len - 1);
        let mut count = 0usize;
        let mut back = 2usize;
        while back <= max_back {
            if self.history[len - 1 - back].hash == target {
                count += 1;
                if count >= threshold {
                    return true;
                }
            }
            back += 2;
        }
        false
    }

    #[inline(always)]
    pub fn is_fifty_move_draw(&self) -> bool {
        self.state().halfmove >= 100
    }

    /// Standard FIDE dead-position insufficient material subset:
    /// K vs K, K+N vs K, K+B vs K, and K+B vs K+B on same-colored squares.
    pub fn is_insufficient_material(&self) -> bool {
        let w = Color::White.index();
        let b = Color::Black.index();
        let pawns = self.pieces[w][Piece::Pawn.index()] | self.pieces[b][Piece::Pawn.index()];
        let rooks = self.pieces[w][Piece::Rook.index()] | self.pieces[b][Piece::Rook.index()];
        let queens = self.pieces[w][Piece::Queen.index()] | self.pieces[b][Piece::Queen.index()];
        if (pawns | rooks | queens).any() {
            return false;
        }

        let knights = self.pieces[w][Piece::Knight.index()] | self.pieces[b][Piece::Knight.index()];
        let bishops = self.pieces[w][Piece::Bishop.index()] | self.pieces[b][Piece::Bishop.index()];
        let minor_count = knights.count() + bishops.count();
        if minor_count <= 1 {
            return true;
        }
        if minor_count == 2 && knights.is_empty() {
            let on_light = (bishops.0 & LIGHT_SQUARES) != 0;
            let on_dark = (bishops.0 & DARK_SQUARES) != 0;
            return !(on_light && on_dark);
        }
        false
    }

    #[inline]
    pub fn is_draw(&self) -> bool {
        self.is_fifty_move_draw() || self.is_repetition(2) || self.is_insufficient_material()
    }

    /// Returns `true` if the side to move has non-pawn material (guards NMP zugzwang).
    #[inline]
    pub fn has_non_pawn_material(&self, color: Color) -> bool {
        let c = color.index();
        (self.pieces[c][Piece::Knight.index()]
            | self.pieces[c][Piece::Bishop.index()]
            | self.pieces[c][Piece::Rook.index()]
            | self.pieces[c][Piece::Queen.index()])
        .any()
    }

    /// Checks whether a legal-candidate en passant move leaves our king in check.
    #[inline]
    pub fn is_ep_legal(&self, from: Square, ep_sq: Square) -> bool {
        let us = self.side;
        let them = us.flip();
        let cap_sq = match us {
            Color::White => Square::from_index(ep_sq.0 - 8),
            Color::Black => Square::from_index(ep_sq.0 + 8),
        };
        let mut occ = self.all_occ;
        occ ^= Bitboard::from_square(from) | Bitboard::from_square(cap_sq) | Bitboard::from_square(ep_sq);
        let ksq = self.king_square(us);
        let t = them.index();
        let ortho = self.pieces[t][Piece::Rook.index()] | self.pieces[t][Piece::Queen.index()];
        if (rook_attacks(ksq, occ) & ortho).any() {
            return false;
        }
        let diag = self.pieces[t][Piece::Bishop.index()] | self.pieces[t][Piece::Queen.index()];
        (bishop_attacks(ksq, occ) & diag).is_empty()
    }
}
