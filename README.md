<div align="center">
  <img src="src-tauri/app-icon.svg" alt="Vyuha emblem" width="96" height="96" />
  <h1>Vyuha (व्यूह)</h1>
  <p>
    <strong>An open-source, from-scratch GPL-3.0+ Rust chess engine (NNUE + Lazy SMP), 48-bot ladder &amp; classical champion coach, and cross-platform chess app for Web, macOS, Windows, Linux, Android &amp; iOS.</strong>
  </p>

  <p>
    <a href="https://github.com/senapati484/vyuha/actions/workflows/ci.yml"><img src="https://github.com/senapati484/vyuha/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/senapati484/vyuha/actions/workflows/tauri-release.yml"><img src="https://github.com/senapati484/vyuha/actions/workflows/tauri-release.yml/badge.svg" alt="All-OS Builds" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-2563eb.svg" alt="License: GPL-3.0-or-later" /></a>
    <img src="https://img.shields.io/badge/version-0.1.0-0d7a5f.svg" alt="Version 0.1.0" />
    <img src="https://img.shields.io/badge/engine-NNUE%20%2B%20Lazy%20SMP-f97316.svg" alt="NNUE + Lazy SMP" />
    <img src="https://img.shields.io/badge/wasm-SIMD128%20586KB-8b5cf6.svg" alt="WASM SIMD128" />
  </p>

  <p>
    <a href="https://vyuha-fd566.web.app"><strong>Play Live</strong></a>
    ·
    <a href="https://github.com/senapati484/vyuha/releases"><strong>Downloads (v0.1.0)</strong></a>
    ·
    <a href="docs/ARCHITECTURE.md"><strong>Architecture</strong></a>
    ·
    <a href="DESIGN.md"><strong>Design System</strong></a>
    ·
    <a href="CONTRIBUTING.md"><strong>Contributing</strong></a>
  </p>
</div>

---

*Vyuha* (व्यूह) is Sanskrit for a **strategic battle formation**. Built completely from scratch under the **GNU GPL v3.0 or later (`GPL-3.0-or-later`)** — zero external NNUE weights, zero proprietary chess-site assets, and strong copyleft ensuring derivative builds stay open source.

## Highlights

- **NNUE + Lazy SMP Rust engine (`engine/`):** Bitboards, fancy magic move generation, Zobrist hashing, PVS + lockless XOR-keyed TT (`Threads` 1–64), SEE, ProbCut, singular/double/multi-cut/negative extensions, improving-aware LMR/RFP/LMP, dual correction history, capture/continuation history, and a **`(768 → 256) × 2 → 1` SCReLU NNUE** (`386 KB`) with lazy `AccDelta` updates and `aarch64` NEON / `x86_64` AVX2 / `wasm32` `simd128` kernels.
- **Explainable chess (`generate_trace`):** Tapered HCE (`evaluate_breakdown`) stays permanently compiled alongside NNUE to power verified `"Why?"` reasoning traces, threat detection, and positional term deltas.
- **Native speed everywhere (`src-tauri/` + `vyuha-wasm`):** Runs multi-threaded native Rust inside Tauri v2 desktop apps (**macOS, Windows, Linux**), single-threaded native Rust on **Android &amp; iOS**, and a **`586 KB` SIMD128 WebAssembly** worker in browsers (with embedded NNUE).
- **48 playable bots &amp; 8 classical World Champion coaches:** Calibrated/interpolated Elo ladder (250–2800 Elo) plus 8 pre-1962 legends (*Capablanca, Alekhine, Lasker, Morphy, Nimzowitsch, Steinitz, Rubinstein, Vera Menchik*) with opening repertoires, signature middlegame style selection, live move grading, take-back hints, and Enhanced Web Speech / optional Kokoro neural TTS.
- **Online multiplayer &amp; social (Firebase Spark `$0/month`):** Persistent Google Sign-In (browser popup, desktop `127.0.0.1` loopback OAuth + `0600` session storage, Android `vyuha://auth` deep link), Quick Match, invite rooms, friends, DMs, Elo ratings, **32 achievements**, and full bot + player game history.
- **Scorebook Ledger UI &amp; rich customization ([DESIGN.md](DESIGN.md)):** Hairline-ruled `Moves / Why? / Review` panel, **16 open-licensed piece sets** (first-party + MIT/MIT-0/CC0/Apache 2.0), **24 board themes**, **14 procedural surface textures**, dark/light themed native window chrome, and smooth top-layer piece flight animations.

## Verified Engine Progression (`v0.1.0`)

| Phase | `bench 8` (1t) | Paired `fastchess` vs Previous |
| --- | --- | --- |
| Original HCE baseline | `1,294,928` nodes · `223 ms` (`5.81M NPS`) | — *(~2738 Elo est. vs Stockfish levels)* |
| Phase A (`improving` + corr/cap/cont hist) | `772,495` nodes · `148 ms` (`5.22M NPS`) | **`+65.92 ± 55.89 Elo`** (`99.16% LOS`) |
| Phase A.2 (ProbCut + Singular Ext) | `804,128` nodes · `159 ms` (`5.06M NPS`) | **`+13.03 ± 54.88 Elo`** (`68.08% LOS`) |
| Phase B (Gen-1 NNUE-5M + Lazy + NEON) | `598,706` nodes · `132 ms` (`4.54M NPS`) | **`+126.97 ± 74.38 Elo`** (`99.99% LOS`) |
| Phase B.2 (**Gen-2 NNUE-5M, default**) | `618,036` nodes · `140 ms` (`4.41M NPS`) | **`+56.96 ± 63.04 Elo`** (`96.60% LOS`) vs Gen-1 |
| Phase C (**Lockless TT + Lazy SMP 4t**) | depth 10 startpos in `21 ms` | **`+214.85 ± 87.23 Elo`** (`100.00% LOS`) vs 1t |

- **Perft:** `startpos perft(5)+perft(6)` = `123.9M` nodes in `0.354s` (`~350M NPS` on Apple M2).
- **Legality parity:** `100%` agreement (`50` games / `8,823` plies) via `tools/parity_test.mjs`.

## Downloads &amp; `distribution/v0.1.0/`

All **15 platform artifacts** are built automatically on every push to `main` via modular GitHub Actions workflows (`.github/workflows/build-*.yml`) and packaged under **`distribution/v0.1.0/`** locally (`make dist-fetch RUN_ID=<id>`) or attached to [GitHub Releases](https://github.com/senapati484/vyuha/releases) on `v*` tags:

| Platform | Target | Installer / Archive |
| --- | --- | --- |
| **macOS (Apple Silicon)** | `aarch64-apple-darwin` | `vyuha-mac-arm64.dmg`, `vyuha-mac-arm64.app.tar.gz` |
| **macOS (Intel)** | `x86_64-apple-darwin` | `vyuha-mac-x64.dmg`, `vyuha-mac-x64.app.tar.gz` |
| **Windows (x64)** | `x86_64-pc-windows-msvc` | `vyuha-win-x64.exe` (NSIS), `vyuha-win-x64.msi` (WiX) |
| **Windows (ARM64)** | `aarch64-pc-windows-msvc` | `vyuha-win-arm64.exe` (NSIS), `vyuha-win-arm64.msi` (WiX) |
| **Linux (x64)** | `x86_64-unknown-linux-gnu` | `vyuha-linux-x64.AppImage`, `vyuha-linux-x64.deb`, `vyuha-linux-x64.rpm` |
| **Linux (ARM64)** | `aarch64-unknown-linux-gnu` | `vyuha-linux-arm64.deb`, `vyuha-linux-arm64.rpm` |
| **Android** | Universal (4 ABIs) | `vyuha.apk` (aligned & signed), `vyuha.aab` |
| **iOS** | `aarch64-apple-ios` | `vyuha.ipa` (unsigned; sideload via AltStore / Sideloadly) |
| **UCI Engine (CLI)** | All 6 desktop targets | `vyuha-engine-{mac,win,linux}-{arm64,x64}.{tar.gz,zip}` |
| **Web (Static)** | Browser / self-host | `vyuha-web.zip` |

> Binary installers are gitignored under `distribution/v*/` (except `README.md` and `SHA256SUMS.txt`) so cloning stays fast; download binaries from GitHub Releases or run `make dist-fetch RUN_ID=<run-id>`.

## Repository Structure

```text
vyuha/
├── engine/                     # Pure Rust chess engine workspace (NNUE default + HCE trace)
│   └── crates/
│       ├── vyuha-core/         # Bitboards, fancy magic sliders, Zobrist hashing, perft
│       ├── vyuha-search/       # PVS, lockless TT, Lazy SMP, lazy NNUE, HCE, ReasoningTrace
│       ├── vyuha-uci/          # Native CLI / UCI protocol / bench / datagen binary
│       └── vyuha-wasm/         # wasm-bindgen interface for browser Web Worker (586 KB)
├── src-tauri/                  # Tauri v2 native shell (macOS, Windows, Linux, Android, iOS)
├── web/                        # Static Next.js 16 + React 19 + Tailwind 4 UI & 16 piece sets
├── tools/                      # fastchess SPRT, gauntlet, calibrate.py, parity & bullet trainer
├── distribution/v0.1.0/        # Release manifest, checksums & locally fetched installers
├── docs/                       # ARCHITECTURE.md, ADR.md, LADDER.md, LICENSES.md, TESTING.md
├── .github/workflows/          # ci.yml + modular per-OS build-*.yml + tauri-release.yml
├── DESIGN.md                   # Anti-slop Scorebook Ledger design system contract
└── Makefile                    # Unified dev, test, clippy, wasm, tauri & dist-fetch commands
```

## Quick Start

```bash
# Web app (http://localhost:3000)
cp .env.example web/.env.local   # Optional: Firebase Web config for online features
npm --prefix web install && make web

# Native desktop app (macOS / Windows / Linux)
make tauri-dev
make tauri-build

# Engine CLI, tests, clippy & WASM
make test-release && make clippy
make build && make bench
make wasm && node tools/parity_test.mjs

# Standalone UCI engine (GUI compatible: CuteChess, En Croissant, Nibbler, Arena)
./engine/target/release/vyuha

# Populate distribution/v0.1.0/ from a GitHub Actions run
make dist-fetch RUN_ID=50738423306
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Crate internals, IPC protocols & diagrams
- [DESIGN.md](DESIGN.md) — Color budget, typography & anti-slop UI rules
- [docs/LICENSES.md](docs/LICENSES.md) — Full dependency, weight & asset license registry
- [tools/train/README.md](tools/train/README.md) — Training NNUE weights from scratch with `bullet`
- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [CHANGELOG.md](CHANGELOG.md)

## License

Licensed under the [GNU General Public License v3.0 or later (`GPL-3.0-or-later`)](LICENSE). Third-party bundled dependencies, piece sets, opening tables, and tools retain their respective compatible open-source licenses; see [docs/LICENSES.md](docs/LICENSES.md).
