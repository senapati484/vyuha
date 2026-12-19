# Vyuha — Project State

> Read this file first in every session. Update it last before committing.

## Current Status
- **Completed Phase:** Phase 3 — Tapered Hand-Written Evaluation (`vyuha-search::eval::hce`)
- **Next Phase:** Phase 4 — Native UCI & Strength Testing (`vyuha-uci` + `tools/`)

## Repository Layout
```text
Vyuha/
├── engine/
│   ├── Cargo.toml                  # Rust workspace (edition 2021, MIT, release fat LTO)
│   └── crates/
│       ├── vyuha-core/             # Bitboards, fancy magic movegen, Zobrist, perft (Phase 1 DONE)
│       ├── vyuha-search/           # PVS, TT, SEE, LMR, pruning, tapered HCE + EvalBreakdown (Phases 2–3 DONE)
│       ├── vyuha-uci/              # Native CLI binary `vyuha` (scaffold)
│       └── vyuha-wasm/             # cdylib + rlib for single-threaded chunked WASM (scaffold)
├── web/                            # Next.js 16.5.3 App Router, React 19.3.1, TypeScript, Tailwind 4.3.3
├── tools/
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
- Installed: `rustc 1.98.0`, `cargo`, `node v24.19.0`, `npm`, `git`, `python3`, `Homebrew 7.0.18`
- Not yet installed (needed later):
  - Phase 4: `stockfish` (`brew install stockfish`), `fastchess-mac-arm64` release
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

## Next Step (Phase 4)
1. Install `stockfish` (`brew install stockfish`) and `fastchess-mac-arm64` release binary.
2. In `vyuha-uci`: full threaded UCI protocol (`uci`, `isready`, `ucinewgame`, `position`, `go`, `stop`, `quit`, `bench`), options (`Hash`, `Threads`, `Move Overhead`, `MultiPV`, `UCI_LimitStrength`, `UCI_Elo`), standard `info` lines with `pv`, `hashfull`, `nps`, `score cp/mate`.
3. Add `tools/sprt.sh` (`fastchess`, `-concurrency 4`, `tc=10+0.1`, `-repeat`, `-sprt elo0=0 elo1=5`) and `tools/gauntlet.sh` (vs Stockfish `UCI_Elo` 1320+), and document both in `docs/TESTING.md`.
4. Exit check: plays full legal games against Stockfish via `fastchess` with zero illegal moves; SPRT script prints a verdict.
