# Architectural Decision Records (ADR)

Every significant engineering choice for Vyuha is recorded here.

---

## ADR-001: Game Rules Scope — Standard FIDE Chess
- **Status:** Accepted (Phase 0)
- **Decision:** Build Vyuha for standard FIDE chess (castling, en passant, promotions, threefold repetition, 50-move rule with checkmate priority, insufficient material).
- **Rationale:** Matches the reference playbooks, enables direct calibration against Stockfish (`UCI_Elo`), `fastchess` SPRT verification, standard opening books, and `chess.js` parity checks.

## ADR-002: Language, Workspace & License
- **Status:** Accepted (Phase 0); license amended to **`GPL-3.0-or-later`** (2026-12-21)
- **Decision:** Rust (edition 2021) workspace with 4 crates (`vyuha-core`, `vyuha-search`, `vyuha-uci`, `vyuha-wasm`). Originally scaffolded under MIT; relicensed to **`GPL-3.0-or-later`** (matching Stockfish) so distributed derivatives remain open source.
- **Rationale:** Memory safety with C-like speed, clean native + `wasm32-unknown-unknown` dual compilation, strong copyleft protection for community contributions, and full compatibility with every bundled MIT/MIT-0/CC0/Apache-2.0/BSD/ISC dependency. Keeping 4 crates (`eval/` inside `vyuha-search`) avoids unnecessary crate boilerplate while keeping module boundaries crisp.

## ADR-003: Board Representation & Move Generation
- **Status:** Accepted (Phase 0)
- **Decision:** Bitboards (`a1 = 0 .. h8 = 63`) + mailbox `[Option<Piece>; 64]`, **fancy magic bitboards** for sliders, packed 16-bit `Move`, fixed-size stack move buffers (zero heap allocation in search), irreversible `StateInfo` undo stack, and deterministic seeded Zobrist keys (`SplitMix64`).
- **Rationale:** Target development machine is Apple M2 (`arm64`, no x86 BMI2/`PEXT`) and deployment includes WASM. Fancy magic bitboards are fast and fully portable across ARM64, x86, and WASM.

## ADR-004: Dual Evaluation Architecture (Permanent HCE + NNUE)
- **Status:** Accepted (Phase 0)
- **Decision:** Retain Phase 3's tapered hand-written evaluation (`EvalBreakdown`) permanently even after Phase 7 introduces NNUE `(768 -> 256) x 2 -> 1` (SCReLU, `QA=255, QB=64, SCALE=400`).
- **Rationale:** NNUE drives playing strength, while it cannot provide human-readable evaluation terms. Keeping `EvalBreakdown` powers Phase 8's `"Why this move?"` reasoning trace with term-by-term before/after deltas.

## ADR-005: Single-Threaded Chunked WASM in a Web Worker
- **Status:** Accepted (Phase 0)
- **Decision:** Compile `vyuha-wasm` single-threaded (with `simd128` target feature) inside a Web Worker using a slice-based search loop (`search_slice(max_nodes)`).
- **Rationale:** Avoids `SharedArrayBuffer` and COOP/COEP server header requirements on static hosts while guaranteeing instantaneous cancellation for `Stop`, `Resign`, and `Takeback`.

## ADR-006: Web Stack & Permissive Board Libraries
- **Status:** Accepted (Phase 0)
- **Decision:** Next.js App Router (latest stable), React 19, TypeScript, Tailwind CSS, `chess.js` v1+ (BSD-2-Clause), `react-chessboard` v5+ (MIT, wrapped in `"use client"`), and **original SVG piece art**. Explicitly exclude `chessground` (GPL-3.0).
- **Rationale:** Modern stack compatible with Node v24 and React 19, strictly permissive licensing, zero chess.com assets.

## ADR-007: Elo Calibration Strategy (Sub-1320 Handling)
- **Status:** Accepted (Phase 0)
- **Decision:** Calibrate bots `>= 1320` directly against Stockfish `UCI_Elo` (range 1320–3190) via `fastchess`. Calibrate bots `< 1320` via internal anchor tournaments (random/depth-1 baselines + calibrated 1320–1500 anchors) using Ordo/logistic fit, then refine all labels with real human Glicko-2 results post-launch.
- **Rationale:** Stockfish clamps any `UCI_Elo < 1320` to 1320, so direct Stockfish calibration cannot measure beginner levels.

## ADR-008: Original Self-Trained NNUE & Hardware-Aware Datagen
- **Status:** Accepted (Phase 0)
- **Decision:** Train NNUE strictly from random weights on self-play data using `jw1912/bullet` (`--features metal` on Apple Silicon, or rented GPU if scaling demands it). Pilot with **10–20M positions** in compact binary format (`bulletformat` / `viriformat`) before scaling to 100M+.
- **Rationale:** Development host is a fanless M2 MacBook Air (8 GiB RAM, ~29 GiB free disk). Binary shards + capped concurrency (4–5) prevent disk exhaustion and severe thermal throttling.

## ADR-009: Out-of-Scope for v1
- **Status:** Accepted (Phase 0)
- **Decision:** Syzygy endgame tablebases, Lazy SMP multi-threading in native/WASM, server-side accounts/auth, and Chess960/variants are deferred past v1.
- **Rationale:** Keeps focus on delivering a complete, verified, unique chess engine + web app end-to-end.
