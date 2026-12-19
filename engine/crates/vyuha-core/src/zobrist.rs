//! Deterministic Zobrist hashing keys seeded via SplitMix64.
//! Guarantees reproducible bench node counts and TT behavior across runs/platforms.

use crate::types::{CastlingRights, Color, Piece, Square};

/// Deterministic SplitMix64 PRNG.
struct SplitMix64(u64);

impl SplitMix64 {
    const fn new(seed: u64) -> Self {
        Self(seed)
    }

    const fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
}

pub struct ZobristKeys {
    pub pieces: [[[u64; 64]; 6]; 2],
    pub castling: [u64; 16],
    pub ep_file: [u64; 8],
    pub side_to_move: u64,
}

pub const ZOBRIST: ZobristKeys = {
    let mut rng = SplitMix64::new(0x5659_5548_415F_3031); // "VYUHA_01"
    let mut pieces = [[[0u64; 64]; 6]; 2];
    let mut c = 0;
    while c < 2 {
        let mut p = 0;
        while p < 6 {
            let mut s = 0;
            while s < 64 {
                pieces[c][p][s] = rng.next_u64();
                s += 1;
            }
            p += 1;
        }
        c += 1;
    }
    let mut castling = [0u64; 16];
    let mut i = 0;
    while i < 16 {
        castling[i] = rng.next_u64();
        i += 1;
    }
    let mut ep_file = [0u64; 8];
    let mut f = 0;
    while f < 8 {
        ep_file[f] = rng.next_u64();
        f += 1;
    }
    let side_to_move = rng.next_u64();
    ZobristKeys {
        pieces,
        castling,
        ep_file,
        side_to_move,
    }
};

#[inline(always)]
pub const fn piece_key(color: Color, piece: Piece, sq: Square) -> u64 {
    ZOBRIST.pieces[color.index()][piece.index()][sq.index()]
}

#[inline(always)]
pub const fn castling_key(rights: CastlingRights) -> u64 {
    ZOBRIST.castling[rights.index()]
}

#[inline(always)]
pub const fn ep_key(file: u8) -> u64 {
    ZOBRIST.ep_file[(file & 7) as usize]
}

#[inline(always)]
pub const fn side_key() -> u64 {
    ZOBRIST.side_to_move
}
