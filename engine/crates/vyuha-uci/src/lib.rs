//! Vyuha UCI: protocol handler, bench harness, and datagen entrypoint.

pub const ENGINE_NAME: &str = "Vyuha";
pub const ENGINE_VERSION: &str = env!("CARGO_PKG_VERSION");

pub fn id_line() -> String {
    format!("{ENGINE_NAME} {ENGINE_VERSION}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn id_line_contains_engine_name() {
        assert!(id_line().starts_with("Vyuha "));
        assert_eq!(vyuha_search::CRATE_NAME, "vyuha-search");
    }
}
