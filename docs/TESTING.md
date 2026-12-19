# Testing & Strength Verification Guide

This document tracks Vyuha's verification commands across every phase. Detailed `fastchess` SPRT and Stockfish gauntlet scripts will be documented here in **Phase 4**, and Elo calibration in **Phase 6**.

## Quick Commands
- `make test` — runs `cargo test --workspace` across all 4 Rust crates
- `make build` — compiles native release binary `engine/target/release/vyuha`
- `make web` — starts Next.js dev server in `web/`
- `make web-build` — builds production bundle in `web/`

## Planned Testing Layers
1. **Phase 1 — Perft & Rules:** startpos (depth 1–6), Kiwipete (depth 1–4), CPW Positions 3–6, castling/EP/promotion edge cases.
2. **Phase 2 — Search Determinism & Tactics:** fixed-depth `bench` (exact node count reproducibility) + 20 mate-in-2 puzzles.
3. **Phase 3 — Evaluation Symmetry & Speed:** 100+ color+rank mirror tests + `< 1 µs/call` benchmark.
4. **Phase 4 — UCI & SPRT:** `fastchess` match vs Stockfish (zero illegal moves) + `tools/sprt.sh` (`tc=10+0.1`, `-concurrency 4`, `elo0=0 elo1=5`).
5. **Phase 5 — Parity:** 50+ random legal games verifying `chess.js` and `vyuha-core` agree at every ply.
6. **Phase 6 — Calibration:** `tools/calibrate.py` generating `docs/ladder.json` (Stockfish `UCI_Elo` for `>= 1320`, internal anchors for `< 1320`).
7. **Phase 7 — NNUE:** quantized vs `f32` reference unit test + SPRT `>= +100 Elo` vs HCE.
8. **Phase 8 — Reasoning Trace & Mistake Model:** 30 hand-audited traces (zero false claims) + ladder gap verification.
9. **Phase 9 — Accessibility & Release:** Lighthouse Accessibility `>= 90` + clean-machine README check.
