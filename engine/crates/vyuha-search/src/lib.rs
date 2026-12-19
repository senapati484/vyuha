//! Vyuha search: evaluation, search, strength limiting, mistake model, and reasoning trace.

/// Crate identity used during Phase 0 scaffolding.
pub const CRATE_NAME: &str = "vyuha-search";

pub fn core_name() -> &'static str {
    vyuha_core::CRATE_NAME
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_with_core() {
        assert_eq!(CRATE_NAME, "vyuha-search");
        assert_eq!(core_name(), "vyuha-core");
    }
}
