//! Tapered hand-written evaluation (HCE) with named `EvalBreakdown` terms.
//!
//! Uses a `const TRACK: bool` generic so search pays zero overhead for building
//! the term-by-term breakdown, while Phase 8 explanations share the exact same math.

use core::ops::{Add, AddAssign, Sub, SubAssign};
use std::sync::OnceLock;
use vyuha_core::attacks::{bishop_attacks, king_attacks, knight_attacks, pawn_attacks, queen_attacks, rook_attacks};
use vyuha_core::bitboard::{Bitboard, FILE_A, RANK_2, RANK_7};
use vyuha_core::{Board, Color, Piece, Square};

/// Packed middlegame / endgame evaluation pair (centipawns, White minus Black).
#[derive(Copy, Clone, Debug, Default, Eq, PartialEq)]
pub struct Score {
    pub mg: i32,
    pub eg: i32,
}

impl Score {
    #[inline(always)]
    pub const fn new(mg: i32, eg: i32) -> Self {
        Self { mg, eg }
    }

    #[inline(always)]
    pub const fn zero() -> Self {
        Self { mg: 0, eg: 0 }
    }

    #[inline(always)]
    pub const fn taper(self, phase: i32) -> i32 {
        (self.mg * phase + self.eg * (MAX_PHASE - phase)) / MAX_PHASE
    }
}

impl Add for Score {
    type Output = Score;
    #[inline(always)]
    fn add(self, rhs: Score) -> Score {
        Score::new(self.mg + rhs.mg, self.eg + rhs.eg)
    }
}

impl AddAssign for Score {
    #[inline(always)]
    fn add_assign(&mut self, rhs: Score) {
        self.mg += rhs.mg;
        self.eg += rhs.eg;
    }
}

impl Sub for Score {
    type Output = Score;
    #[inline(always)]
    fn sub(self, rhs: Score) -> Score {
        Score::new(self.mg - rhs.mg, self.eg - rhs.eg)
    }
}

impl SubAssign for Score {
    #[inline(always)]
    fn sub_assign(&mut self, rhs: Score) {
        self.mg -= rhs.mg;
        self.eg -= rhs.eg;
    }
}

/// Named, human-readable evaluation terms (White minus Black, tapered centipawns).
/// Retained permanently for Phase 8's `"Why this move?"` reasoning trace.
#[derive(Copy, Clone, Debug, Default, Eq, PartialEq)]
pub struct EvalBreakdown {
    pub phase: i32,
    pub material: i32,
    pub pst: i32,
    pub passed_pawns: i32,
    pub pawn_structure: i32,
    pub bishop_pair: i32,
    pub rook_files: i32,
    pub mobility: i32,
    pub king_safety: i32,
    pub tempo_white: i32,
    pub total_white: i32,
}

impl EvalBreakdown {
    #[inline(always)]
    pub const fn total_for_side(&self, side: Color) -> i32 {
        match side {
            Color::White => self.total_white,
            Color::Black => -self.total_white,
        }
    }
}

const MAX_PHASE: i32 = 24;
const PHASE_WEIGHT: [i32; 6] = [0, 1, 1, 2, 4, 0];

// Material values (MG, EG).
const MATERIAL: [Score; 6] = [
    Score::new(85, 98),    // Pawn
    Score::new(325, 295),  // Knight
    Score::new(340, 315),  // Bishop
    Score::new(495, 535),  // Rook
    Score::new(975, 950),  // Queen
    Score::new(0, 0),      // King
];

// Piece-square tables indexed from White's perspective (a1=0 .. h8=63, rank 1 first).
// Written cleanly from scratch based on classical chess principles.
#[rustfmt::skip]
const PST_PAWN_MG: [i32; 64] = [
      0,   0,   0,   0,   0,   0,   0,   0,
     -4,   4,  -2, -10, -10,  -2,   4,  -4,
     -2,  -4,   2,   8,   8,   2,  -4,  -2,
      0,   0,   6,  18,  18,   6,   0,   0,
      4,   8,  14,  24,  24,  14,   8,   4,
     12,  18,  24,  30,  30,  24,  18,  12,
     30,  35,  38,  42,  42,  38,  35,  30,
      0,   0,   0,   0,   0,   0,   0,   0,
];

#[rustfmt::skip]
const PST_PAWN_EG: [i32; 64] = [
      0,   0,   0,   0,   0,   0,   0,   0,
     -6,  -4,  -4,  -2,  -2,  -4,  -4,  -6,
     -4,  -2,  -2,   0,   0,  -2,  -2,  -4,
      2,   2,   4,   6,   6,   4,   2,   2,
     10,  10,  12,  14,  14,  12,  10,  10,
     24,  24,  26,  28,  28,  26,  24,  24,
     50,  52,  54,  56,  56,  54,  52,  50,
      0,   0,   0,   0,   0,   0,   0,   0,
];

#[rustfmt::skip]
const PST_KNIGHT_MG: [i32; 64] = [
    -38, -24, -18, -14, -14, -18, -24, -38,
    -26, -12,  -4,   2,   2,  -4, -12, -26,
    -14,   4,  12,  16,  16,  12,   4, -14,
     -8,   8,  18,  24,  24,  18,   8,  -8,
     -6,  12,  22,  28,  28,  22,  12,  -6,
    -10,  10,  20,  24,  24,  20,  10, -10,
    -22,  -6,   4,   8,   8,   4,  -6, -22,
    -42, -28, -20, -16, -16, -20, -28, -42,
];

#[rustfmt::skip]
const PST_KNIGHT_EG: [i32; 64] = [
    -32, -22, -14, -10, -10, -14, -22, -32,
    -20, -10,  -2,   4,   4,  -2, -10, -20,
    -12,  -2,  10,  14,  14,  10,  -2, -12,
     -8,   4,  14,  20,  20,  14,   4,  -8,
     -8,   4,  14,  20,  20,  14,   4,  -8,
    -12,  -2,  10,  14,  14,  10,  -2, -12,
    -20, -10,  -2,   4,   4,  -2, -10, -20,
    -34, -24, -16, -12, -12, -16, -24, -34,
];

#[rustfmt::skip]
const PST_BISHOP_MG: [i32; 64] = [
    -18, -10,  -8,  -8,  -8,  -8, -10, -18,
     -8,  10,   4,   2,   2,   4,  10,  -8,
     -6,   4,  12,  14,  14,  12,   4,  -6,
     -4,   6,  14,  20,  20,  14,   6,  -4,
     -4,  10,  12,  18,  18,  12,  10,  -4,
     -6,   8,  10,  14,  14,  10,   8,  -6,
    -10,   2,   2,   4,   4,   2,   2, -10,
    -20, -12, -10, -10, -10, -10, -12, -20,
];

#[rustfmt::skip]
const PST_BISHOP_EG: [i32; 64] = [
    -16, -10,  -8,  -6,  -6,  -8, -10, -16,
    -10,   0,   2,   4,   4,   2,   0, -10,
     -6,   2,   8,  10,  10,   8,   2,  -6,
     -4,   4,  10,  14,  14,  10,   4,  -4,
     -4,   4,  10,  14,  14,  10,   4,  -4,
     -6,   2,   8,  10,  10,   8,   2,  -6,
    -10,   0,   2,   4,   4,   2,   0, -10,
    -16, -10,  -8,  -6,  -6,  -8, -10, -16,
];

#[rustfmt::skip]
const PST_ROOK_MG: [i32; 64] = [
     -4,   0,   6,  10,  10,   6,   0,  -4,
     -6,  -2,   0,   4,   4,   0,  -2,  -6,
     -8,  -4,  -2,   2,   2,  -2,  -4,  -8,
     -6,  -2,   0,   4,   4,   0,  -2,  -6,
     -4,   0,   4,   6,   6,   4,   0,  -4,
      0,   6,   8,  10,  10,   8,   6,   0,
     14,  18,  20,  24,  24,  20,  18,  14,
      4,   6,   8,  10,  10,   8,   6,   4,
];

#[rustfmt::skip]
const PST_ROOK_EG: [i32; 64] = [
     -4,  -2,   0,   2,   2,   0,  -2,  -4,
     -4,  -2,   0,   2,   2,   0,  -2,  -4,
     -2,   0,   2,   4,   4,   2,   0,  -2,
      0,   2,   4,   6,   6,   4,   2,   0,
      2,   4,   6,   8,   8,   6,   4,   2,
      4,   6,   8,  10,  10,   8,   6,   4,
     10,  12,  14,  16,  16,  14,  12,  10,
      6,   8,  10,  12,  12,  10,   8,   6,
];

#[rustfmt::skip]
const PST_QUEEN_MG: [i32; 64] = [
    -18, -10,  -6,  -2,  -2,  -6, -10, -18,
    -10,   0,   4,   4,   4,   4,   0, -10,
     -6,   4,   6,   8,   8,   6,   4,  -6,
     -4,   2,   6,   8,   8,   6,   2,  -4,
     -4,   2,   6,   8,   8,   6,   2,  -4,
     -6,   2,   6,   8,   8,   6,   2,  -6,
    -10,  -2,   2,   4,   4,   2,  -2, -10,
    -18, -10,  -6,  -4,  -4,  -6, -10, -18,
];

#[rustfmt::skip]
const PST_QUEEN_EG: [i32; 64] = [
    -24, -14,  -8,  -6,  -6,  -8, -14, -24,
    -14,  -6,   0,   2,   2,   0,  -6, -14,
     -8,   0,   8,  12,  12,   8,   0,  -8,
     -6,   2,  12,  18,  18,  12,   2,  -6,
     -6,   2,  12,  18,  18,  12,   2,  -6,
     -8,   0,   8,  12,  12,   8,   0,  -8,
    -14,  -6,   0,   2,   2,   0,  -6, -14,
    -24, -14,  -8,  -6,  -6,  -8, -14, -24,
];

#[rustfmt::skip]
const PST_KING_MG: [i32; 64] = [
     20,  28,  10,  -4,  -4,  10,  28,  20,
     16,  18,   0,  -8,  -8,   0,  18,  16,
    -14, -14, -16, -20, -20, -16, -14, -14,
    -24, -24, -28, -32, -32, -28, -24, -24,
    -30, -30, -34, -38, -38, -34, -30, -30,
    -34, -34, -38, -42, -42, -38, -34, -34,
    -36, -36, -40, -44, -44, -40, -36, -36,
    -40, -40, -44, -48, -48, -44, -40, -40,
];

#[rustfmt::skip]
const PST_KING_EG: [i32; 64] = [
    -36, -24, -16, -12, -12, -16, -24, -36,
    -24, -10,   0,   6,   6,   0, -10, -24,
    -16,   0,  14,  20,  20,  14,   0, -16,
    -12,   6,  20,  28,  28,  20,   6, -12,
    -12,   6,  20,  28,  28,  20,   6, -12,
    -16,   0,  14,  20,  20,  14,   0, -16,
    -24, -10,   0,   6,   6,   0, -10, -24,
    -36, -24, -16, -12, -12, -16, -24, -36,
];

const PST_MG: [&[i32; 64]; 6] = [
    &PST_PAWN_MG,
    &PST_KNIGHT_MG,
    &PST_BISHOP_MG,
    &PST_ROOK_MG,
    &PST_QUEEN_MG,
    &PST_KING_MG,
];

const PST_EG: [&[i32; 64]; 6] = [
    &PST_PAWN_EG,
    &PST_KNIGHT_EG,
    &PST_BISHOP_EG,
    &PST_ROOK_EG,
    &PST_QUEEN_EG,
    &PST_KING_EG,
];

// Positional bonus/penalty constants.
const BISHOP_PAIR: Score = Score::new(32, 48);
const DOUBLED_PAWN: Score = Score::new(-12, -20);
const ISOLATED_PAWN: Score = Score::new(-14, -18);
const CONNECTED_PAWN: Score = Score::new(7, 10);
const PASSED_PAWN_MG: [i32; 8] = [0, 5, 10, 20, 38, 65, 105, 0];
const PASSED_PAWN_EG: [i32; 8] = [0, 10, 18, 34, 60, 100, 155, 0];
const ROOK_OPEN_FILE: Score = Score::new(22, 12);
const ROOK_SEMI_OPEN_FILE: Score = Score::new(12, 6);
const ROOK_ON_SEVENTH: Score = Score::new(18, 28);
const TEMPO_BONUS: Score = Score::new(10, 8);

// Mobility slopes per safe move square (centered around typical counts).
const KNIGHT_MOB: Score = Score::new(4, 4);
const BISHOP_MOB: Score = Score::new(4, 4);
const ROOK_MOB: Score = Score::new(2, 3);
const QUEEN_MOB: Score = Score::new(1, 2);

// King safety constants (middlegame-heavy).
const SHIELD_RANK_1: i32 = 14;
const SHIELD_RANK_2: i32 = 6;
const KING_OPEN_FILE_PENALTY: i32 = -20;
const KING_SEMI_OPEN_FILE_PENALTY: i32 = -10;
const ATTACK_WEIGHT: [i32; 6] = [0, 2, 2, 3, 5, 0];

struct PawnMasks {
    passed: [[Bitboard; 64]; 2],
    adjacent_files: [Bitboard; 8],
    files: [Bitboard; 8],
}

fn pawn_masks() -> &'static PawnMasks {
    static MASKS: OnceLock<PawnMasks> = OnceLock::new();
    MASKS.get_or_init(|| {
        let mut files = [Bitboard::EMPTY; 8];
        let mut adjacent_files = [Bitboard::EMPTY; 8];
        for (f, slot) in files.iter_mut().enumerate() {
            *slot = Bitboard(FILE_A << f);
        }
        for f in 0..8usize {
            let mut adj = 0u64;
            if f > 0 { adj |= files[f - 1].0; }
            if f < 7 { adj |= files[f + 1].0; }
            adjacent_files[f] = Bitboard(adj);
        }

        let mut passed = [[Bitboard::EMPTY; 64]; 2];
        #[allow(clippy::needless_range_loop)]
        for sq in 0..64usize {
            let f = sq % 8;
            let r = sq / 8;
            let span = files[f].0 | adjacent_files[f].0;
            let mut w_mask = 0u64;
            for rr in (r + 1)..8 {
                w_mask |= 0xFFu64 << (rr * 8);
            }
            let mut b_mask = 0u64;
            for rr in 0..r {
                b_mask |= 0xFFu64 << (rr * 8);
            }
            passed[Color::White.index()][sq] = Bitboard(span & w_mask);
            passed[Color::Black.index()][sq] = Bitboard(span & b_mask);
        }

        PawnMasks {
            passed,
            adjacent_files,
            files,
        }
    })
}

#[inline(always)]
fn pawn_attacks_bb(pawns: Bitboard, color: Color) -> Bitboard {
    match color {
        Color::White => pawns.north_west() | pawns.north_east(),
        Color::Black => pawns.south_west() | pawns.south_east(),
    }
}

#[inline(always)]
fn relative_rank(sq: Square, color: Color) -> usize {
    match color {
        Color::White => sq.rank() as usize,
        Color::Black => (7 - sq.rank()) as usize,
    }
}

#[inline(always)]
fn chebyshev_dist(a: Square, b: Square) -> i32 {
    let df = (a.file() as i32 - b.file() as i32).abs();
    let dr = (a.rank() as i32 - b.rank() as i32).abs();
    df.max(dr)
}

#[inline]
fn eval_king_shield(our_pawns: Bitboard, ksq: Square, color: Color) -> i32 {
    let kf = ksq.file() as i32;
    let kr = ksq.rank() as i32;
    let dir: i32 = match color {
        Color::White => 1,
        Color::Black => -1,
    };
    let mut bonus = 0i32;
    for df in -1..=1 {
        let f = kf + df;
        if !(0..8).contains(&f) {
            continue;
        }
        let r1 = kr + dir;
        if (0..8).contains(&r1) && our_pawns.contains(Square::from_coords(f as u8, r1 as u8)) {
            bonus += SHIELD_RANK_1;
            continue;
        }
        let r2 = kr + 2 * dir;
        if (0..8).contains(&r2) && our_pawns.contains(Square::from_coords(f as u8, r2 as u8)) {
            bonus += SHIELD_RANK_2;
        }
    }
    bonus
}

fn eval_inner<const TRACK: bool>(board: &Board) -> (i32, EvalBreakdown) {
    let masks = pawn_masks();
    let occ = board.all_occ();

    let mut phase = 0i32;
    let mut material = Score::zero();
    let mut pst = Score::zero();
    let mut passed_pawns = Score::zero();
    let mut pawn_structure = Score::zero();
    let mut bishop_pair = Score::zero();
    let mut rook_files = Score::zero();
    let mut mobility = Score::zero();
    let mut king_safety = Score::zero();

    let w_pawns = board.piece_bb(Color::White, Piece::Pawn);
    let b_pawns = board.piece_bb(Color::Black, Piece::Pawn);
    let pawn_bb = [w_pawns, b_pawns];
    let enemy_pawn_attacks = [
        pawn_attacks_bb(b_pawns, Color::Black),
        pawn_attacks_bb(w_pawns, Color::White),
    ];
    let king_sq = [board.king_square(Color::White), board.king_square(Color::Black)];
    let king_zone = [
        king_attacks(king_sq[0]) | Bitboard::from_square(king_sq[0]),
        king_attacks(king_sq[1]) | Bitboard::from_square(king_sq[1]),
    ];

    for color in Color::ALL {
        let c = color.index();
        let e = color.flip().index();
        let sign = if color == Color::White { 1 } else { -1 };
        let our_occ = board.occ(color);
        let our_pawns = pawn_bb[c];
        let their_pawns = pawn_bb[e];
        let safe_squares = !our_occ & !enemy_pawn_attacks[c];

        // Material + PST + positional features per piece.
        let mut s_mat = Score::zero();
        let mut s_pst = Score::zero();
        let mut s_passed = Score::zero();
        let mut s_pstruct = Score::zero();
        let mut s_bpair = Score::zero();
        let mut s_rfile = Score::zero();
        let mut s_mob = Score::zero();
        let mut s_ks = Score::zero();
        let mut attack_units = 0i32;

        // Doubled pawn count computed once per file (handles doubled, tripled, etc.).
        for f in 0..8usize {
            let cnt = (our_pawns & masks.files[f]).count() as i32;
            if cnt > 1 {
                s_pstruct += Score::new(DOUBLED_PAWN.mg * (cnt - 1), DOUBLED_PAWN.eg * (cnt - 1));
            }
        }

        // Pawns
        let mut pawns = our_pawns;
        while pawns.any() {
            let sq = pawns.pop_lsb();
            let pst_sq = if color == Color::White { sq } else { sq.flip_rank() };
            s_mat += MATERIAL[Piece::Pawn.index()];
            s_pst += Score::new(PST_MG[0][pst_sq.index()], PST_EG[0][pst_sq.index()]);

            let f = sq.file() as usize;
            // Isolated pawn: no friendly pawns on adjacent files.
            if (our_pawns & masks.adjacent_files[f]).is_empty() {
                s_pstruct += ISOLATED_PAWN;
            } else {
                // Connected/defended pawn bonus.
                let defenders = pawn_attacks(color.flip(), sq) & our_pawns;
                if defenders.any() {
                    s_pstruct += CONNECTED_PAWN;
                }
            }

            // Passed pawn.
            if (their_pawns & masks.passed[c][sq.index()]).is_empty() {
                let rr = relative_rank(sq, color);
                let mut eg_bonus = PASSED_PAWN_EG[rr];
                let mg_bonus = PASSED_PAWN_MG[rr];
                // Endgame king proximity: closer friendly king helps, closer enemy king hurts.
                if rr >= 4 {
                    let front_sq = match color {
                        Color::White => Square::from_index((sq.0 + 8).min(63)),
                        Color::Black => Square::from_index(sq.0.saturating_sub(8)),
                    };
                    eg_bonus += (chebyshev_dist(front_sq, king_sq[e]) * 4)
                        - (chebyshev_dist(front_sq, king_sq[c]) * 3);
                }
                s_passed += Score::new(mg_bonus, eg_bonus);
            }
        }

        // Knights
        let mut knights = board.piece_bb(color, Piece::Knight);
        while knights.any() {
            let sq = knights.pop_lsb();
            let pst_sq = if color == Color::White { sq } else { sq.flip_rank() };
            phase += PHASE_WEIGHT[Piece::Knight.index()];
            s_mat += MATERIAL[Piece::Knight.index()];
            s_pst += Score::new(PST_MG[1][pst_sq.index()], PST_EG[1][pst_sq.index()]);
            let att = knight_attacks(sq);
            let mob = (att & safe_squares).count() as i32 - 4;
            s_mob += Score::new(mob * KNIGHT_MOB.mg, mob * KNIGHT_MOB.eg);
            if (att & king_zone[e]).any() {
                attack_units += ATTACK_WEIGHT[Piece::Knight.index()];
            }
        }

        // Bishops
        let bishops = board.piece_bb(color, Piece::Bishop);
        if bishops.count() >= 2 {
            s_bpair += BISHOP_PAIR;
        }
        let mut bbb = bishops;
        while bbb.any() {
            let sq = bbb.pop_lsb();
            let pst_sq = if color == Color::White { sq } else { sq.flip_rank() };
            phase += PHASE_WEIGHT[Piece::Bishop.index()];
            s_mat += MATERIAL[Piece::Bishop.index()];
            s_pst += Score::new(PST_MG[2][pst_sq.index()], PST_EG[2][pst_sq.index()]);
            let att = bishop_attacks(sq, occ);
            let mob = (att & safe_squares).count() as i32 - 6;
            s_mob += Score::new(mob * BISHOP_MOB.mg, mob * BISHOP_MOB.eg);
            if (att & king_zone[e]).any() {
                attack_units += ATTACK_WEIGHT[Piece::Bishop.index()];
            }
        }

        // Rooks
        let seventh_rank = match color {
            Color::White => RANK_7,
            Color::Black => RANK_2,
        };
        let mut rooks = board.piece_bb(color, Piece::Rook);
        while rooks.any() {
            let sq = rooks.pop_lsb();
            let pst_sq = if color == Color::White { sq } else { sq.flip_rank() };
            phase += PHASE_WEIGHT[Piece::Rook.index()];
            s_mat += MATERIAL[Piece::Rook.index()];
            s_pst += Score::new(PST_MG[3][pst_sq.index()], PST_EG[3][pst_sq.index()]);
            let att = rook_attacks(sq, occ);
            let mob = (att & safe_squares).count() as i32 - 7;
            s_mob += Score::new(mob * ROOK_MOB.mg, mob * ROOK_MOB.eg);

            let f_bb = masks.files[sq.file() as usize];
            if (our_pawns & f_bb).is_empty() {
                if (their_pawns & f_bb).is_empty() {
                    s_rfile += ROOK_OPEN_FILE;
                } else {
                    s_rfile += ROOK_SEMI_OPEN_FILE;
                }
            }
            if (Bitboard::from_square(sq).0 & seventh_rank) != 0 {
                s_rfile += ROOK_ON_SEVENTH;
            }
            if (att & king_zone[e]).any() {
                attack_units += ATTACK_WEIGHT[Piece::Rook.index()];
            }
        }

        // Queens
        let mut queens = board.piece_bb(color, Piece::Queen);
        while queens.any() {
            let sq = queens.pop_lsb();
            let pst_sq = if color == Color::White { sq } else { sq.flip_rank() };
            phase += PHASE_WEIGHT[Piece::Queen.index()];
            s_mat += MATERIAL[Piece::Queen.index()];
            s_pst += Score::new(PST_MG[4][pst_sq.index()], PST_EG[4][pst_sq.index()]);
            let att = queen_attacks(sq, occ);
            let mob = (att & safe_squares).count() as i32 - 14;
            s_mob += Score::new(mob * QUEEN_MOB.mg, mob * QUEEN_MOB.eg);
            if (att & king_zone[e]).any() {
                attack_units += ATTACK_WEIGHT[Piece::Queen.index()];
            }
        }

        // King PST + King safety (pawn shield & open files around own king)
        let ksq = king_sq[c];
        let k_pst_sq = if color == Color::White { ksq } else { ksq.flip_rank() };
        s_pst += Score::new(PST_MG[5][k_pst_sq.index()], PST_EG[5][k_pst_sq.index()]);

        let mut mg_ks = eval_king_shield(our_pawns, ksq, color);
        let kf = ksq.file() as i32;
        for df in -1..=1 {
            let f = kf + df;
            if !(0..8).contains(&f) {
                continue;
            }
            let f_bb = masks.files[f as usize];
            if (our_pawns & f_bb).is_empty() {
                if (their_pawns & f_bb).is_empty() {
                    mg_ks += KING_OPEN_FILE_PENALTY;
                } else {
                    mg_ks += KING_SEMI_OPEN_FILE_PENALTY;
                }
            }
        }
        s_ks += Score::new(mg_ks, 0);

        // Apply quadratic attacker pressure against the ENEMY king (only when enemy has heavy pieces or >=2 attackers).
        if attack_units > 0 {
            let pressure = (attack_units * attack_units) / 2;
            s_ks += Score::new(pressure.min(180), 0);
        }

        if sign > 0 {
            material += s_mat;
            pst += s_pst;
            passed_pawns += s_passed;
            pawn_structure += s_pstruct;
            bishop_pair += s_bpair;
            rook_files += s_rfile;
            mobility += s_mob;
            king_safety += s_ks;
        } else {
            material -= s_mat;
            pst -= s_pst;
            passed_pawns -= s_passed;
            pawn_structure -= s_pstruct;
            bishop_pair -= s_bpair;
            rook_files -= s_rfile;
            mobility -= s_mob;
            king_safety -= s_ks;
        }
    }

    phase = phase.min(MAX_PHASE);
    let tempo = match board.side() {
        Color::White => TEMPO_BONUS,
        Color::Black => Score::new(-TEMPO_BONUS.mg, -TEMPO_BONUS.eg),
    };

    let total_score = material
        + pst
        + passed_pawns
        + pawn_structure
        + bishop_pair
        + rook_files
        + mobility
        + king_safety
        + tempo;
    let total_white = total_score.taper(phase);
    let side_score = match board.side() {
        Color::White => total_white,
        Color::Black => -total_white,
    };

    if TRACK {
        let breakdown = EvalBreakdown {
            phase,
            material: material.taper(phase),
            pst: pst.taper(phase),
            passed_pawns: passed_pawns.taper(phase),
            pawn_structure: pawn_structure.taper(phase),
            bishop_pair: bishop_pair.taper(phase),
            rook_files: rook_files.taper(phase),
            mobility: mobility.taper(phase),
            king_safety: king_safety.taper(phase),
            tempo_white: tempo.taper(phase),
            total_white,
        };
        (side_score, breakdown)
    } else {
        (side_score, EvalBreakdown::default())
    }
}

/// Fast tapered evaluation from the perspective of `board.side()` (centipawns).
#[inline]
pub fn evaluate(board: &Board) -> i32 {
    eval_inner::<false>(board).0
}

/// Full term-by-term evaluation breakdown (White minus Black) for Phase 8 explanations.
#[inline]
pub fn evaluate_breakdown(board: &Board) -> EvalBreakdown {
    let (_, bd) = eval_inner::<true>(board);
    debug_assert_eq!(evaluate(board), bd.total_for_side(board.side()));
    bd
}
