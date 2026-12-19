//! Vyuha search: evaluation, search, strength limiting, mistake model, and reasoning trace.

pub mod bench;
pub mod score;
pub mod search;
pub mod see;
pub mod time;

pub use bench::{run_bench, BenchResult, BENCH_FENS};
pub use score::{eval_material, is_mate_score, mate_in, mated_in, piece_value, score_to_mate_moves, MATE_SCORE};
pub use search::{SearchLimits, SearchResult, Searcher};
pub use see::{is_hanging_piece, see, see_ge};

/// Crate identity retained from workspace scaffold.
pub const CRATE_NAME: &str = "vyuha-search";

pub fn core_name() -> &'static str {
    vyuha_core::CRATE_NAME
}
