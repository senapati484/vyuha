//! Evaluation modules.
//!
//! Per ADR-004, `hce` (tapered hand-written evaluation with `EvalBreakdown`) is
//! retained permanently alongside Phase 7's NNUE to power Phase 8's reasoning trace.

pub mod hce;
pub mod nnue;

pub use hce::{evaluate_breakdown, EvalBreakdown, Score};
pub use nnue::{feature_index, Accumulator, Network, HIDDEN_SIZE, INPUT_SIZE, NET_BYTES, QA, QB, SCALE};

/// Active search evaluator: HCE by default, or embedded NNUE when built with `--features nnue`.
#[inline]
pub fn evaluate(board: &vyuha_core::Board) -> i32 {
    #[cfg(feature = "nnue")]
    {
        nnue::embedded_network().evaluate_board(board)
    }
    #[cfg(not(feature = "nnue"))]
    {
        hce::evaluate(board)
    }
}
