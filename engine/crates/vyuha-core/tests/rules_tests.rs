use vyuha_core::{Board, Move, MoveList};

fn uci_moves(board: &Board) -> Vec<String> {
    let mut list = MoveList::new();
    board.generate_legal_moves(&mut list);
    let mut out: Vec<String> = list.as_slice().iter().map(|m| m.to_uci()).collect();
    out.sort();
    out
}

#[test]
fn fen_round_trip() {
    let fens = [
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
        "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
        "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3",
        "r3k2r/8/8/8/8/8/8/R3K2R b Kq - 12 45",
    ];
    for fen in fens {
        let board = Board::from_fen(fen).expect("valid fen");
        assert_eq!(board.to_fen(), fen);
    }
}

#[test]
fn ep_horizontal_discovered_check_is_illegal() {
    // White king on a5, white pawn on d5, black pawn on e5 (just double-pushed), black rook on h5.
    // Capturing dxe6 en passant removes BOTH pawns on rank 5, exposing king to rook on h5!
    let board = Board::from_fen("8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 2").unwrap();
    let moves = uci_moves(&board);
    assert!(
        !moves.contains(&"e5d6".to_string()),
        "en passant must be illegal when it exposes horizontal rook check: {moves:?}"
    );

    // Black mirror on rank 4.
    let board_b = Board::from_fen("4K3/8/8/8/R2pP2k/8/8/8 b - e3 0 2").unwrap();
    let moves_b = uci_moves(&board_b);
    assert!(
        !moves_b.contains(&"d4e3".to_string()),
        "black en passant must be illegal when it exposes horizontal rook check: {moves_b:?}"
    );
}

#[test]
fn castling_rights_revoked_when_rook_captured() {
    let mut board =
        Board::from_fen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1").unwrap();
    let capture_h8 = Move::from_uci(&board, "h1h8").expect("h1xh8 legal");
    board.make_move(capture_h8);
    assert_eq!(board.to_fen(), "r3k2R/8/8/8/8/8/8/R3K3 b Qq - 0 1");
    board.unmake_move(capture_h8);
    assert_eq!(board.to_fen(), "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
}

#[test]
fn castling_blocked_through_attacked_square() {
    // Black rook on f8 attacks f1; White cannot castle kingside through f1.
    let board = Board::from_fen("k4r2/8/8/8/8/8/8/4K2R w K - 0 1").unwrap();
    let moves = uci_moves(&board);
    assert!(!moves.contains(&"e1g1".to_string()));
}

#[test]
fn double_check_allows_only_king_moves() {
    // Black king on e8 in double check from White rook on e1 and White bishop on b5.
    let board = Board::from_fen("4k2r/8/8/1B6/8/8/8/4R1K1 b k - 0 1").unwrap();
    let mut list = MoveList::new();
    board.generate_legal_moves(&mut list);
    assert!(!list.is_empty());
    for m in list.as_slice() {
        assert_eq!(
            m.from().index(),
            60, // e8
            "only king moves allowed in double check, found {}",
            m.to_uci()
        );
    }
}

#[test]
fn repetition_and_threefold_detection() {
    let mut board = Board::startpos();
    let seq = ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"];
    for (i, u) in seq.iter().enumerate() {
        let m = Move::from_uci(&board, u).unwrap();
        board.make_move(m);
        if i == 3 {
            assert!(board.is_repetition(1), "position occurred twice");
            assert!(!board.is_repetition(2), "position has not occurred three times yet");
        }
    }
    assert!(board.is_repetition(2), "position occurred three times");
    assert!(board.is_draw());
}

#[test]
fn fifty_move_rule_and_insufficient_material() {
    let draw50 = Board::from_fen("4k3/8/8/8/8/8/R7/4K3 w - - 100 60").unwrap();
    assert!(draw50.is_fifty_move_draw());
    assert!(draw50.is_draw());

    let not50 = Board::from_fen("4k3/8/8/8/8/8/R7/4K3 w - - 99 60").unwrap();
    assert!(!not50.is_fifty_move_draw());

    // Insufficient material cases.
    assert!(Board::from_fen("4k3/8/8/8/8/8/8/4K3 w - - 0 1").unwrap().is_insufficient_material());
    assert!(Board::from_fen("4k3/8/8/8/8/8/2N5/4K3 w - - 0 1").unwrap().is_insufficient_material());
    assert!(Board::from_fen("4k3/8/8/8/8/8/2B5/4K3 w - - 0 1").unwrap().is_insufficient_material());
    // Same-color bishops: insufficient (c1 dark, f8 dark -> wait: c1 is (2+0)%2=0 dark, g5 (6+4)%2=0 dark).
    assert!(Board::from_fen("4k3/8/8/6b1/8/8/8/2B1K3 w - - 0 1").unwrap().is_insufficient_material());
    // Opposite-color bishops: sufficient (c1 dark, h5 light (7+4)%2=1).
    assert!(!Board::from_fen("4k3/8/8/7b/8/8/8/2B1K3 w - - 0 1").unwrap().is_insufficient_material());
    // Single pawn is sufficient.
    assert!(!Board::from_fen("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1").unwrap().is_insufficient_material());
}

#[test]
fn make_unmake_preserves_hash_and_all_underpromotions() {
    let mut board = Board::from_fen("3r2k1/4P3/8/8/8/8/8/4K3 w - - 0 1").unwrap();
    let orig_hash = board.hash();
    let orig_fen = board.to_fen();
    for promo in ["e7d8q", "e7d8r", "e7d8b", "e7d8n", "e7e8q", "e7e8r", "e7e8b", "e7e8n"] {
        let m = Move::from_uci(&board, promo).unwrap_or_else(|| panic!("{promo} should be legal"));
        board.make_move(m);
        board.unmake_move(m);
        assert_eq!(board.hash(), orig_hash, "hash mismatch after {promo}");
        assert_eq!(board.to_fen(), orig_fen, "fen mismatch after {promo}");
    }
}
