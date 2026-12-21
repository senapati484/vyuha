//! Precomputed attack tables and portable fancy magic bitboards.
//!
//! Uses deterministic seeded magic generation once via `OnceLock` so zero
//! external magic tables are copied and the engine runs identically on ARM64,
//! x86_64, and WebAssembly without BMI2/PEXT.

use std::sync::OnceLock;

use crate::bitboard::Bitboard;
use crate::types::{Color, Square};

#[derive(Copy, Clone)]
struct Magic {
    mask: u64,
    magic: u64,
    shift: u32,
    offset: usize,
}

pub struct AttackTables {
    pawn: [[Bitboard; 64]; 2],
    knight: [Bitboard; 64],
    king: [Bitboard; 64],
    between: [[Bitboard; 64]; 64],
    line: [[Bitboard; 64]; 64],
    rook_magics: [Magic; 64],
    bishop_magics: [Magic; 64],
    rook_table: Vec<u64>,
    bishop_table: Vec<u64>,
}

static TABLES: OnceLock<AttackTables> = OnceLock::new();

#[inline(always)]
pub fn tables() -> &'static AttackTables {
    TABLES.get_or_init(AttackTables::init)
}

/// Deterministic xorshift64* PRNG for sparse magic candidate generation.
struct Rng(u64);

impl Rng {
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    fn next_sparse(&mut self) -> u64 {
        self.next_u64() & self.next_u64() & self.next_u64()
    }
}

fn rook_mask(sq: usize) -> u64 {
    let r = (sq / 8) as i32;
    let f = (sq % 8) as i32;
    let mut mask = 0u64;
    for rr in (r + 1)..7 { mask |= 1u64 << (rr * 8 + f); }
    for rr in 1..r { mask |= 1u64 << (rr * 8 + f); }
    for ff in (f + 1)..7 { mask |= 1u64 << (r * 8 + ff); }
    for ff in 1..f { mask |= 1u64 << (r * 8 + ff); }
    mask
}

fn bishop_mask(sq: usize) -> u64 {
    let r = (sq / 8) as i32;
    let f = (sq % 8) as i32;
    let mut mask = 0u64;
    for (dr, df) in [(1, 1), (1, -1), (-1, 1), (-1, -1)] {
        let mut rr = r + dr;
        let mut ff = f + df;
        while (1..7).contains(&rr) && (1..7).contains(&ff) {
            mask |= 1u64 << (rr * 8 + ff);
            rr += dr;
            ff += df;
        }
    }
    mask
}

fn slider_attacks_on_the_fly(sq: usize, occ: u64, dirs: &[(i32, i32)]) -> u64 {
    let r = (sq / 8) as i32;
    let f = (sq % 8) as i32;
    let mut attacks = 0u64;
    for &(dr, df) in dirs {
        let mut rr = r + dr;
        let mut ff = f + df;
        while (0..8).contains(&rr) && (0..8).contains(&ff) {
            let bit = 1u64 << (rr * 8 + ff);
            attacks |= bit;
            if (occ & bit) != 0 {
                break;
            }
            rr += dr;
            ff += df;
        }
    }
    attacks
}

const ROOK_DIRS: [(i32, i32); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];
const BISHOP_DIRS: [(i32, i32); 4] = [(1, 1), (1, -1), (-1, 1), (-1, -1)];

fn build_magics(is_rook: bool, rng: &mut Rng) -> ([Magic; 64], Vec<u64>) {
    let dirs: &[(i32, i32)] = if is_rook { &ROOK_DIRS } else { &BISHOP_DIRS };
    let mut magics = [Magic { mask: 0, magic: 0, shift: 0, offset: 0 }; 64];
    let mut full_table = Vec::with_capacity(if is_rook { 102_400 } else { 5_248 });
    let mut occs = Vec::with_capacity(4096);
    let mut attacks = Vec::with_capacity(4096);
    let mut used = vec![0u64; 4096];
    let mut epoch = vec![0u32; 4096];
    let mut cur_epoch = 0u32;

    #[allow(clippy::needless_range_loop)]
    for sq in 0..64 {
        let mask = if is_rook { rook_mask(sq) } else { bishop_mask(sq) };
        let bits = mask.count_ones();
        let size = 1usize << bits;
        let shift = 64 - bits;

        occs.clear();
        attacks.clear();
        let mut subset = 0u64;
        loop {
            occs.push(subset);
            attacks.push(slider_attacks_on_the_fly(sq, subset, dirs));
            subset = subset.wrapping_sub(mask) & mask;
            if subset == 0 {
                break;
            }
        }

        let found_magic = loop {
            let candidate = rng.next_sparse();
            if ((mask.wrapping_mul(candidate)) & 0xFF00_0000_0000_0000).count_ones() < 6 {
                continue;
            }
            cur_epoch = cur_epoch.wrapping_add(1);
            if cur_epoch == 0 {
                epoch.fill(0);
                cur_epoch = 1;
            }
            let mut fail = false;
            for i in 0..size {
                let idx = (occs[i].wrapping_mul(candidate) >> shift) as usize;
                if epoch[idx] != cur_epoch {
                    epoch[idx] = cur_epoch;
                    used[idx] = attacks[i];
                } else if used[idx] != attacks[i] {
                    fail = true;
                    break;
                }
            }
            if !fail {
                break candidate;
            }
        };

        let offset = full_table.len();
        full_table.extend_from_slice(&used[..size]);
        magics[sq] = Magic {
            mask,
            magic: found_magic,
            shift,
            offset,
        };
    }

    (magics, full_table)
}

impl AttackTables {
    fn init() -> Self {
        let mut pawn = [[Bitboard::EMPTY; 64]; 2];
        let mut knight = [Bitboard::EMPTY; 64];
        let mut king = [Bitboard::EMPTY; 64];

        #[allow(clippy::needless_range_loop)]
    for sq in 0..64 {
            let bb = Bitboard(1u64 << sq);
            pawn[Color::White.index()][sq] = bb.north_west() | bb.north_east();
            pawn[Color::Black.index()][sq] = bb.south_west() | bb.south_east();

            let r = (sq / 8) as i32;
            let f = (sq % 8) as i32;
            let mut n = 0u64;
            for (dr, df) in [
                (2, 1), (2, -1), (-2, 1), (-2, -1),
                (1, 2), (1, -2), (-1, 2), (-1, -2),
            ] {
                let (rr, ff) = (r + dr, f + df);
                if (0..8).contains(&rr) && (0..8).contains(&ff) {
                    n |= 1u64 << (rr * 8 + ff);
                }
            }
            knight[sq] = Bitboard(n);

            let mut k = 0u64;
            for dr in -1..=1 {
                for df in -1..=1 {
                    if dr == 0 && df == 0 { continue; }
                    let (rr, ff) = (r + dr, f + df);
                    if (0..8).contains(&rr) && (0..8).contains(&ff) {
                        k |= 1u64 << (rr * 8 + ff);
                    }
                }
            }
            king[sq] = Bitboard(k);
        }

        let mut between = [[Bitboard::EMPTY; 64]; 64];
        let mut line = [[Bitboard::EMPTY; 64]; 64];
        for s1 in 0..64 {
            let (r1, f1) = ((s1 / 8) as i32, (s1 % 8) as i32);
            for s2 in 0..64 {
                if s1 == s2 { continue; }
                let (r2, f2) = ((s2 / 8) as i32, (s2 % 8) as i32);
                let dr = r2 - r1;
                let df = f2 - f1;
                let aligned = dr == 0 || df == 0 || dr.abs() == df.abs();
                if !aligned { continue; }
                let sr = dr.signum();
                let sf = df.signum();

                // Between: strictly between s1 and s2
                let mut rr = r1 + sr;
                let mut ff = f1 + sf;
                let mut b = 0u64;
                while rr != r2 || ff != f2 {
                    b |= 1u64 << (rr * 8 + ff);
                    rr += sr;
                    ff += sf;
                }
                between[s1][s2] = Bitboard(b);

                // Line: all squares on the infinite ray in both directions
                let mut l = 0u64;
                let mut rr = r1;
                let mut ff = f1;
                while (0..8).contains(&rr) && (0..8).contains(&ff) {
                    l |= 1u64 << (rr * 8 + ff);
                    rr += sr;
                    ff += sf;
                }
                rr = r1 - sr;
                ff = f1 - sf;
                while (0..8).contains(&rr) && (0..8).contains(&ff) {
                    l |= 1u64 << (rr * 8 + ff);
                    rr -= sr;
                    ff -= sf;
                }
                line[s1][s2] = Bitboard(l);
            }
        }

        let mut rng = Rng(0xA1B2_C3D4_E5F6_0719);
        let (rook_magics, rook_table) = build_magics(true, &mut rng);
        let (bishop_magics, bishop_table) = build_magics(false, &mut rng);

        Self {
            pawn,
            knight,
            king,
            between,
            line,
            rook_magics,
            bishop_magics,
            rook_table,
            bishop_table,
        }
    }

    #[inline(always)]
    pub fn pawn(&self, color: Color, sq: Square) -> Bitboard {
        self.pawn[color.index()][sq.index()]
    }

    #[inline(always)]
    pub fn knight(&self, sq: Square) -> Bitboard {
        self.knight[sq.index()]
    }

    #[inline(always)]
    pub fn king(&self, sq: Square) -> Bitboard {
        self.king[sq.index()]
    }

    #[inline(always)]
    pub fn rook(&self, sq: Square, occ: Bitboard) -> Bitboard {
        let m = self.rook_magics[sq.index()];
        let idx = ((occ.0 & m.mask).wrapping_mul(m.magic) >> m.shift) as usize;
        Bitboard(self.rook_table[m.offset + idx])
    }

    #[inline(always)]
    pub fn bishop(&self, sq: Square, occ: Bitboard) -> Bitboard {
        let m = self.bishop_magics[sq.index()];
        let idx = ((occ.0 & m.mask).wrapping_mul(m.magic) >> m.shift) as usize;
        Bitboard(self.bishop_table[m.offset + idx])
    }

    #[inline(always)]
    pub fn queen(&self, sq: Square, occ: Bitboard) -> Bitboard {
        self.rook(sq, occ) | self.bishop(sq, occ)
    }

    #[inline(always)]
    pub fn between(&self, a: Square, b: Square) -> Bitboard {
        self.between[a.index()][b.index()]
    }

    #[inline(always)]
    pub fn line(&self, a: Square, b: Square) -> Bitboard {
        self.line[a.index()][b.index()]
    }
}

#[inline(always)]
pub fn pawn_attacks(color: Color, sq: Square) -> Bitboard {
    tables().pawn(color, sq)
}

#[inline(always)]
pub fn knight_attacks(sq: Square) -> Bitboard {
    tables().knight(sq)
}

#[inline(always)]
pub fn king_attacks(sq: Square) -> Bitboard {
    tables().king(sq)
}

#[inline(always)]
pub fn rook_attacks(sq: Square, occ: Bitboard) -> Bitboard {
    tables().rook(sq, occ)
}

#[inline(always)]
pub fn bishop_attacks(sq: Square, occ: Bitboard) -> Bitboard {
    tables().bishop(sq, occ)
}

#[inline(always)]
pub fn queen_attacks(sq: Square, occ: Bitboard) -> Bitboard {
    tables().queen(sq, occ)
}

#[inline(always)]
pub fn between(a: Square, b: Square) -> Bitboard {
    tables().between(a, b)
}

#[inline(always)]
pub fn line(a: Square, b: Square) -> Bitboard {
    tables().line(a, b)
}
