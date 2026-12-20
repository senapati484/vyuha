//! Vyuha search: evaluation, search, strength limiting, mistake model, and reasoning trace.

pub mod bench;
pub mod eval;
pub mod mistake;
pub mod ordering;
pub mod score;
pub mod search;
pub mod see;
pub mod strength;
pub mod time;
pub mod trace;
pub mod tt;

pub use bench::{run_bench, BenchResult, BENCH_FENS};
pub use eval::{evaluate, evaluate_breakdown, EvalBreakdown, Score};
pub use mistake::{apply_mistake_model, blind_spot_probability, BlindSpots};
pub use score::{eval_material, is_mate_score, mate_in, mated_in, piece_value, score_to_mate_moves, MATE_SCORE};
pub use search::{SearchInfo, SearchLimits, SearchResult, Searcher};
pub use see::{is_hanging_piece, see, see_ge};
pub use strength::{
    sample_candidate, score_root_candidates, search_with_strength,
    search_with_strength_candidates, top_candidates, RootCandidate, StrengthKnobs,
};
pub use trace::{detect_threats, generate_trace, EvalDelta, ReasoningTrace, ThreatItem};
pub use tt::{Bound, TTEntry, TTProbe, TranspositionTable};

/// Crate identity retained from workspace scaffold.
pub const CRATE_NAME: &str = "vyuha-search";

pub fn core_name() -> &'static str {
    vyuha_core::CRATE_NAME
}
