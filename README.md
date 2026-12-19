# Vyuha (व्यूह)

A **from-scratch Rust chess engine**, **16-bot human-style Elo ladder**, **explainable move reasoning traces**, **adaptive mode**, **self-trained NNUE pipeline**, and **browser chess app** running client-side via SIMD128 WebAssembly.

*Vyuha* is Sanskrit for a strategic battle formation. License: **MIT** (zero GPL dependencies, zero copied chess.com assets).

## Architecture

```mermaid
flowchart TB
    CORE["vyuha-core\nBitboards, Fancy Magic,\nZobrist, Perft"]
    SEARCH["vyuha-search\nPVS, TT, SEE, LMR, HCE+NNUE,\nMistake Model, Reasoning Trace"]
    UCI["vyuha-uci\nNative UCI, Bench, Datagen"]
    WASM["vyuha-wasm\nSingle-thread SIMD128 (125 KB)"]
    WEB["web/ (Next.js 16 + TS)\nCustom SVG Board, Eval Bar,\nGame Review, IndexedDB, Openings"]
    TOOLS["tools/\nfastchess SPRT, calibrate.py,\nbullet (--features metal/cuda)"]

    CORE --> SEARCH
    SEARCH --> UCI
    SEARCH --> WASM
    UCI <--> TOOLS
    WASM --> WEB
```

## Verified Highlights
- **Move generation (`vyuha-core`):** `startpos perft(5)+perft(6)` (`123.9M` nodes) in **`0.354s`** on Apple M2 (`~350M NPS`), 7 classic perft suites passing.
- **Search (`vyuha-search`):** PVS + TT + SEE + Aspiration + NMP + RFP + Razoring + IIR + Futility + LMP + LMR. **`bench 8` = `1.29M` nodes (`265 ms`, `4.89M NPS`)**; 20/20 mate-in-2 puzzles pass.
- **Tapered HCE (`eval::hce`):** **`81.6 ns/call`**, exact mirror symmetry across 120+ positions, permanently retained for Phase 8 explanations.
- **Strength (HCE, before NNUE):** **`8–0`** vs Stockfish 19 (`UCI_Elo=1320`), **`5–1`** vs Stockfish 19 (`UCI_Elo=2000`), **`7–1`** vs `SF_2400` (`~2738 Elo` estimate in [docs/LADDER.md](docs/LADDER.md)).
- **Browser WASM:** **`125 KB`** SIMD128 binary, **50 random games (`8,823` plies)** 100% parity with `chess.js`.
- **Self-play datagen:** **`9,973 quiet pos/s`** on 4 M2 Air threads (`32`-byte `bulletformat` binary records).

## Quick Start

```bash
# Play in the browser
make web

# Run all 45 Rust release tests
make test-release

# Build native UCI engine & run deterministic bench
make build
make bench

# Rebuild SIMD128 WebAssembly module
make wasm

# Run 50-game chess.js vs WASM parity check
node tools/parity_test.mjs
```

## Running Native UCI, SPRT & Calibration
```bash
# Native UCI binary
./engine/target/release/vyuha

# SPRT match between two builds (fastchess)
./tools/sprt.sh <dev_binary> <base_binary>

# Stockfish UCI_Elo gauntlet
./tools/gauntlet.sh engine/target/release/vyuha 2000 20

# Re-calibrate the 16-bot ladder (writes docs/ladder.json & web/src/data/ladder.json)
python3 tools/calibrate.py --games 200 --tc 5+0.05
```

## Training the Self-Play NNUE (Optional Compute Job)
See [tools/train/README.md](tools/train/README.md) to generate 10M+ binary positions (`vyuha datagen`) and train `(768 → 256) × 2 → 1` SCReLU from random weights with `jw1912/bullet` (`--features metal` on Apple Silicon or `--features cuda` on NVIDIA).

## Docs
- [STATE.md](STATE.md) — Current build state & verified metrics
- [docs/ADR.md](docs/ADR.md) — Architectural Decision Records
- [docs/LICENSES.md](docs/LICENSES.md) — Dependency & asset license registry
- [docs/TESTING.md](docs/TESTING.md) — Verification & SPRT guide
- [docs/LADDER.md](docs/LADDER.md) — 16-bot calibration table
