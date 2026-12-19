# Vyuha NNUE Trainer (`jw1912/bullet`)

Trains Vyuha's **`(768 → 256) × 2 → 1` SCReLU** network strictly from **random weights** on Vyuha's own self-play binary data (`bulletformat::ChessBoard`, 32 B/position).

## 1. Generate Self-Play Data (Host-Safe Pilot First)
On an 8 GiB / 24 GiB-free M2 MacBook Air, start with a **pilot** (~320 MB disk for 10M positions):
```bash
# Quick smoke test (~1.6 MB)
./engine/target/release/vyuha datagen --out tools/datagen/data/smoke.data --positions 50000 --threads 4 --nodes 1500

# 10M pilot (~320 MB)
./engine/target/release/vyuha datagen --out tools/datagen/data/pilot10m.data --positions 10000000 --threads 4 --nodes 4000
```

## 2. Train with `bullet` (Apple Silicon Metal or NVIDIA CUDA)
```bash
cd tools/train
# Apple Silicon (Metal):
cargo run --release --features metal -- ../../tools/datagen/data/pilot10m.data

# NVIDIA GPU (CUDA):
cargo run --release --features cuda -- ../../tools/datagen/data/pilot10m.data
```

## 3. Copy & Embed `nnue.bin` into Vyuha
The quantised output (`394,754` bytes, exact match with `vyuha_search::eval::nnue::NET_BYTES`) is saved to `checkpoints/vyuha-nnue-final/quantised.bin`.

```bash
cp tools/train/checkpoints/vyuha-nnue-final/quantised.bin engine/crates/vyuha-search/nnue.bin
cd engine && cargo build --release --bin vyuha --features vyuha-search/nnue
```

> **Important (ADR-004):** Enabling NNUE swaps only the search evaluator. Phase 3's tapered HCE (`EvalBreakdown`) remains permanently compiled so Phase 8's `"Why this move?"` reasoning trace continues to work identically.

## 4. Prove Strength with SPRT
```bash
ELO0=0 ELO1=100 ./tools/sprt.sh engine/target/release/vyuha <hce_baseline_binary>
```
Iterate datagen with the new NNUE net and retrain while SPRT passes.
