# Vyuha — Project State

> Read this file first in every session. Update it last before committing.

## Current Status
- **Completed Phase:** Phase 0 — Scaffold, Decisions & Tooling Check
- **Next Phase:** Phase 1 — Board Representation & Move Generation (`vyuha-core`)

## Repository Layout
```text
Vyuha/
├── engine/
│   ├── Cargo.toml                  # Rust workspace (edition 2021, MIT, release fat LTO)
│   └── crates/
│       ├── vyuha-core/             # Bitboards, fancy magic movegen, Zobrist, perft (scaffold)
│       ├── vyuha-search/           # Tapered HCE + NNUE, PVS search, trace, mistake model (scaffold)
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

## Next Step (Phase 1)
In `vyuha-core`:
1. Write perft & edge-case unit tests first (startpos depths 1–6, Kiwipete depths 1–4, CPW Positions 3–6, EP horizontal pin, castling rights, underpromotion, 50-move mate priority).
2. Implement `Bitboard`, `Square`, `Piece`/`Color`, packed 16-bit `Move`, fixed-size `MoveList`, `StateInfo`, seeded Zobrist hashing, fancy magic slider tables, legal move gen, FEN parse/print, draw detection.
3. Exit check: all perft tests pass and `perft 6` from startpos runs in `< 10s` in `--release`.
