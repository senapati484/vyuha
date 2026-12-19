# Vyuha (व्यूह)

A from-scratch **Rust chess engine**, a **16-bot human-style Elo ladder** (250–3200), **explainable move reasoning traces**, and a **browser chess app** running client-side via WebAssembly.

*Vyuha* is Sanskrit for a strategic battle formation.

## Repository Layout
- `engine/` — Rust workspace (`vyuha-core`, `vyuha-search`, `vyuha-uci`, `vyuha-wasm`)
- `web/` — Next.js App Router web application (TypeScript, Tailwind CSS)
- `tools/` — `fastchess` SPRT/gauntlet scripts, Elo calibration, datagen, and `bullet` NNUE training
- `docs/` — Architecture decisions (`ADR.md`), license log (`LICENSES.md`), testing guide (`TESTING.md`), and archived reference playbooks (`reference/`)

## Quick Start
```bash
make test       # Run Rust workspace tests
make build      # Build native release binary (engine/target/release/vyuha)
make web        # Start Next.js dev server
```

## Status
See [STATE.md](STATE.md) for current phase progress and next steps.

## License
MIT — see [docs/LICENSES.md](docs/LICENSES.md) for dependency and asset records.
