//! Fixed-depth deterministic benchmark suite across diverse chess positions.

use std::time::Instant;
use vyuha_core::Board;

use crate::search::{SearchLimits, Searcher};

/// Diverse set of openings, middlegames, tactical sharp positions, and endgames.
pub const BENCH_FENS: &[&str] = &[
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
    "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
    "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",
    "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
    "r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQ1RK1 w - - 4 8",
    "r2q1rk1/1b1nbppp/pp2pn2/2pp4/2PP4/1PN1PN2/PB3PPP/R2Q1RK1 w - - 0 10",
    "r2qk2r/ppp2ppp/2n1bn2/3pp3/1b1PP3/2N2N2/PPP1BPPP/R1BQK2R w KQkq - 2 6",
    "2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1",
    "r1b2rk1/pp1p1pp1/1b1p2B1/n1qQ2p1/8/5N2/P3RPPP/4R1K1 w - - 0 1",
    "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
    "8/5pk1/6p1/3P4/1p3P2/pP6/P5K1/8 w - - 0 1",
    "2r3k1/1p1q1ppp/p2p4/3Pp3/1P2P3/P4P2/2Q3PP/2R3K1 w - - 0 1",
    "r1b1kb1r/pp3ppp/2n1pn2/q1pp4/2PP4/2N2NP1/PP2PPBP/R1BQK2R w KQkq - 1 7",
    "r2qkb1r/pp1n1ppp/2p1pn2/3p1b2/2PP4/2N1PN2/PP3PPP/R1BQKB1R w KQkq - 1 6",
    "3r2k1/p4ppp/1p6/2b1N3/8/1P2P3/P4PPP/3R2K1 w - - 0 1",
    "r4rk1/pp1b1ppp/1qnbpn2/3p4/2PP4/1PN1PN2/PB2BPPP/R2Q1RK1 w - - 0 10",
    "4r1k1/1p1r1ppp/p1p5/3nP3/3P4/1P3N2/P4PPP/2RR2K1 w - - 0 1",
];

#[derive(Copy, Clone, Debug)]
pub struct BenchResult {
    pub depth: u8,
    pub total_nodes: u64,
    pub elapsed_ms: u64,
    pub nps: u64,
}

/// Runs a deterministic fixed-depth search over `BENCH_FENS`.
pub fn run_bench(depth: u8) -> BenchResult {
    // Warm up attack tables outside the benchmark clock.
    let _ = vyuha_core::attacks::tables();
    let mut searcher = Searcher::new(16);
    let mut total_nodes = 0u64;
    let start = Instant::now();

    for fen in BENCH_FENS {
        let mut board = Board::from_fen(fen).expect("valid bench FEN");
        searcher.clear();
        let limits = SearchLimits::fixed_depth(depth);
        let res = searcher.search(&mut board, &limits);
        total_nodes += res.nodes;
    }

    let elapsed_ms = start.elapsed().as_millis().max(1) as u64;
    let nps = (total_nodes as u128 * 1000 / elapsed_ms as u128) as u64;
    BenchResult {
        depth,
        total_nodes,
        elapsed_ms,
        nps,
    }
}
