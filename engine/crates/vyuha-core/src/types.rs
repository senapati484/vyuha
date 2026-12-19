//! Core chess primitives: Color, Piece, Square, CastlingRights, Move, and MoveList.

use core::fmt;

/// Side to move or piece color.
#[derive(Copy, Clone, Eq, PartialEq, Debug, Hash)]
#[repr(u8)]
pub enum Color {
    White = 0,
    Black = 1,
}

impl Color {
    pub const ALL: [Color; 2] = [Color::White, Color::Black];

    #[inline(always)]
    pub const fn index(self) -> usize {
        self as usize
    }

    #[inline(always)]
    pub const fn flip(self) -> Color {
        match self {
            Color::White => Color::Black,
            Color::Black => Color::White,
        }
    }
}

/// Piece kind (color-independent).
#[derive(Copy, Clone, Eq, PartialEq, Debug, Hash)]
#[repr(u8)]
pub enum Piece {
    Pawn = 0,
    Knight = 1,
    Bishop = 2,
    Rook = 3,
    Queen = 4,
    King = 5,
}

impl Piece {
    pub const ALL: [Piece; 6] = [
        Piece::Pawn,
        Piece::Knight,
        Piece::Bishop,
        Piece::Rook,
        Piece::Queen,
        Piece::King,
    ];

    #[inline(always)]
    pub const fn index(self) -> usize {
        self as usize
    }

    #[inline(always)]
    pub const fn from_index(i: usize) -> Piece {
        match i {
            0 => Piece::Pawn,
            1 => Piece::Knight,
            2 => Piece::Bishop,
            3 => Piece::Rook,
            4 => Piece::Queen,
            _ => Piece::King,
        }
    }

    pub const fn to_char(self, color: Color) -> char {
        let ch = match self {
            Piece::Pawn => 'p',
            Piece::Knight => 'n',
            Piece::Bishop => 'b',
            Piece::Rook => 'r',
            Piece::Queen => 'q',
            Piece::King => 'k',
        };
        match color {
            Color::White => ch.to_ascii_uppercase(),
            Color::Black => ch,
        }
    }

    pub const fn promo_char(self) -> char {
        match self {
            Piece::Knight => 'n',
            Piece::Bishop => 'b',
            Piece::Rook => 'r',
            Piece::Queen => 'q',
            _ => '?',
        }
    }

    pub fn from_char(c: char) -> Option<(Color, Piece)> {
        let color = if c.is_ascii_uppercase() {
            Color::White
        } else {
            Color::Black
        };
        let piece = match c.to_ascii_lowercase() {
            'p' => Piece::Pawn,
            'n' => Piece::Knight,
            'b' => Piece::Bishop,
            'r' => Piece::Rook,
            'q' => Piece::Queen,
            'k' => Piece::King,
            _ => return None,
        };
        Some((color, piece))
    }
}

/// Square index with `a1 = 0 .. h8 = 63` (little-endian rank-file mapping).
#[derive(Copy, Clone, Eq, PartialEq, Debug, Hash, Default)]
#[repr(transparent)]
pub struct Square(pub u8);

impl Square {
    pub const A1: Square = Square(0);
    pub const B1: Square = Square(1);
    pub const C1: Square = Square(2);
    pub const D1: Square = Square(3);
    pub const E1: Square = Square(4);
    pub const F1: Square = Square(5);
    pub const G1: Square = Square(6);
    pub const H1: Square = Square(7);
    pub const A8: Square = Square(56);
    pub const B8: Square = Square(57);
    pub const C8: Square = Square(58);
    pub const D8: Square = Square(59);
    pub const E8: Square = Square(60);
    pub const F8: Square = Square(61);
    pub const G8: Square = Square(62);
    pub const H8: Square = Square(63);

    #[inline(always)]
    pub const fn from_index(idx: u8) -> Square {
        debug_assert!(idx < 64);
        Square(idx)
    }

    #[inline(always)]
    pub const fn from_coords(file: u8, rank: u8) -> Square {
        debug_assert!(file < 8 && rank < 8);
        Square(rank * 8 + file)
    }

    #[inline(always)]
    pub const fn index(self) -> usize {
        self.0 as usize
    }

    #[inline(always)]
    pub const fn file(self) -> u8 {
        self.0 & 7
    }

    #[inline(always)]
    pub const fn rank(self) -> u8 {
        self.0 >> 3
    }

    #[inline(always)]
    pub const fn flip_rank(self) -> Square {
        Square(self.0 ^ 56)
    }

    #[inline(always)]
    pub const fn is_light(self) -> bool {
        ((self.file() + self.rank()) & 1) == 1
    }

    #[inline(always)]
    pub const fn bit(self) -> u64 {
        1u64 << self.0
    }

    pub fn from_algebraic(s: &str) -> Option<Square> {
        let bytes = s.as_bytes();
        if bytes.len() != 2 {
            return None;
        }
        let f = bytes[0];
        let r = bytes[1];
        if !(b'a'..=b'h').contains(&f) || !(b'1'..=b'8').contains(&r) {
            return None;
        }
        Some(Square::from_coords(f - b'a', r - b'1'))
    }

    pub fn to_algebraic(self) -> String {
        let mut s = String::with_capacity(2);
        s.push((b'a' + self.file()) as char);
        s.push((b'1' + self.rank()) as char);
        s
    }
}

impl fmt::Display for Square {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}{}", (b'a' + self.file()) as char, (b'1' + self.rank()) as char)
    }
}

/// Bitfield storing castling rights: bit0=WK, bit1=WQ, bit2=BK, bit3=BQ.
#[derive(Copy, Clone, Eq, PartialEq, Debug, Hash, Default)]
#[repr(transparent)]
pub struct CastlingRights(pub u8);

impl CastlingRights {
    pub const NONE: CastlingRights = CastlingRights(0);
    pub const WK: u8 = 0b0001;
    pub const WQ: u8 = 0b0010;
    pub const BK: u8 = 0b0100;
    pub const BQ: u8 = 0b1000;
    pub const ALL: CastlingRights = CastlingRights(0b1111);

    #[inline(always)]
    pub const fn has(self, mask: u8) -> bool {
        (self.0 & mask) != 0
    }

    #[inline(always)]
    pub const fn index(self) -> usize {
        (self.0 & 0b1111) as usize
    }

    pub fn to_fen(self) -> String {
        if self.0 == 0 {
            return "-".to_string();
        }
        let mut s = String::with_capacity(4);
        if self.has(Self::WK) { s.push('K'); }
        if self.has(Self::WQ) { s.push('Q'); }
        if self.has(Self::BK) { s.push('k'); }
        if self.has(Self::BQ) { s.push('q'); }
        s
    }

    pub fn from_fen(s: &str) -> Option<CastlingRights> {
        if s == "-" {
            return Some(Self::NONE);
        }
        let mut bits = 0u8;
        for c in s.chars() {
            match c {
                'K' => bits |= Self::WK,
                'Q' => bits |= Self::WQ,
                'k' => bits |= Self::BK,
                'q' => bits |= Self::BQ,
                _ => return None,
            }
        }
        Some(CastlingRights(bits))
    }
}

/// Mask applied to castling rights when a piece leaves or lands on a square.
pub const CASTLING_SPOIL: [u8; 64] = {
    let mut table = [0b1111u8; 64];
    table[0] = !CastlingRights::WQ & 0b1111; // a1
    table[4] = !(CastlingRights::WK | CastlingRights::WQ) & 0b1111; // e1
    table[7] = !CastlingRights::WK & 0b1111; // h1
    table[56] = !CastlingRights::BQ & 0b1111; // a8
    table[60] = !(CastlingRights::BK | CastlingRights::BQ) & 0b1111; // e8
    table[63] = !CastlingRights::BK & 0b1111; // h8
    table
};

/// Move flags packed into bits 12..=15 of `Move`.
#[derive(Copy, Clone, Eq, PartialEq, Debug, Hash)]
#[repr(u8)]
pub enum MoveFlag {
    Quiet = 0,
    DoublePawnPush = 1,
    KingCastle = 2,
    QueenCastle = 3,
    Capture = 4,
    EnPassant = 5,
    PromoN = 8,
    PromoB = 9,
    PromoR = 10,
    PromoQ = 11,
    PromoCaptureN = 12,
    PromoCaptureB = 13,
    PromoCaptureR = 14,
    PromoCaptureQ = 15,
}

/// Compact 16-bit move: `[flag:4][to:6][from:6]`.
#[derive(Copy, Clone, Eq, PartialEq, Debug, Hash, Default)]
#[repr(transparent)]
pub struct Move(pub u16);

impl Move {
    pub const NONE: Move = Move(0);

    #[inline(always)]
    pub const fn new(from: Square, to: Square, flag: MoveFlag) -> Move {
        Move((from.0 as u16) | ((to.0 as u16) << 6) | ((flag as u16) << 12))
    }

    #[inline(always)]
    pub const fn is_none(self) -> bool {
        self.0 == 0
    }

    #[inline(always)]
    pub const fn from(self) -> Square {
        Square((self.0 & 0x3F) as u8)
    }

    #[inline(always)]
    pub const fn to(self) -> Square {
        Square(((self.0 >> 6) & 0x3F) as u8)
    }

    #[inline(always)]
    pub const fn flag(self) -> u8 {
        ((self.0 >> 12) & 0x0F) as u8
    }

    #[inline(always)]
    pub const fn is_capture(self) -> bool {
        (self.flag() & 0b0100) != 0
    }

    #[inline(always)]
    pub const fn is_promotion(self) -> bool {
        (self.flag() & 0b1000) != 0
    }

    #[inline(always)]
    pub const fn is_en_passant(self) -> bool {
        self.flag() == MoveFlag::EnPassant as u8
    }

    #[inline(always)]
    pub const fn is_castle(self) -> bool {
        let f = self.flag();
        f == MoveFlag::KingCastle as u8 || f == MoveFlag::QueenCastle as u8
    }

    #[inline(always)]
    pub const fn is_double_push(self) -> bool {
        self.flag() == MoveFlag::DoublePawnPush as u8
    }

    #[inline(always)]
    pub const fn promotion_piece(self) -> Option<Piece> {
        if !self.is_promotion() {
            return None;
        }
        Some(match self.flag() & 0b0011 {
            0 => Piece::Knight,
            1 => Piece::Bishop,
            2 => Piece::Rook,
            _ => Piece::Queen,
        })
    }

    pub fn to_uci(self) -> String {
        if self.is_none() {
            return "0000".to_string();
        }
        let mut s = String::with_capacity(5);
        s.push((b'a' + self.from().file()) as char);
        s.push((b'1' + self.from().rank()) as char);
        s.push((b'a' + self.to().file()) as char);
        s.push((b'1' + self.to().rank()) as char);
        if let Some(p) = self.promotion_piece() {
            s.push(p.promo_char());
        }
        s
    }

    pub fn from_uci(board: &crate::Board, uci: &str) -> Option<Move> {
        let mut list = MoveList::new();
        board.generate_legal_moves(&mut list);
        list.as_slice().iter().copied().find(|m| m.to_uci() == uci)
    }
}

impl fmt::Display for Move {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.to_uci())
    }
}

/// Fixed-capacity stack move list (max legal moves in any chess position is 218).
pub const MAX_MOVES: usize = 256;

#[derive(Clone)]
pub struct MoveList {
    moves: [Move; MAX_MOVES],
    len: usize,
}

impl Default for MoveList {
    fn default() -> Self {
        Self::new()
    }
}

impl MoveList {
    #[inline(always)]
    pub const fn new() -> MoveList {
        MoveList {
            moves: [Move::NONE; MAX_MOVES],
            len: 0,
        }
    }

    #[inline(always)]
    pub fn clear(&mut self) {
        self.len = 0;
    }

    #[inline(always)]
    pub fn push(&mut self, mv: Move) {
        debug_assert!(self.len < MAX_MOVES);
        self.moves[self.len] = mv;
        self.len += 1;
    }

    #[inline(always)]
    pub fn len(&self) -> usize {
        self.len
    }

    #[inline(always)]
    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    #[inline(always)]
    pub fn as_slice(&self) -> &[Move] {
        &self.moves[..self.len]
    }

    #[inline(always)]
    pub fn as_mut_slice(&mut self) -> &mut [Move] {
        &mut self.moves[..self.len]
    }

    #[inline(always)]
    pub fn get(&self, idx: usize) -> Move {
        self.moves[idx]
    }

    #[inline(always)]
    pub fn swap(&mut self, i: usize, j: usize) {
        self.moves.swap(i, j);
    }
}
