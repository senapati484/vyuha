# Vyuha — Project State

> Read this file first in every session. Update it last before committing.

## Current Status
- **Completed Phase:** Phase 4 — Native UCI & Strength Testing (`vyuha-uci` + `tools/`)
- **Next Phase:** Phase 5 — WASM & Browser App (`vyuha-wasm` + `web/`)

## Repository Layout
```text
Vyuha/
├── engine/
│   ├── Cargo.toml                  # Rust workspace (edition 2021, MIT, release fat LTO)
│   └── crates/
│       ├── vyuha-core/             # Bitboards, fancy magic movegen, Zobrist, perft (Phase 1 DONE)
│       ├── vyuha-search/           # PVS, TT, SEE, LMR, pruning, tapered HCE + EvalBreakdown (Phases 2–3 DONE)
│       ├── vyuha-uci/              # Threaded UCI protocol, options, bench CLI (Phase 4 DONE)
│       └── vyuha-wasm/             # cdylib + rlib for single-threaded chunked WASM (scaffold)
├── web/                            # Next.js 16.5.3 App Router, React 19.3.1, TypeScript, Tailwind 4.3.3
├── tools/
│   ├── sprt.sh                     # fastchess SPRT runner (default: tc=10+0.1, concurrency=4)
│   ├── gauntlet.sh                 # Stockfish UCI_Elo gauntlet runner (1320+)
│   ├── openings_mini.epd           # 20 balanced classical starter openings
│   ├── datagen/                    # Placeholder for self-play binary shards pipeline (Phase 7)
│   └── train/                      # Placeholder for bullet --features metal configs (Phase 7)
├── docs/
│   ├── ADR.md                      # Architectural Decision Records (ADR-001 to ADR-009)
│   ├── LICENSES.md                 # Dependency & asset license registry
│   ├── TESTING.md                  # Test & verification plan across Phases 1–9
│   └── reference/                  # Archived original .md & .html playbooks
├── Makefile                        # test, test-release, build, perft, bench, wasm, web, web-build, check, clean
├── LICENSE                         # MIT
├── README.md
└── STATE.md
```

## Key Verified Commands
- `make test` — runs `cargo test --workspace` (4 crates)
- `make build` — builds `engine/target/release/vyuha`
- `make bench` — runs deterministic fixed-depth `vyuha bench 8` (20 positions)
- `make web` — starts Next.js dev server (`npm run dev` in `web/`)
- `make web-build` — builds production Next.js bundle (`npm run build` in `web/`)
- `make check` — runs Rust tests + `npm run lint` in `web/`

## Host Baseline
- Apple M2 (`arm64`), 8 cores (4P + 4E, fanless Air), 8 GiB RAM, ~29 GiB free disk
- Installed: `rustc 1.98.0`, `cargo`, `node v24.19.0`, `npm`, `git`, `python3`, `Homebrew 7.0.18`, `stockfish 19`, `fastchess alpha 1.8.3` (`tools/bin/fastchess`)
- Not yet installed (needed later):
  - Phase 5: `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`), `wasm-pack`

## Locked Decisions (Summary — see `docs/ADR.md`)
- Standard FIDE chess; MIT license; zero GPL deps or chess.com assets
- Portable fancy magic bitboards (no BMI2/`PEXT`) + deterministic seeded Zobrist keys
- Dual evaluation: keep Phase 3 tapered HCE (`EvalBreakdown`) permanently alongside Phase 7 NNUE (`(768->256)x2->1`, SCReLU, `QA=255, QB=64, SCALE=400`)
- Single-threaded chunked WASM (`simd128`) in a Web Worker
- Two-tier Elo calibration: Stockfish `UCI_Elo` for `>= 1320`, internal anchors for `< 1320`
- Hardware-aware datagen: pilot 10–20M binary positions before scaling to 100M+

## Phase 1 Verified Benchmarks & Tests
- `cargo test -p vyuha-core --release` — 8/8 perft tests + 8/8 rules tests PASS (0 warnings)
- `cargo test --workspace` (debug, full Zobrist `debug_assert_eq!`) — ALL PASS
- `startpos perft(5) + perft(6)` (`123,925,933` nodes) in **`0.354s`** release (~350M NPS on Apple M2, target `< 10s`)
- Perft suites verified: startpos 0–6, Kiwipete 1–4, CPW Positions 3–6, Promotion Stress Position 7 (`n1n5/PPPk4/...`)

## Phase 2 Verified Benchmarks & Tests (Progression)
- 2.1 Negamax + alpha-beta + material: `bench 4` = `1,588,477` nodes (`319 ms`, `4.98M NPS`)
- 2.2 Iterative deepening + TimeManager + PV table: `bench 4` = `1,749,016` nodes (`344 ms`, `5.08M NPS`)
- 2.3 SEE + QSearch (un-ordered): `bench 4` = `531,732,552` nodes (`38.1 s`, `13.94M NPS`)
- 2.4 TT + Staged move ordering (MVV-LVA, SEE, killers, history): `bench 4` = `180,045` nodes; `bench 6` = `5,033,775` nodes (`654 ms`)
- 2.5 PVS: `bench 6` = `3,203,904` nodes (`316 ms`, `10.14M NPS`)
- 2.6 Aspiration, check ext, NMP, RFP, razoring (d1), IIR (!is_pv), futility, LMP, LMR: **`bench 6` = `145,199` nodes (`21 ms`)**, **`bench 8` = `789,355` nodes (`90 ms`, `8.77M NPS`)**
- Tests: 20/20 mate-in-2 puzzles pass, checkmate-over-50-move passes, deterministic `bench` passes, 3 SEE tests pass, TT mate-normalization test passes (0 warnings).

## Phase 3 Verified Benchmarks & Tests
- Tapered HCE (`eval/hce.rs`) with `const TRACK: bool` generic sharing exact math with `EvalBreakdown` (material, PST, passed pawns + king proximity, pawn structure, bishop pair, rook files/7th, safe mobility, king safety shield/open files/attack zone, tempo).
- Symmetry test: **120+ diverse positions** exact color+rank mirror match across `evaluate()` and EVERY `EvalBreakdown` field.
- Speed test: `600,000` eval calls in `48.95 ms` (**`81.6 ns/call`**, target `< 1,000 ns/call`).
- `vyuha bench 8` (with full HCE): **`1,294,928` nodes**, **`265 ms`**, **`4.89M NPS`**.
- All unit & tactics tests pass (0 warnings).

## Phase 4 Verified Matches & Tests
- Live piped UCI check: `depth 11 / seldepth 22` in `84 ms` (`3.78M NPS`), `stop` latency **`0.15 ms`**.
- **Vyuha vs Stockfish 19 (`UCI_Elo=1320`, `2+0.05`):** **`8–0–0` (`100.00%`)**, 0 illegal moves, 0 crashes.
- **Vyuha vs Stockfish 19 (`UCI_Elo=2000`, `2+0.05`):** **`5–1–0` (`83.33%`, `+279.6 Elo`, `99.28% LOS`)**, 0 illegal moves, 0 crashes.
- `tools/sprt.sh` verified with `fastchess` printing real `LLR` verdict (`20` games at `1+0.02`, `LLR: -0.24 (-2.94, 2.94)`).
- Time-control polish after ultra-bullet check: `Move Overhead` default raised to `20 ms`, hard limit tightened (`2x base`, `3/4 usable`), polling tightened to every `512` nodes.

## Next Step (Phase 5)
1. Install `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`) and `wasm-pack`.
2. Build `vyuha-wasm` (single-threaded, `simd128` target feature) with **chunked cancelable search slices** so `Stop`, `Resign`, and `Takeback` stay instant without COOP/COEP headers.
3. Build `web/` chess UI using `chess.js` v1+ (BSD-2-Clause), `react-chessboard` v5+ (MIT, `"use client"`), and **original SVG piece art** (zero chess.com assets, zero GPL deps), typed Web Worker protocol, clocks, captured pieces, flip, takeback, hint, arrows/highlights, promotion picker, move list navigation, PGN/FEN copy & import, sounds, light/dark themes, responsive mobile layout.
4. Exit check: full game playable on desktop & mobile widths; 50 random legal-move games confirm `chess.js` and `vyuha-core` agree on legality at every ply.
