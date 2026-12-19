use vyuha_core::{perft, Board};

const STARTPOS: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const KIWIPETE: &str = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1";
const POS3: &str = "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1";
const POS4: &str = "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1";
const POS5: &str = "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8";
const POS6: &str = "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10";
const POS7_PROMO: &str = "n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1";

fn assert_perft_suite(name: &str, fen: &str, expected: &[(u32, u64)]) {
    let mut board = Board::from_fen(fen).expect("valid FEN");
    let start_hash = board.hash();
    let start_fen = board.to_fen();

    for &(depth, want) in expected {
        let got = perft(&mut board, depth);
        assert_eq!(
            got, want,
            "{name} depth {depth}: got {got}, expected {want} (fen: {fen})"
        );
        assert_eq!(
            board.hash(),
            start_hash,
            "{name} depth {depth}: hash corrupted after perft"
        );
        assert_eq!(
            board.to_fen(),
            start_fen,
            "{name} depth {depth}: FEN corrupted after perft"
        );
    }
}

#[test]
fn perft_startpos_shallow() {
    assert_perft_suite("startpos", STARTPOS, &[(0, 1), (1, 20), (2, 400), (3, 8_902), (4, 197_281)]);
}

#[test]
fn perft_startpos_depth_5_and_6() {
    if cfg!(debug_assertions) {
        assert_perft_suite("startpos", STARTPOS, &[(5, 4_865_609)]);
        return;
    }
    let mut board = Board::from_fen(STARTPOS).unwrap();
    let t0 = std::time::Instant::now();
    assert_eq!(perft(&mut board, 5), 4_865_609);
    let nodes6 = perft(&mut board, 6);
    let elapsed = t0.elapsed();
    assert_eq!(nodes6, 119_060_324);
    eprintln!("startpos perft(5)+perft(6) completed in {:.3}s", elapsed.as_secs_f64());
    assert!(
        elapsed.as_secs_f64() < 10.0,
        "perft(6) exceeded 10s budget: {:.3}s",
        elapsed.as_secs_f64()
    );
}

#[test]
fn perft_kiwipete() {
    if cfg!(debug_assertions) {
        assert_perft_suite("kiwipete", KIWIPETE, &[(1, 48), (2, 2_039), (3, 97_862)]);
    } else {
        assert_perft_suite(
            "kiwipete",
            KIWIPETE,
            &[(1, 48), (2, 2_039), (3, 97_862), (4, 4_085_603)],
        );
    }
}

#[test]
fn perft_position_3() {
    if cfg!(debug_assertions) {
        assert_perft_suite("pos3", POS3, &[(1, 14), (2, 191), (3, 2_812), (4, 43_238)]);
    } else {
        assert_perft_suite(
            "pos3",
            POS3,
            &[(1, 14), (2, 191), (3, 2_812), (4, 43_238), (5, 674_624)],
        );
    }
}

#[test]
fn perft_position_4() {
    if cfg!(debug_assertions) {
        assert_perft_suite("pos4", POS4, &[(1, 6), (2, 264), (3, 9_467)]);
    } else {
        assert_perft_suite(
            "pos4",
            POS4,
            &[(1, 6), (2, 264), (3, 9_467), (4, 422_333), (5, 15_833_292)],
        );
    }
}

#[test]
fn perft_position_5() {
    if cfg!(debug_assertions) {
        assert_perft_suite("pos5", POS5, &[(1, 44), (2, 1_486), (3, 62_379)]);
    } else {
        assert_perft_suite(
            "pos5",
            POS5,
            &[(1, 44), (2, 1_486), (3, 62_379), (4, 2_103_487)],
        );
    }
}

#[test]
fn perft_position_6() {
    if cfg!(debug_assertions) {
        assert_perft_suite("pos6", POS6, &[(1, 46), (2, 2_079), (3, 89_890)]);
    } else {
        assert_perft_suite(
            "pos6",
            POS6,
            &[(1, 46), (2, 2_079), (3, 89_890), (4, 3_894_594)],
        );
    }
}

#[test]
fn perft_position_7_promotions() {
    if cfg!(debug_assertions) {
        assert_perft_suite("pos7_promo", POS7_PROMO, &[(1, 24), (2, 496), (3, 9_483)]);
    } else {
        assert_perft_suite(
            "pos7_promo",
            POS7_PROMO,
            &[(1, 24), (2, 496), (3, 9_483), (4, 182_838), (5, 3_605_103)],
        );
    }
}
