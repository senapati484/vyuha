//! Vyuha WASM: browser-safe, single-threaded engine interface.
//! `wasm-bindgen` bindings and chunked search slicing are wired in Phase 5.

/// Crate identity used during Phase 0 scaffolding.
pub const CRATE_NAME: &str = "vyuha-wasm";

pub fn engine_ready() -> bool {
    vyuha_search::core_name() == "vyuha-core"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wasm_crate_links_search_and_core() {
        assert_eq!(CRATE_NAME, "vyuha-wasm");
        assert!(engine_ready());
    }
}
