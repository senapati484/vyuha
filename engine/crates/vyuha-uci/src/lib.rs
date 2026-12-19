//! Vyuha UCI: protocol handler, bench harness, and self-play datagen entrypoint.

pub mod datagen;
pub mod uci;

pub use datagen::{pack_bullet_record, run_datagen, DatagenConfig};
pub use uci::{apply_option, format_info, parse_go, parse_position, run_uci_loop, UciOptions, ENGINE_NAME, ENGINE_VERSION};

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

    #[test]
    fn parses_position_startpos_and_moves() {
        let b = parse_position("position startpos moves e2e4 e7e5 g1f3").unwrap();
        assert_eq!(
            b.to_fen(),
            "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2"
        );
    }

    #[test]
    fn parses_position_fen_and_moves() {
        let b = parse_position("position fen 4k3/8/8/8/8/8/4P3/4K3 w - - 0 1 moves e2e4 e8d7").unwrap();
        assert_eq!(b.to_fen(), "8/3k4/8/8/4P3/8/8/4K3 w - - 1 2");
    }

    #[test]
    fn parses_go_limits_and_options() {
        let l = parse_go("go wtime 60000 btime 55000 winc 1000 binc 1000 movestogo 20", 15);
        assert_eq!(l.wtime_ms, Some(60_000));
        assert_eq!(l.btime_ms, Some(55_000));
        assert_eq!(l.winc_ms, Some(1_000));
        assert_eq!(l.binc_ms, Some(1_000));
        assert_eq!(l.movestogo, Some(20));
        assert_eq!(l.move_overhead_ms, 15);

        let mut opts = UciOptions::default();
        let mut s = vyuha_search::Searcher::new(16);
        apply_option(&mut opts, &mut s, "setoption name Hash value 32");
        apply_option(&mut opts, &mut s, "setoption name Move Overhead value 20");
        apply_option(&mut opts, &mut s, "setoption name UCI_LimitStrength value true");
        apply_option(&mut opts, &mut s, "setoption name UCI_Elo value 1800");
        assert_eq!(opts.hash_mb, 32);
        assert_eq!(opts.move_overhead_ms, 20);
        assert!(opts.limit_strength);
        assert_eq!(opts.uci_elo, 1800);
    }

    #[test]
    fn packs_32_byte_bullet_record_correctly() {
        let b = vyuha_core::Board::startpos();
        let rec = pack_bullet_record(&b, 42, 2);
        assert_eq!(rec.len(), 32);
        // Ranks 1, 2, 7, 8 occupied (32 bits set).
        let occ = u64::from_le_bytes(rec[0..8].try_into().unwrap());
        assert_eq!(occ.count_ones(), 32);
        let score = i16::from_le_bytes(rec[24..26].try_into().unwrap());
        assert_eq!(score, 42);
        assert_eq!(rec[26], 2);
        assert_eq!(rec[27], 4); // e1 = 4
        assert_eq!(rec[28], 4); // e8 flipped (60 ^ 56) = 4
    }
}
