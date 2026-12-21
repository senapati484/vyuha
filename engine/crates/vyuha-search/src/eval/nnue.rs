//! Dual-perspective NNUE `(768 -> 256) x 2 -> 1` with SCReLU activation.
//!
//! Byte layout matches `jw1912/bullet` `examples/simple.rs` `SavedFormat`:
//! - `l0w`: `[i16; 768 * 256]` quantised by `QA = 255` (feature-major: `feature * HIDDEN + h`)
//! - `l0b`: `[i16; 256]`       quantised by `QA = 255`
//! - `l1w`: `[i16; 2 * 256]`   quantised by `QB = 64` (`[stm_weights, ntm_weights]`)
//! - `l1b`: `i16`              quantised by `QA * QB`
//!
//! Total size: `(768 * 256 + 256 + 512 + 1) * 2 = 394,754` bytes (~385 KiB).
//!
//! Because `Chess768` features do not depend on king squares, every move (including
//! king moves and castling) updates the accumulator in O(1) without full refreshes.

use vyuha_core::{Board, Color, Move, Piece, Square};

pub const INPUT_SIZE: usize = 768;
pub const HIDDEN_SIZE: usize = 256;
pub const QA: i32 = 255;
pub const QB: i32 = 64;
pub const SCALE: i32 = 400;

pub const L0W_LEN: usize = INPUT_SIZE * HIDDEN_SIZE;
pub const L0B_LEN: usize = HIDDEN_SIZE;
pub const L1W_LEN: usize = 2 * HIDDEN_SIZE;
pub const NET_BYTES: usize = (L0W_LEN + L0B_LEN + L1W_LEN + 1) * 2;

/// Maps `(perspective, piece_color, piece, sq)` to its `Chess768` feature index.
#[inline(always)]
pub const fn feature_index(perspective: Color, color: Color, piece: Piece, sq: Square) -> usize {
    let rel_color = match perspective {
        Color::White => color.index(),
        Color::Black => color.flip().index(),
    };
    let rel_sq = match perspective {
        Color::White => sq.index(),
        Color::Black => sq.flip_rank().index(),
    };
    rel_color * 384 + piece.index() * 64 + rel_sq
}

/// Quantised NNUE weights stored in little-endian `i16`.
#[derive(Clone)]
pub struct Network {
    pub l0w: Box<[i16; L0W_LEN]>,
    pub l0b: [i16; L0B_LEN],
    pub l1w: [i16; L1W_LEN],
    pub l1b: i16,
}

impl Network {
    pub fn zeroed() -> Self {
        Self {
            l0w: vec![0i16; L0W_LEN].try_into().unwrap(),
            l0b: [0i16; L0B_LEN],
            l1w: [0i16; L1W_LEN],
            l1b: 0,
        }
    }

    /// Loads a `bullet`-quantised raw binary network (`NET_BYTES = 394,754`,
    /// or 64-byte-aligned `bullet` files padded with ASCII `"bullet"`).
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, String> {
        let padded = (NET_BYTES + 63) & !63;
        let ok_len = bytes.len() == NET_BYTES
            || (bytes.len() == padded && bytes[NET_BYTES..].starts_with(b"bullet"));
        if !ok_len {
            return Err(format!(
                "NNUE byte length mismatch: got {}, expected {NET_BYTES}",
                bytes.len()
            ));
        }
        let mut cursor = 0usize;
        let mut next_i16 = || {
            let v = i16::from_le_bytes([bytes[cursor], bytes[cursor + 1]]);
            cursor += 2;
            v
        };

        let mut l0w_vec = Vec::with_capacity(L0W_LEN);
        for _ in 0..L0W_LEN {
            l0w_vec.push(next_i16());
        }
        let mut l0b = [0i16; L0B_LEN];
        for v in &mut l0b {
            *v = next_i16();
        }
        let mut l1w = [0i16; L1W_LEN];
        for v in &mut l1w {
            *v = next_i16();
        }
        let l1b = next_i16();

        Ok(Self {
            l0w: l0w_vec.try_into().unwrap(),
            l0b,
            l1w,
            l1b,
        })
    }

    /// Serialises weights to little-endian raw bytes (`NET_BYTES`).
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(NET_BYTES);
        for &v in self.l0w.iter() {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for &v in &self.l0b {
            out.extend_from_slice(&v.to_le_bytes());
        }
        for &v in &self.l1w {
            out.extend_from_slice(&v.to_le_bytes());
        }
        out.extend_from_slice(&self.l1b.to_le_bytes());
        out
    }

    /// Overflow-safe SCReLU forward pass in `i32` (avoids `255^2 > i16::MAX` wraparound).
    /// Uses explicit NEON intrinsics on `aarch64` (bit-exact with scalar reference).
    #[inline]
    pub fn evaluate_accumulator(&self, acc: &Accumulator, side: Color) -> i32 {
        let (stm, ntm) = match side {
            Color::White => (&acc.white, &acc.black),
            Color::Black => (&acc.black, &acc.white),
        };
        let w_stm = &self.l1w[..HIDDEN_SIZE];
        let w_ntm = &self.l1w[HIDDEN_SIZE..L1W_LEN];

        let sum = screlu_dot_i16(stm, w_stm) + screlu_dot_i16(ntm, w_ntm);

        // `sum` has scale QA^2 * QB; dividing by QA aligns with `l1b` (scale QA * QB).
        let output = sum / QA + self.l1b as i32;
        (output * SCALE) / (QA * QB)
    }

    /// Convenience non-incremental evaluation (refreshes accumulator from scratch).
    pub fn evaluate_board(&self, board: &Board) -> i32 {
        let mut acc = Accumulator::new();
        acc.refresh(self, board);
        self.evaluate_accumulator(&acc, board.side())
    }
}

/// Dual-perspective incremental hidden-layer accumulator (64-byte cache-line aligned).
#[repr(C, align(64))]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Accumulator {
    pub white: [i16; HIDDEN_SIZE],
    pub black: [i16; HIDDEN_SIZE],
}

impl Default for Accumulator {
    fn default() -> Self {
        Self::new()
    }
}

impl Accumulator {
    pub const fn new() -> Self {
        Self {
            white: [0i16; HIDDEN_SIZE],
            black: [0i16; HIDDEN_SIZE],
        }
    }

    /// Recomputes both perspectives from scratch for `board`.
    pub fn refresh(&mut self, net: &Network, board: &Board) {
        self.white = net.l0b;
        self.black = net.l0b;
        for color in Color::ALL {
            for piece in Piece::ALL {
                let mut bb = board.piece_bb(color, piece);
                while bb.any() {
                    let sq = bb.pop_lsb();
                    self.add_piece(net, color, piece, sq);
                }
            }
        }
    }

    #[inline(always)]
    pub fn add_piece(&mut self, net: &Network, color: Color, piece: Piece, sq: Square) {
        let wf = feature_index(Color::White, color, piece, sq) * HIDDEN_SIZE;
        let bf = feature_index(Color::Black, color, piece, sq) * HIDDEN_SIZE;
        vec_add_i16(&mut self.white, &net.l0w[wf..wf + HIDDEN_SIZE]);
        vec_add_i16(&mut self.black, &net.l0w[bf..bf + HIDDEN_SIZE]);
    }

    #[inline(always)]
    pub fn remove_piece(&mut self, net: &Network, color: Color, piece: Piece, sq: Square) {
        let wf = feature_index(Color::White, color, piece, sq) * HIDDEN_SIZE;
        let bf = feature_index(Color::Black, color, piece, sq) * HIDDEN_SIZE;
        vec_sub_i16(&mut self.white, &net.l0w[wf..wf + HIDDEN_SIZE]);
        vec_sub_i16(&mut self.black, &net.l0w[bf..bf + HIDDEN_SIZE]);
    }

    #[inline(always)]
    pub fn copy_from(&mut self, other: &Accumulator) {
        self.white.copy_from_slice(&other.white);
        self.black.copy_from_slice(&other.black);
    }

    #[inline(always)]
    pub fn move_piece(&mut self, net: &Network, color: Color, piece: Piece, from: Square, to: Square) {
        let wf_from = feature_index(Color::White, color, piece, from) * HIDDEN_SIZE;
        let wf_to = feature_index(Color::White, color, piece, to) * HIDDEN_SIZE;
        let bf_from = feature_index(Color::Black, color, piece, from) * HIDDEN_SIZE;
        let bf_to = feature_index(Color::Black, color, piece, to) * HIDDEN_SIZE;
        vec_sub_add_i16(
            &mut self.white,
            &net.l0w[wf_from..wf_from + HIDDEN_SIZE],
            &net.l0w[wf_to..wf_to + HIDDEN_SIZE],
        );
        vec_sub_add_i16(
            &mut self.black,
            &net.l0w[bf_from..bf_from + HIDDEN_SIZE],
            &net.l0w[bf_to..bf_to + HIDDEN_SIZE],
        );
    }

    /// Incrementally applies `mv` **before** calling `board.make_move(mv)`.
    /// Handles quiet moves, double pawn pushes, captures, en passant, promotions,
    /// capture-promotions, and castling in O(1) without full refreshes.
    #[inline]
    pub fn apply_move(&mut self, net: &Network, board: &Board, mv: Move) {
        let side = board.side();
        let from = mv.from();
        let to = mv.to();

        if mv.is_castle() {
            self.move_piece(net, side, Piece::King, from, to);
            let (r_from, r_to) = match (side, to) {
                (Color::White, Square::G1) => (Square::H1, Square::F1),
                (Color::White, Square::C1) => (Square::A1, Square::D1),
                (Color::Black, Square::G8) => (Square::H8, Square::F8),
                _ => (Square::A8, Square::D8),
            };
            self.move_piece(net, side, Piece::Rook, r_from, r_to);
            return;
        }

        if mv.is_en_passant() {
            self.move_piece(net, side, Piece::Pawn, from, to);
            let cap_sq = if side == Color::White {
                Square::from_index((to.index() - 8) as u8)
            } else {
                Square::from_index((to.index() + 8) as u8)
            };
            self.remove_piece(net, side.flip(), Piece::Pawn, cap_sq);
            return;
        }

        if mv.is_capture() {
            if let Some((cap_color, cap_piece)) = board.piece_at(to) {
                self.remove_piece(net, cap_color, cap_piece, to);
            }
        }

        if let Some(promo) = mv.promotion_piece() {
            self.remove_piece(net, side, Piece::Pawn, from);
            self.add_piece(net, side, promo, to);
        } else if let Some((mv_color, mv_piece)) = board.piece_at(from) {
            self.move_piece(net, mv_color, mv_piece, from, to);
        }
    }
}

/// Compact 10-byte feature delta for lazy incremental NNUE accumulator updates.
/// Every legal FIDE chess move changes at most 4 piece placements (castling).
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct AccDelta {
    /// Packed `u16` op: bits 0..6 = sq (0..63), bits 6..9 = piece (0..5),
    /// bit 9 = color (0=White, 1=Black), bit 10 = is_add (1=add, 0=sub).
    ops: [u16; 4],
    len: u8,
}

impl AccDelta {
    pub const EMPTY: Self = Self { ops: [0; 4], len: 0 };

    #[inline(always)]
    fn push(&mut self, is_add: bool, color: Color, piece: Piece, sq: Square) {
        let packed = (sq.0 as u16)
            | ((piece.index() as u16) << 6)
            | ((color.index() as u16) << 9)
            | ((is_add as u16) << 10);
        self.ops[self.len as usize] = packed;
        self.len += 1;
    }

    /// Captures the piece-placement delta of `mv` **before** `board.make_move(mv)`.
    #[inline]
    pub fn from_move(board: &Board, mv: Move) -> Self {
        let mut d = Self::EMPTY;
        let side = board.side();
        let from = mv.from();
        let to = mv.to();

        if mv.is_castle() {
            d.push(false, side, Piece::King, from);
            d.push(true, side, Piece::King, to);
            let (r_from, r_to) = match (side, to) {
                (Color::White, Square::G1) => (Square::H1, Square::F1),
                (Color::White, Square::C1) => (Square::A1, Square::D1),
                (Color::Black, Square::G8) => (Square::H8, Square::F8),
                _ => (Square::A8, Square::D8),
            };
            d.push(false, side, Piece::Rook, r_from);
            d.push(true, side, Piece::Rook, r_to);
            return d;
        }

        if mv.is_en_passant() {
            d.push(false, side, Piece::Pawn, from);
            d.push(true, side, Piece::Pawn, to);
            let cap_sq = if side == Color::White {
                Square::from_index((to.index() - 8) as u8)
            } else {
                Square::from_index((to.index() + 8) as u8)
            };
            d.push(false, side.flip(), Piece::Pawn, cap_sq);
            return d;
        }

        if mv.is_capture() {
            if let Some((cap_color, cap_piece)) = board.piece_at(to) {
                d.push(false, cap_color, cap_piece, to);
            }
        }

        if let Some(promo) = mv.promotion_piece() {
            d.push(false, side, Piece::Pawn, from);
            d.push(true, side, promo, to);
        } else if let Some((mv_color, mv_piece)) = board.piece_at(from) {
            d.push(false, mv_color, mv_piece, from);
            d.push(true, mv_color, mv_piece, to);
        }
        d
    }

    #[inline(always)]
    pub fn apply_to(&self, net: &Network, acc: &mut Accumulator) {
        let mut i = 0usize;
        let len = self.len as usize;
        // Fast-path fused sub+add pairs (quiet moves, castling, captures).
        while i < len {
            let op = self.ops[i];
            let is_add = (op & (1 << 10)) != 0;
            if !is_add && i + 1 < len && (self.ops[i + 1] & (1 << 10)) != 0 {
                let op2 = self.ops[i + 1];
                let (c1, p1, s1) = unpack_op(op);
                let (c2, p2, s2) = unpack_op(op2);
                let wf_sub = feature_index(Color::White, c1, p1, s1) * HIDDEN_SIZE;
                let wf_add = feature_index(Color::White, c2, p2, s2) * HIDDEN_SIZE;
                let bf_sub = feature_index(Color::Black, c1, p1, s1) * HIDDEN_SIZE;
                let bf_add = feature_index(Color::Black, c2, p2, s2) * HIDDEN_SIZE;
                vec_sub_add_i16(
                    &mut acc.white,
                    &net.l0w[wf_sub..wf_sub + HIDDEN_SIZE],
                    &net.l0w[wf_add..wf_add + HIDDEN_SIZE],
                );
                vec_sub_add_i16(
                    &mut acc.black,
                    &net.l0w[bf_sub..bf_sub + HIDDEN_SIZE],
                    &net.l0w[bf_add..bf_add + HIDDEN_SIZE],
                );
                i += 2;
                continue;
            }
            let (c, p, s) = unpack_op(op);
            if is_add {
                acc.add_piece(net, c, p, s);
            } else {
                acc.remove_piece(net, c, p, s);
            }
            i += 1;
        }
    }
}

#[inline(always)]
const fn unpack_op(op: u16) -> (Color, Piece, Square) {
    let sq = Square((op & 63) as u8);
    let piece = match (op >> 6) & 7 {
        0 => Piece::Pawn,
        1 => Piece::Knight,
        2 => Piece::Bishop,
        3 => Piece::Rook,
        4 => Piece::Queen,
        _ => Piece::King,
    };
    let color = if (op & (1 << 9)) == 0 {
        Color::White
    } else {
        Color::Black
    };
    (color, piece, sq)
}

/// SIMD-accelerated vector helpers for `HIDDEN_SIZE = 256` `i16` rows.
#[allow(clippy::needless_return)]
#[inline(always)]
fn vec_add_i16(dst: &mut [i16; HIDDEN_SIZE], src: &[i16]) {
    #[cfg(target_arch = "aarch64")]
    unsafe {
        use core::arch::aarch64::*;
        let dp = dst.as_mut_ptr();
        let sp = src.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let a = vld1q_s16(dp.add(i));
            let b = vld1q_s16(sp.add(i));
            vst1q_s16(dp.add(i), vaddq_s16(a, b));
            i += 8;
        }
        return;
    }
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    unsafe {
        use core::arch::wasm32::*;
        let dp = dst.as_mut_ptr();
        let sp = src.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let a = v128_load(dp.add(i) as *const v128);
            let b = v128_load(sp.add(i) as *const v128);
            v128_store(dp.add(i) as *mut v128, i16x8_add(a, b));
            i += 8;
        }
        return;
    }
    #[cfg(all(target_arch = "x86_64", target_feature = "avx2"))]
    unsafe {
        use core::arch::x86_64::*;
        let dp = dst.as_mut_ptr();
        let sp = src.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let a = _mm256_loadu_si256(dp.add(i) as *const __m256i);
            let b = _mm256_loadu_si256(sp.add(i) as *const __m256i);
            _mm256_storeu_si256(dp.add(i) as *mut __m256i, _mm256_add_epi16(a, b));
            i += 16;
        }
        return;
    }
    #[cfg(not(any(
        target_arch = "aarch64",
        all(target_arch = "x86_64", target_feature = "avx2"),
        all(target_arch = "wasm32", target_feature = "simd128")
    )))]
    for i in 0..HIDDEN_SIZE {
        dst[i] = dst[i].wrapping_add(src[i]);
    }
}

#[allow(clippy::needless_return)]
#[inline(always)]
fn vec_sub_i16(dst: &mut [i16; HIDDEN_SIZE], src: &[i16]) {
    #[cfg(target_arch = "aarch64")]
    unsafe {
        use core::arch::aarch64::*;
        let dp = dst.as_mut_ptr();
        let sp = src.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let a = vld1q_s16(dp.add(i));
            let b = vld1q_s16(sp.add(i));
            vst1q_s16(dp.add(i), vsubq_s16(a, b));
            i += 8;
        }
        return;
    }
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    unsafe {
        use core::arch::wasm32::*;
        let dp = dst.as_mut_ptr();
        let sp = src.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let a = v128_load(dp.add(i) as *const v128);
            let b = v128_load(sp.add(i) as *const v128);
            v128_store(dp.add(i) as *mut v128, i16x8_sub(a, b));
            i += 8;
        }
        return;
    }
    #[cfg(all(target_arch = "x86_64", target_feature = "avx2"))]
    unsafe {
        use core::arch::x86_64::*;
        let dp = dst.as_mut_ptr();
        let sp = src.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let a = _mm256_loadu_si256(dp.add(i) as *const __m256i);
            let b = _mm256_loadu_si256(sp.add(i) as *const __m256i);
            _mm256_storeu_si256(dp.add(i) as *mut __m256i, _mm256_sub_epi16(a, b));
            i += 16;
        }
        return;
    }
    #[cfg(not(any(
        target_arch = "aarch64",
        all(target_arch = "x86_64", target_feature = "avx2"),
        all(target_arch = "wasm32", target_feature = "simd128")
    )))]
    for i in 0..HIDDEN_SIZE {
        dst[i] = dst[i].wrapping_sub(src[i]);
    }
}

#[allow(clippy::needless_return)]
#[inline(always)]
fn vec_sub_add_i16(dst: &mut [i16; HIDDEN_SIZE], sub: &[i16], add: &[i16]) {
    #[cfg(target_arch = "aarch64")]
    unsafe {
        use core::arch::aarch64::*;
        let dp = dst.as_mut_ptr();
        let sp = sub.as_ptr();
        let ap = add.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let cur = vld1q_s16(dp.add(i));
            let s = vld1q_s16(sp.add(i));
            let a = vld1q_s16(ap.add(i));
            vst1q_s16(dp.add(i), vaddq_s16(vsubq_s16(cur, s), a));
            i += 8;
        }
        return;
    }
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    unsafe {
        use core::arch::wasm32::*;
        let dp = dst.as_mut_ptr();
        let sp = sub.as_ptr();
        let ap = add.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let cur = v128_load(dp.add(i) as *const v128);
            let s = v128_load(sp.add(i) as *const v128);
            let a = v128_load(ap.add(i) as *const v128);
            v128_store(dp.add(i) as *mut v128, i16x8_add(i16x8_sub(cur, s), a));
            i += 8;
        }
        return;
    }
    #[cfg(all(target_arch = "x86_64", target_feature = "avx2"))]
    unsafe {
        use core::arch::x86_64::*;
        let dp = dst.as_mut_ptr();
        let sp = sub.as_ptr();
        let ap = add.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let cur = _mm256_loadu_si256(dp.add(i) as *const __m256i);
            let s = _mm256_loadu_si256(sp.add(i) as *const __m256i);
            let a = _mm256_loadu_si256(ap.add(i) as *const __m256i);
            _mm256_storeu_si256(
                dp.add(i) as *mut __m256i,
                _mm256_add_epi16(_mm256_sub_epi16(cur, s), a),
            );
            i += 16;
        }
        return;
    }
    #[cfg(not(any(
        target_arch = "aarch64",
        all(target_arch = "x86_64", target_feature = "avx2"),
        all(target_arch = "wasm32", target_feature = "simd128")
    )))]
    for i in 0..HIDDEN_SIZE {
        dst[i] = dst[i].wrapping_sub(sub[i]).wrapping_add(add[i]);
    }
}

#[allow(clippy::needless_return)]
#[inline(always)]
fn screlu_dot_i16(acc: &[i16; HIDDEN_SIZE], weights: &[i16]) -> i32 {
    #[cfg(target_arch = "aarch64")]
    unsafe {
        use core::arch::aarch64::*;
        let zero = vdupq_n_s16(0);
        let qa = vdupq_n_s16(QA as i16);
        let mut sum0 = vdupq_n_s32(0);
        let mut sum1 = vdupq_n_s32(0);
        let ap = acc.as_ptr();
        let wp = weights.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let v = vminq_s16(vmaxq_s16(vld1q_s16(ap.add(i)), zero), qa);
            let w = vld1q_s16(wp.add(i));
            let v_lo = vget_low_s16(v);
            let v_hi = vget_high_s16(v);
            let sq_lo = vmull_s16(v_lo, v_lo);
            let sq_hi = vmull_s16(v_hi, v_hi);
            let w_lo = vmovl_s16(vget_low_s16(w));
            let w_hi = vmovl_s16(vget_high_s16(w));
            sum0 = vmlaq_s32(sum0, sq_lo, w_lo);
            sum1 = vmlaq_s32(sum1, sq_hi, w_hi);
            i += 8;
        }
        return vaddvq_s32(vaddq_s32(sum0, sum1));
    }
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    unsafe {
        use core::arch::wasm32::*;
        let zero = i16x8_splat(0);
        let qa = i16x8_splat(QA as i16);
        let mut sum0 = i32x4_splat(0);
        let mut sum1 = i32x4_splat(0);
        let ap = acc.as_ptr();
        let wp = weights.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let v = i16x8_min(i16x8_max(v128_load(ap.add(i) as *const v128), zero), qa);
            let w = v128_load(wp.add(i) as *const v128);
            let v_lo = i32x4_extend_low_i16x8(v);
            let v_hi = i32x4_extend_high_i16x8(v);
            let w_lo = i32x4_extend_low_i16x8(w);
            let w_hi = i32x4_extend_high_i16x8(w);
            sum0 = i32x4_add(sum0, i32x4_mul(i32x4_mul(v_lo, v_lo), w_lo));
            sum1 = i32x4_add(sum1, i32x4_mul(i32x4_mul(v_hi, v_hi), w_hi));
            i += 8;
        }
        let s = i32x4_add(sum0, sum1);
        return i32x4_extract_lane::<0>(s)
            + i32x4_extract_lane::<1>(s)
            + i32x4_extract_lane::<2>(s)
            + i32x4_extract_lane::<3>(s);
    }
    #[cfg(all(target_arch = "x86_64", target_feature = "avx2"))]
    unsafe {
        use core::arch::x86_64::*;
        let zero = _mm256_setzero_si256();
        let qa = _mm256_set1_epi16(QA as i16);
        let mut sum0 = _mm256_setzero_si256();
        let mut sum1 = _mm256_setzero_si256();
        let ap = acc.as_ptr();
        let wp = weights.as_ptr();
        let mut i = 0;
        while i < HIDDEN_SIZE {
            let v = _mm256_min_epi16(_mm256_max_epi16(_mm256_loadu_si256(ap.add(i) as *const __m256i), zero), qa);
            let w = _mm256_loadu_si256(wp.add(i) as *const __m256i);
            let v_lo = _mm256_cvtepi16_epi32(_mm256_castsi256_si128(v));
            let v_hi = _mm256_cvtepi16_epi32(_mm256_extracti128_si256::<1>(v));
            let w_lo = _mm256_cvtepi16_epi32(_mm256_castsi256_si128(w));
            let w_hi = _mm256_cvtepi16_epi32(_mm256_extracti128_si256::<1>(w));
            sum0 = _mm256_add_epi32(sum0, _mm256_mullo_epi32(_mm256_mullo_epi32(v_lo, v_lo), w_lo));
            sum1 = _mm256_add_epi32(sum1, _mm256_mullo_epi32(_mm256_mullo_epi32(v_hi, v_hi), w_hi));
            i += 16;
        }
        let s = _mm256_add_epi32(sum0, sum1);
        let lo = _mm256_castsi256_si128(s);
        let hi = _mm256_extracti128_si256::<1>(s);
        let s4 = _mm_add_epi32(lo, hi);
        let s2 = _mm_add_epi32(s4, _mm_srli_si128::<8>(s4));
        let s1 = _mm_add_epi32(s2, _mm_srli_si128::<4>(s2));
        return _mm_cvtsi128_si32(s1);
    }
    #[cfg(not(any(
        target_arch = "aarch64",
        all(target_arch = "x86_64", target_feature = "avx2"),
        all(target_arch = "wasm32", target_feature = "simd128")
    )))]
    {
        let mut sum: i32 = 0;
        for i in 0..HIDDEN_SIZE {
            let v = (acc[i] as i32).clamp(0, QA);
            sum += (v * v) * (weights[i] as i32);
        }
        sum
    }
}

/// Optional embedded weights when built with `--features nnue` (and `nnue.bin` present).
#[cfg(feature = "nnue")]
pub fn embedded_network() -> &'static Network {
    use std::sync::OnceLock;
    static NET: OnceLock<Network> = OnceLock::new();
    NET.get_or_init(|| {
        const RAW: &[u8] = include_bytes!("../../nnue.bin");
        Network::from_bytes(RAW).expect("valid embedded nnue.bin")
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use vyuha_core::Move;

    fn sample_network() -> Network {
        let mut net = Network::zeroed();
        let mut seed = 0x5659_5548_415F_4E4Eu64;
        let mut next = || {
            seed = seed.wrapping_add(0x9E37_79B9_7F4A_7C15);
            let mut z = seed;
            z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
            z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
            ((z ^ (z >> 31)) % 120) as i16 - 60
        };
        for v in net.l0w.iter_mut() {
            *v = next();
        }
        for v in &mut net.l0b {
            *v = next();
        }
        for v in &mut net.l1w {
            *v = next();
        }
        net.l1b = 250;
        net
    }

    #[test]
    fn binary_round_trip_exact_size() {
        let net = sample_network();
        let bytes = net.to_bytes();
        assert_eq!(bytes.len(), NET_BYTES);
        let decoded = Network::from_bytes(&bytes).expect("valid decode");
        assert_eq!(decoded.l0b, net.l0b);
        assert_eq!(decoded.l1w, net.l1w);
        assert_eq!(decoded.l1b, net.l1b);
        assert_eq!(decoded.l0w[0], net.l0w[0]);
        assert_eq!(decoded.l0w[L0W_LEN - 1], net.l0w[L0W_LEN - 1]);
    }

    #[test]
    fn incremental_updates_match_full_refresh() {
        let net = sample_network();
        let mut board = Board::startpos();
        let mut acc = Accumulator::new();
        acc.refresh(&net, &board);

        let mv = Move::from_uci(&board, "e2e4").unwrap();
        acc.move_piece(&net, Color::White, Piece::Pawn, mv.from(), mv.to());
        board.make_move(mv);

        let mut fresh = Accumulator::new();
        fresh.refresh(&net, &board);
        assert_eq!(acc, fresh);
    }

    #[test]
    fn quantized_screlu_matches_f32_reference_without_overflow() {
        let net = sample_network();
        let board = Board::from_fen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1").unwrap();
        let mut acc = Accumulator::new();
        acc.refresh(&net, &board);

        let q_score = net.evaluate_accumulator(&acc, board.side());

        // Exact f32 reference matching bullet's quantisation scales.
        let mut f_sum = 0.0f64;
        for i in 0..HIDDEN_SIZE {
            let ws = (acc.white[i] as f64 / QA as f64).clamp(0.0, 1.0);
            let bs = (acc.black[i] as f64 / QA as f64).clamp(0.0, 1.0);
            f_sum += ws * ws * (net.l1w[i] as f64 / QB as f64);
            f_sum += bs * bs * (net.l1w[HIDDEN_SIZE + i] as f64 / QB as f64);
        }
        let f_score = ((f_sum + net.l1b as f64 / (QA * QB) as f64) * SCALE as f64).round() as i32;
        assert!(
            (q_score - f_score).abs() <= 1,
            "quantized ({q_score}) diverged from f32 ref ({f_score})"
        );
    }

    #[test]
    fn startpos_nnue_is_symmetric_under_mirror() {
        let net = sample_network();
        let b1 = Board::startpos();
        let b2 = Board::from_fen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1").unwrap();
        assert_eq!(net.evaluate_board(&b1), net.evaluate_board(&b2));
    }

    #[test]
    fn incremental_apply_move_matches_refresh_across_special_moves() {
        let net = sample_network();
        let cases = [
            // Castling (white & black, both wings)
            ("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1g1"),
            ("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1c1"),
            ("r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1", "e8g8"),
            ("r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1", "e8c8"),
            // En passant (white & black)
            ("rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2", "e5d6"),
            ("rnbqkbnr/pppp1ppp/8/8/3pP3/8/PPP2PPP/RNBQKBNR b KQkq e3 0 2", "d4e3"),
            // Promotions & capture-promotions
            ("3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1", "e7e8q"),
            ("3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1", "e7d8n"),
            ("4k3/7K/8/8/8/8/4p3/3R4 b - - 0 1", "e2d1r"),
            ("4k3/7K/8/8/8/8/4p3/3R4 b - - 0 1", "e2e1b"),
        ];
        for (fen, uci) in cases {
            let mut board = Board::from_fen(fen).unwrap();
            let mv = Move::from_uci(&board, uci).unwrap();
            let mut acc = Accumulator::new();
            acc.refresh(&net, &board);
            acc.apply_move(&net, &board, mv);
            board.make_move(mv);

            let mut fresh = Accumulator::new();
            fresh.refresh(&net, &board);
            assert_eq!(acc, fresh, "mismatch on {fen} {uci}");
        }
    }

    #[test]
    fn incremental_apply_move_matches_refresh_over_random_games() {
        use vyuha_core::MoveList;
        let net = sample_network();
        let mut seed = 0xCAFE_BABE_1234_5678u64;
        let mut next = || {
            seed = seed.wrapping_add(0x9E37_79B9_7F4A_7C15);
            let mut z = seed;
            z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
            z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
            z ^ (z >> 31)
        };
        let mut list = MoveList::new();
        for _game in 0..8 {
            let mut board = Board::startpos();
            let mut acc = Accumulator::new();
            acc.refresh(&net, &board);
            for _ply in 0..100 {
                board.generate_legal_moves(&mut list);
                if list.is_empty() {
                    break;
                }
                let mv = list.get((next() as usize) % list.len());
                acc.apply_move(&net, &board, mv);
                board.make_move(mv);
                let mut fresh = Accumulator::new();
                fresh.refresh(&net, &board);
                assert_eq!(acc, fresh);
            }
        }
    }
}
