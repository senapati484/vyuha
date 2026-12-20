<div align="center">
  <img src="src-tauri/app-icon.svg" alt="Vyuha emblem" width="96" height="96" />
  <h1>Vyuha (व्यूह)</h1>
  <p>
    <strong>A from-scratch MIT-licensed Rust chess engine, 48-bot ladder &amp; classical champion coach, and cross-platform chess app for Web, macOS, Windows, Linux &amp; Android.</strong>
  </p>

  <p>
    <a href="https://github.com/senapati484/vyuha/actions/workflows/ci.yml"><img src="https://github.com/senapati484/vyuha/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/senapati484/vyuha/actions/workflows/tauri-release.yml"><img src="https://github.com/senapati484/vyuha/actions/workflows/tauri-release.yml/badge.svg" alt="Cross-Platform Release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-10b981.svg" alt="License: MIT" /></a>
    <img src="https://img.shields.io/badge/engine-Rust%202021-f97316.svg" alt="Rust" />
    <img src="https://img.shields.io/badge/desktop%20%26%20mobile-Tauri%20v2-0ea5e9.svg" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/wasm-SIMD128%20125KB-8b5cf6.svg" alt="WASM SIMD128" />
  </p>

  <p>
    <a href="https://vyuha-fd566.web.app"><strong>Play Live in Browser</strong></a>
    ·
    <a href="docs/ARCHITECTURE.md"><strong>Architecture Manual</strong></a>
    ·
    <a href="docs/LADDER.md"><strong>Bot Calibration</strong></a>
    ·
    <a href="CONTRIBUTING.md"><strong>Contributing</strong></a>
  </p>
</div>

---

*Vyuha* (व्यूह) is Sanskrit for a **strategic battle formation**. Built completely from scratch under the **MIT License** with zero GPL/AGPL dependencies and zero proprietary chess-site assets.

## Highlights

- **Pure Rust chess engine (`engine/`):** Bitboards, fancy magic move generation, Zobrist hashing, PVS + TT + SEE + Aspiration + NMP + RFP + Razoring + IIR + Futility + LMP + LMR, tapered HCE, mistake model, MultiPV softmax sampling, and self-play NNUE datagen pipeline.
- **Native speed everywhere (`src-tauri/` + `vyuha-wasm`):** Runs on a dedicated native Rust thread inside Tauri v2 apps (**macOS, Windows, Linux, Android**) and automatically falls back to a single-threaded **`125 KB` SIMD128 WebAssembly** Web Worker in browsers.
- **48 playable bots &amp; 8 classical World Champion coaches:** Calibrated/interpolated Elo ladder (250–2800 Elo) plus 8 pre-1962 legends (*Capablanca, Alekhine, Lasker, Morphy, Nimzowitsch, Steinitz, Rubinstein, Vera Menchik*) with opening repertoires, live move grading, take-back hints, and Enhanced Web Speech / optional Kokoro neural TTS.
- **Explainable chess (`generate_trace`):** Every move can return a verified `ReasoningTrace` with before/after tapered HCE term deltas, threats, plan labels, and top candidate lines.
- **Online multiplayer &amp; social (Firebase Spark `$0/month`):** Google Sign-In (browser popup, desktop `127.0.0.1` loopback OAuth server, Android `vyuha://auth` deep link), Quick Match, invite rooms, friends, direct messages, live Elo ratings, and complete bot + player match history.
- **Responsive board &amp; craft UI (`web/`):** Next.js 16 static export with original SVG pieces + permissive community sets, procedural wood/marble/glass/linen/carbon/stone/parchment finishes, top-layer smooth piece flight overlay, keyboard/pointer evaluation scrubber, safe-area mobile 5-tab navigation, and dark/light themes.

## Architecture Overview

```mermaid
flowchart TB
    CORE["vyuha-core\nBitboards, Fancy Magic,\nZobrist, Perft"]
    SEARCH["vyuha-search\nPVS, TT, SEE, LMR, HCE+NNUE,\nMistake Model, Reasoning Trace"]
    UCI["vyuha-uci\nNative UCI, Bench, Datagen"]
    WASM["vyuha-wasm\nSingle-thread SIMD128 (125 KB)"]
    TAURI["src-tauri (Tauri v2)\nNative Engine Thread IPC +\nLoopback OAuth + Deep Links"]
    WEB["web/ (Next.js 16 Static Export)\nResponsive Board, 48 Bots, Coach,\nGame Review, Firebase Sync"]
    FB["Firebase Spark ($0/mo)\nGoogle Auth, RTDB Multiplayer,\nHosting (auth-bridge.html)"]
    TOOLS["tools/\nfastchess SPRT, calibrate.py,\nbullet (--features metal/cuda)"]

    CORE --> SEARCH
    SEARCH --> UCI
    SEARCH --> WASM
    SEARCH --> TAURI
    UCI <--> TOOLS
    WASM --> WEB
    TAURI <--> WEB
    WEB <--> FB
```

For full sequence diagrams, crate internals, IPC protocols, database security rules, and troubleshooting, read **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Verified Benchmarks

| Metric | Result | Hardware / Notes |
|---|---:|---|
| `startpos perft(5)+perft(6)` | **123.9M nodes in `0.354s`** | Apple M2 (`~350M NPS`), 7 classic suites passing |
| Deterministic `bench 8` | **1.29M nodes (`265 ms`, `4.89M NPS`)** | Apple M2 release build; 20/20 mate-in-2 pass |
| Tapered HCE (`eval::hce`) | **`81.6 ns/call`** | Exact mirror symmetry across 120+ positions |
| Engine strength (HCE, pre-NNUE) | **`~2738 Elo` est.** | `8–0` vs SF `1320`, `5–1` vs SF `2000`, `7–1` vs SF `2400` |
| WASM bundle (`vyuha-wasm`) | **`125 KB`** | Single-threaded SIMD128, zero COOP/COEP headers |
| `chess.js` vs WASM parity | **100% (`8,823` plies)** | 50 random games verified via `tools/parity_test.mjs` |
| Self-play datagen | **`9,973` quiet pos/s** | 4 M2 Air threads, 32-byte `bulletformat` records |

## Repository Structure

```text
vyuha/
├── engine/                     # Pure Rust chess engine workspace (zero external deps in core/search)
│   └── crates/
│       ├── vyuha-core/         # Bitboards, fancy magic sliders, Zobrist hashing, perft
│       ├── vyuha-search/       # Search, tapered HCE, NNUE hook, mistake model, ReasoningTrace
│       ├── vyuha-uci/          # Native CLI / UCI protocol / bench / datagen binary
│       └── vyuha-wasm/         # wasm-bindgen interface for browser Web Worker
├── src-tauri/                  # Tauri v2 native shell (macOS, Windows, Linux, Android)
│   ├── src/engine.rs           # Dedicated native Rust engine thread + atomic cancellation
│   ├── src/auth.rs             # Desktop 127.0.0.1 loopback OAuth callback server
│   ├── capabilities/           # Minimal scoped Tauri v2 permissions
│   └── icons/                  # Generated .icns, .ico, desktop PNG, Android & iOS icons
├── web/                        # Single static Next.js 16 + React 19 + Tailwind 4 UI
│   ├── public/auth-bridge.html # Firebase Hosting Google Sign-In bridge (desktop + Android)
│   ├── public/workers/         # WASM engine worker + optional Kokoro neural TTS worker
│   └── src/                    # Board, MoveFlightOverlay, Coach, Bots, Profile, Online services
├── tools/                      # SPRT, Stockfish gauntlet, ladder calibration, parity & NNUE
├── docs/                       # Technical manual, ADRs, RTDB schema, ladder & licenses
├── .github/workflows/          # ci.yml (PR gate) & tauri-release.yml (all-platform installers)
├── database.rules.json         # Hardened Firebase Realtime Database security rules
├── firebase.json               # Firebase RTDB & Hosting config (Spark free tier)
└── Makefile                    # Unified developer commands
```

## Platforms & Installers

Automated builds run in [tauri-release.yml](.github/workflows/tauri-release.yml) on every `v*` tag push or manual workflow run:

| Platform | Target | Output Format(s) | Engine Backend | Google Auth Flow |
|---|---|---|---|---|
| **Web** | Browser | Static SPA (`web/out/`) | WASM SIMD128 Worker | `signInWithPopup` |
| **macOS (Apple Silicon)** | `aarch64-apple-darwin` | `.dmg`, `.app` | Native Rust IPC | `127.0.0.1` loopback |
| **macOS (Intel)** | `x86_64-apple-darwin` | `.dmg`, `.app` | Native Rust IPC | `127.0.0.1` loopback |
| **Windows (x64)** | `x86_64-pc-windows-msvc` | `.exe` (NSIS), `.msi` | Native Rust IPC | `127.0.0.1` loopback |
| **Linux (x64)** | `x86_64-unknown-linux-gnu` | `.AppImage`, `.deb`, `.rpm` | Native Rust IPC | `127.0.0.1` loopback |
| **Android** | All 4 ABIs (`arm64-v8a`, etc.) | `.apk`, `.aab` | Native Rust IPC | `vyuha://auth` deep link |

## Quick Start

### 1. Web App (Browser)
```bash
cp .env.example web/.env.local   # Add your Firebase Web config for online features
npm --prefix web install
make web                         # http://localhost:3000
```

### 2. Native Desktop App (Tauri v2)
```bash
make tauri-dev                   # Live-reload dev window + native Rust engine
make tauri-build                 # Release .app and .dmg (macOS) / native installer
```

### 3. Android APK
```bash
# Requires Android SDK, NDK 27.1.12297006, and JDK 21
make tauri-android
```

### 4. Engine CLI, Tests, Benchmarks & Calibration
```bash
make test-release                # Run all Rust workspace tests
make build && make bench         # Build native UCI binary & run deterministic bench 8
make wasm                        # Rebuild 125 KB SIMD128 WebAssembly module
node tools/parity_test.mjs       # 50-game chess.js vs WASM legality parity test

# Native UCI engine
./engine/target/release/vyuha

# SPRT match (fastchess) & Stockfish gauntlet
./tools/sprt.sh <dev_binary> <base_binary>
./tools/gauntlet.sh engine/target/release/vyuha 2000 20

# Re-calibrate bot ladder
python3 tools/calibrate.py --games 200 --tc 5+0.05
```

### 5. Optional: Self-Play NNUE Training
See [tools/train/README.md](tools/train/README.md) for generating binary positions (`vyuha datagen`) and training `(768 → 256) × 2 → 1` SCReLU weights from scratch using `jw1912/bullet`.

## Documentation Reading Paths

- **New contributor:** [CONTRIBUTING.md](CONTRIBUTING.md) → [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) → [docs/TESTING.md](docs/TESTING.md)
- **Engine developer:** [docs/ARCHITECTURE.md#3-chess-engine-workspace-engine](docs/ARCHITECTURE.md#3-chess-engine-workspace-engine) → [docs/ADR.md](docs/ADR.md) → [docs/LADDER.md](docs/LADDER.md)
- **App / mobile developer:** [docs/ARCHITECTURE.md#4-native-shell-src-tauri](docs/ARCHITECTURE.md#4-native-shell-src-tauri) → [docs/FIREBASE_RTDB_SCHEMA.md](docs/FIREBASE_RTDB_SCHEMA.md)
- **Security & licensing:** [SECURITY.md](SECURITY.md) → [docs/LICENSES.md](docs/LICENSES.md) → [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- **Release history & live state:** [CHANGELOG.md](CHANGELOG.md) → [STATE.md](STATE.md)

## License

Licensed under the [MIT License](LICENSE). All bundled piece sets, opening tables, avatars, and dependencies are strictly permissive (MIT, BSD-2-Clause, Apache 2.0, ISC, CC0-1.0); see [docs/LICENSES.md](docs/LICENSES.md).
