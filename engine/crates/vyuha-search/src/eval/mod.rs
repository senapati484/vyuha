//! Evaluation modules.
//!
//! Per ADR-004, `hce` (tapered hand-written evaluation with `EvalBreakdown`) is
//! retained permanently alongside Phase 7's NNUE to power Phase 8's reasoning trace.

pub mod hce;

pub use hce::{evaluate, evaluate_breakdown, EvalBreakdown, Score};
