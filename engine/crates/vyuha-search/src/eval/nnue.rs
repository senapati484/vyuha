//! Dual-perspective NNUE `(768 -> 256) x 2 -> 1` with SCReLU activation.
//!
//! Byte layout matches `jw1912/bullet` `examples/simple.rs` `SavedFormat`:
//! - `l0w`: `[i16; 768 * 256]` quantised by `QA = 255` (feature-major: `feature * HIDDEN + h`)
//! - `l0b`: `[i16; 256]`       quantised by `QA = 255`
//! - `l1w`: `[i16; 2 * 256]`   quantised by `QB = 64` (`[stm_weights, ntm_weights]`)
//! - `l1b`: `i16`              quantised by `QA * QB`
//! Total size: `(768 * 256 + 256 + 512 + 1) * 2 = 394,754` bytes (~385 KiB).
//!
//! Because `Chess768` features do not depend on king squares, every move (including
//! king moves and castling) updates the accumulator in O(1) without full refreshes.

use vyuha_core::{Board, Color, Piece, Square};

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

    /// Loads a `bullet`-quantised raw binary network (`NET_BYTES = 394,754`).
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() != NET_BYTES {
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
    #[inline]
    pub fn evaluate_accumulator(&self, acc: &Accumulator, side: Color) -> i32 {
        let (stm, ntm) = match side {
            Color::White => (&acc.white, &acc.black),
            Color::Black => (&acc.black, &acc.white),
        };

        let mut sum: i32 = 0;
        for i in 0..HIDDEN_SIZE {
            let v_stm = (stm[i] as i32).clamp(0, QA);
            sum += (v_stm * v_stm) * (self.l1w[i] as i32);

            let v_ntm = (ntm[i] as i32).clamp(0, QA);
            sum += (v_ntm * v_ntm) * (self.l1w[HIDDEN_SIZE + i] as i32);
        }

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

/// Dual-perspective incremental hidden-layer accumulator.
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
        let w_row = &net.l0w[wf..wf + HIDDEN_SIZE];
        let b_row = &net.l0w[bf..bf + HIDDEN_SIZE];
        for i in 0..HIDDEN_SIZE {
            self.white[i] = self.white[i].wrapping_add(w_row[i]);
            self.black[i] = self.black[i].wrapping_add(b_row[i]);
        }
    }

    #[inline(always)]
    pub fn remove_piece(&mut self, net: &Network, color: Color, piece: Piece, sq: Square) {
        let wf = feature_index(Color::White, color, piece, sq) * HIDDEN_SIZE;
        let bf = feature_index(Color::Black, color, piece, sq) * HIDDEN_SIZE;
        let w_row = &net.l0w[wf..wf + HIDDEN_SIZE];
        let b_row = &net.l0w[bf..bf + HIDDEN_SIZE];
        for i in 0..HIDDEN_SIZE {
            self.white[i] = self.white[i].wrapping_sub(w_row[i]);
            self.black[i] = self.black[i].wrapping_sub(b_row[i]);
        }
    }

    #[inline(always)]
    pub fn move_piece(&mut self, net: &Network, color: Color, piece: Piece, from: Square, to: Square) {
        let wf_from = feature_index(Color::White, color, piece, from) * HIDDEN_SIZE;
        let wf_to = feature_index(Color::White, color, piece, to) * HIDDEN_SIZE;
        let bf_from = feature_index(Color::Black, color, piece, from) * HIDDEN_SIZE;
        let bf_to = feature_index(Color::Black, color, piece, to) * HIDDEN_SIZE;
        for i in 0..HIDDEN_SIZE {
            self.white[i] = self.white[i]
                .wrapping_sub(net.l0w[wf_from + i])
                .wrapping_add(net.l0w[wf_to + i]);
            self.black[i] = self.black[i]
                .wrapping_sub(net.l0w[bf_from + i])
                .wrapping_add(net.l0w[bf_to + i]);
        }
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
}
