//! Vyuha core: bitboards, board state, move generation, Zobrist hashing, and perft.

pub mod attacks;
pub mod bitboard;
pub mod board;
pub mod movegen;
pub mod perft;
pub mod types;
pub mod zobrist;

pub use bitboard::Bitboard;
pub use board::{Board, StateInfo, STARTPOS_FEN};
pub use perft::{perft, perft_divide};
pub use types::{CastlingRights, Color, Move, MoveFlag, MoveList, Piece, Square};

/// Crate identity retained from workspace scaffold.
pub const CRATE_NAME: &str = "vyuha-core";
