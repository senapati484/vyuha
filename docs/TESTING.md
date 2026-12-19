# Testing & Strength Verification Guide

This document describes how to verify Vyuha's correctness, determinism, and playing strength using `perft`, `bench`, `fastchess` SPRT, and Stockfish gauntlets.

## Quick Commands
- `make test` — runs `cargo test --workspace` across all 4 Rust crates
- `make perft` — runs release perft suites in `vyuha-core`
- `make build` — compiles native release binary `engine/target/release/vyuha`
- `make bench` — runs deterministic fixed-depth `vyuha bench 8` (20 positions)
- `make web` — starts Next.js dev server in `web/`
- `make web-build` — builds production bundle in `web/`

## Phase 4 — Match Testing Scripts (`tools/`)

Both scripts auto-detect `fastchess` in `PATH` or `tools/bin/fastchess`, and default to **`CONCURRENCY=4`**, **`HASH=16` MB**, and **`TC=10+0.1`** to stay within thermal and memory limits on a fanless 8 GiB Apple M2 Air.

### 1. `tools/sprt.sh` — Sequential Probability Ratio Test (SPRT)
Compares a candidate binary (`Dev`) against a baseline binary (`Base`) using `fastchess` with paired games (`-repeat`) and normalized Elo bounds.

```bash
./tools/sprt.sh <dev_binary> <base_binary>
```

Example with tighter bounds and faster time control:
```bash
TC=5+0.05 CONCURRENCY=4 ELO0=0 ELO1=10 ROUNDS=100 \
  ./tools/sprt.sh engine/target/release/vyuha /tmp/vyuha_base
```

Common env overrides:
- `TC` (default `10+0.1`)
- `CONCURRENCY` (default `4`)
- `HASH` (default `16` MB)
- `BOOK` (default `tools/openings_mini.epd` — replace with `UHO_Lichess_4852_v1.epd` for larger SPRT runs)
- `ELO0` / `ELO1` (default `0` / `5`)
- `ALPHA` / `BETA` (default `0.05` / `0.05`)
- `ROUNDS` (default `200`, i.e., up to 400 games)

### 2. `tools/gauntlet.sh` — Stockfish `UCI_Elo` Gauntlet
Plays Vyuha against Stockfish fixed at a given `UCI_Elo` (note: Stockfish's minimum `UCI_Elo` is **1320**).

```bash
./tools/gauntlet.sh [vyuha_binary] [sf_elo] [rounds]
```

Example (40 paired games vs Stockfish 1320):
```bash
TC=10+0.1 CONCURRENCY=4 ./tools/gauntlet.sh engine/target/release/vyuha 1320 20
```

## Testing Layers Across All Phases
1. **Phase 1 — Perft & Rules:** startpos (depth 1–6), Kiwipete (depth 1–4), CPW Positions 3–6, promotion stress position, edge cases.
2. **Phase 2 — Search Determinism & Tactics:** fixed-depth `bench` + 20 mate-in-2 puzzles + SEE & TT mate normalization.
3. **Phase 3 — Evaluation Symmetry & Speed:** 120+ color+rank mirror tests across every `EvalBreakdown` term + `81.6 ns/call` latency.
4. **Phase 4 — UCI & Strength:** live Stockfish match via `fastchess` + `tools/sprt.sh` verdict.
5. **Phase 5 — Parity:** 50+ random legal games verifying `chess.js` and `vyuha-core` agree at every ply.
6. **Phase 6 — Calibration:** `tools/calibrate.py` generating `docs/ladder.json`.
7. **Phase 7 — NNUE:** quantized vs `f32` reference unit test + SPRT `>= +100 Elo` vs HCE.
8. **Phase 8 — Reasoning Trace & Mistake Model:** 30 hand-audited traces + ladder gap check.
9. **Phase 9 — Accessibility & Release:** Lighthouse Accessibility `>= 90` + clean-machine README check.
