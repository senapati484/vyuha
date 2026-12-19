//! Vyuha core: bitboards, board state, move generation, Zobrist hashing, and perft.

/// Crate identity used during Phase 0 scaffolding.
pub const CRATE_NAME: &str = "vyuha-core";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crate_identity_is_set() {
        assert_eq!(CRATE_NAME, "vyuha-core");
    }
}
