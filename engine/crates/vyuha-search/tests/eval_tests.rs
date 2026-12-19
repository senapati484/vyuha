use std::hint::black_box;
use std::time::Instant;
use vyuha_core::{Board, MoveList};
use vyuha_search::{evaluate, evaluate_breakdown, BENCH_FENS};

/// Produces the exact color-and-rank-flipped mirror FEN of `fen`.
fn mirror_fen(fen: &str) -> String {
    let parts: Vec<&str> = fen.split_whitespace().collect();
    let ranks: Vec<&str> = parts[0].split('/').collect();
    let flipped_ranks: Vec<String> = ranks
        .iter()
        .rev()
        .map(|rank| {
            rank.chars()
                .map(|c| {
                    if c.is_ascii_uppercase() {
                        c.to_ascii_lowercase()
                    } else if c.is_ascii_lowercase() {
                        c.to_ascii_uppercase()
                    } else {
                        c
                    }
                })
                .collect()
        })
        .collect();

    let side = if parts[1] == "w" { "b" } else { "w" };
    let castling = if parts[2] == "-" {
        "-".to_string()
    } else {
        let mut s = String::new();
        if parts[2].contains('k') { s.push('K'); }
        if parts[2].contains('q') { s.push('Q'); }
        if parts[2].contains('K') { s.push('k'); }
        if parts[2].contains('Q') { s.push('q'); }
        s
    };
    let ep = if parts[3] == "-" {
        "-".to_string()
    } else {
        let b = parts[3].as_bytes();
        let file = b[0] as char;
        let rank = (b'0' + (b'9' - b[1])) as char;
        format!("{file}{rank}")
    };
    let hm = parts.get(4).copied().unwrap_or("0");
    let fm = parts.get(5).copied().unwrap_or("1");
    format!("{} {side} {castling} {ep} {hm} {fm}", flipped_ranks.join("/"))
}

/// Builds 120+ diverse legal positions deterministically by combining `BENCH_FENS`
/// with positions reached via pseudo-random deterministic legal playouts.
fn collect_positions() -> Vec<Board> {
    let mut positions: Vec<Board> = BENCH_FENS
        .iter()
        .map(|f| Board::from_fen(f).expect("valid bench fen"))
        .collect();

    let mut seed = 0x5659_5548_415F_4556u64;
    let mut next_u64 = || {
        seed = seed.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = seed;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    };

    let mut list = MoveList::new();
    for base_fen in BENCH_FENS {
        let mut b = Board::from_fen(base_fen).unwrap();
        for _ in 0..5 {
            b.generate_legal_moves(&mut list);
            if list.is_empty() {
                break;
            }
            let idx = (next_u64() as usize) % list.len();
            b.make_move(list.get(idx));
            positions.push(b.clone());
        }
    }
    assert!(positions.len() >= 100);
    positions
}

#[test]
fn evaluation_is_color_and_rank_symmetric_on_100_plus_positions() {
    let positions = collect_positions();
    for (i, pos) in positions.iter().enumerate() {
        let fen = pos.to_fen();
        let mir_fen = mirror_fen(&fen);
        let mir = Board::from_fen(&mir_fen).expect("valid mirrored fen");

        let s1 = evaluate(pos);
        let s2 = evaluate(&mir);
        assert_eq!(
            s1, s2,
            "pos #{i} eval asymmetry:\n  orig: {fen} -> {s1}\n  mir:  {mir_fen} -> {s2}"
        );

        let b1 = evaluate_breakdown(pos);
        let b2 = evaluate_breakdown(&mir);
        assert_eq!(b1.phase, b2.phase, "phase mismatch pos #{i}");
        assert_eq!(b1.material, -b2.material, "material asymmetry pos #{i}");
        assert_eq!(b1.pst, -b2.pst, "pst asymmetry pos #{i}");
        assert_eq!(b1.passed_pawns, -b2.passed_pawns, "passed_pawns asymmetry pos #{i}");
        assert_eq!(b1.pawn_structure, -b2.pawn_structure, "pawn_structure asymmetry pos #{i}");
        assert_eq!(b1.bishop_pair, -b2.bishop_pair, "bishop_pair asymmetry pos #{i}");
        assert_eq!(b1.rook_files, -b2.rook_files, "rook_files asymmetry pos #{i}");
        assert_eq!(b1.mobility, -b2.mobility, "mobility asymmetry pos #{i}");
        assert_eq!(b1.king_safety, -b2.king_safety, "king_safety asymmetry pos #{i}");
        assert_eq!(b1.tempo_white, -b2.tempo_white, "tempo asymmetry pos #{i}");
        assert_eq!(b1.total_white, -b2.total_white, "total_white asymmetry pos #{i}");
    }
}

#[test]
fn evaluation_positional_sanity_checks() {
    // Passed pawn should beat blocked/isolated pawn cleanly.
    let passed = Board::from_fen("4k3/8/4P3/8/8/8/8/4K3 w - - 0 1").unwrap();
    let bd = evaluate_breakdown(&passed);
    assert!(bd.passed_pawns > 50, "expected strong passed pawn bonus, got {}", bd.passed_pawns);

    // Bishop pair bonus must be positive for White.
    let bpair = Board::from_fen("4k3/8/8/8/8/2B2B2/8/4K3 w - - 0 1").unwrap();
    assert!(evaluate_breakdown(&bpair).bishop_pair > 0);

    // Rook on open file beats rook behind own pawn.
    let open_r = Board::from_fen("4k3/8/8/8/8/8/8/3RK3 w - - 0 1").unwrap();
    let closed_r = Board::from_fen("4k3/8/8/8/8/8/3P4/3RK3 w - - 0 1").unwrap();
    assert!(evaluate_breakdown(&open_r).rook_files > evaluate_breakdown(&closed_r).rook_files);

    // Tripled pawns penalized more harshly than single pawn.
    let tripled = Board::from_fen("4k3/8/8/8/3P4/3P4/3P4/4K3 w - - 0 1").unwrap();
    assert!(evaluate_breakdown(&tripled).pawn_structure < -50);
}

#[test]
fn evaluation_average_latency_under_one_microsecond() {
    let positions = collect_positions();
    // Warm up attack & pawn mask tables.
    let _ = evaluate(&positions[0]);

    let iters = if cfg!(debug_assertions) { 100 } else { 5_000 };
    let total_calls = positions.len() * iters;
    let start = Instant::now();
    let mut acc = 0i64;
    for _ in 0..iters {
        for pos in &positions {
            acc += black_box(evaluate(black_box(pos))) as i64;
        }
    }
    let elapsed = start.elapsed();
    let ns_per_call = elapsed.as_nanos() as f64 / total_calls as f64;
    eprintln!(
        "HCE evaluate: {total_calls} calls in {:.3}ms ({:.1} ns/call, acc={acc})",
        elapsed.as_secs_f64() * 1000.0,
        ns_per_call
    );

    if !cfg!(debug_assertions) {
        assert!(
            ns_per_call < 1_000.0,
            "HCE eval exceeded 1 µs/call budget: {ns_per_call:.1} ns/call"
        );
    }
}
