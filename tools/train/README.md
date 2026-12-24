# Vyuha NNUE Trainer (`jw1912/bullet`)

Trains Vyuha's **`(768x4hm → 256) × 2 → 8` SCReLU** network (4 horizontally mirrored king buckets with `l0f` factoriser, 8 material-count output buckets) strictly from **random weights** on Vyuha's own self-play binary data (`bulletformat::ChessBoard`, 32 B/position).

## 1. Generate Self-Play Data (Host-Safe Pilot First)
On an 8 GiB / 24 GiB-free M2 MacBook Air, start with a **pilot** (~153 MB disk for 5M positions):
```bash
# Quick smoke test (~1.6 MB)
./engine/target/release/vyuha datagen --out tools/datagen/data/smoke.data --positions 50000 --threads 4 --nodes 1500

# 5M positions (~153 MB)
./engine/target/release/vyuha datagen --out tools/datagen/data/gen3_5m.data --positions 5000000 --threads 6 --nodes 4000
```

## 2. Train with `bullet` (Apple Silicon Metal or NVIDIA CUDA)
> **Note on `--wdl`:** On 5M–10M self-play datasets, keep `--wdl 0.10` and `--superbatches 12`. Higher WDL weights (e.g. `0.50`) over 24+ passes overfit noisy game outcomes and degrade search-score accuracy.

```bash
cd tools/train
# Apple Silicon (Metal):
cargo run --release --features metal -- --data ../datagen/data/gen2_5m.data --data ../datagen/data/pilot5m.data --superbatches 12 --batches 610 --save-rate 6 --wdl 0.10

# NVIDIA GPU (CUDA):
cargo run --release --features cuda -- --data ../datagen/data/gen2_5m.data --data ../datagen/data/pilot5m.data --superbatches 12 --batches 610 --save-rate 6 --wdl 0.10
```

## 3. Copy & Embed `nnue.bin` into Vyuha
The quantised output (`1,581,584` bytes, or `1,581,632` bytes with 64-byte `"bullet"` alignment padding; exact match with `vyuha_search::eval::nnue::NET_BYTES`) is saved to `checkpoints/vyuha-nnue-v2-12/quantised.bin`.

```bash
cp tools/train/checkpoints/vyuha-nnue-v2-12/quantised.bin engine/crates/vyuha-search/nnue.bin
cd engine && cargo build --release --bin vyuha
```

> **Important (ADR-004):** Enabling NNUE swaps only the search evaluator. Phase 3's tapered HCE (`EvalBreakdown`) remains permanently compiled so Phase 8's `"Why this move?"` reasoning trace continues to work identically.

## 4. Prove Strength with SPRT
```bash
ELO0=0 ELO1=20 ./tools/sprt.sh engine/target/release/vyuha <baseline_binary>
```
Iterate datagen with the new NNUE net and retrain while SPRT passes.
