# Changelog

All notable changes to **Vyuha** are documented in this file following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] — 2026-12-21

Initial open-source release across **Web, macOS, Windows, Linux, Android, iOS**, and **standalone UCI engine binaries**.

### Added
- **From-Scratch Rust Engine (`engine/`):** `vyuha-core`, `vyuha-search`, `vyuha-uci`, and `vyuha-wasm` with fancy magic bitboards, Zobrist hashing, PVS + lockless XOR-keyed TT + SEE + Aspiration + NMP + RFP + Razoring + IIR + Futility + LMP + LMR, `improving` flag, dual correction history, capture & continuation history (`+65.9 Elo`), ProbCut & singular/double/multi-cut/negative extensions (`+13.0 Elo`).
- **Gen-2 NNUE & Multi-Platform SIMD (`engine/crates/vyuha-search/nnue.bin`):** `(768 → 256) × 2 → 1` SCReLU network trained from random weights on Vyuha self-play (`5M` Gen-1 HCE positions, `+127.0 Elo` vs HCE, then `5M` Gen-2 NNUE self-play positions, `+57.0 Elo` vs Gen-1), lazy `AccDelta` accumulator stack, and explicit `aarch64` NEON, `x86_64` AVX2, and `wasm32` `simd128` kernels (`586 KB` WASM with embedded `386 KB` NNUE). Tapered HCE (`evaluate_breakdown`) remains compiled for live `"Why?"` reasoning traces.
- **Lazy SMP Multi-Threading:** Race-free atomic TT sharing (`Threads` 1–64 in UCI, automatic `(cores/2).clamp(1, 4)` in desktop Tauri); verified **`+214.9 Elo` (`100.00% LOS`)** at 4 threads vs 1 thread.
- **48 Playable Bots & 8 Classical Champion Coaches:** Elo-calibrated ladder (250–2800 Elo) plus 8 pre-1962 legends (*Capablanca, Alekhine, Lasker, Morphy, Nimzowitsch, Steinitz, Rubinstein, Vera Menchik*) with opening repertoires, signature middlegame style selection, live move grading, take-back hints, and Enhanced Web Speech / optional Kokoro neural TTS.
- **Cross-Platform Tauri v2 Shell (`src-tauri/`):** Native builds for **macOS (arm64 + x64 `.dmg`/`.app`)**, **Windows (x64 + ARM64 `.exe`/`.msi`)**, **Linux (x64 `.AppImage`/`.deb`/`.rpm`, ARM64 `.deb`/`.rpm`)**, **Android (universal `.apk`/`.aab`)**, and **iOS (unsigned `.ipa`)** with rounded squircle icons, themed overlay titlebar chrome, and custom macOS `.dmg` & Windows NSIS/WiX installer screens.
- **Persistent Auth & Firebase Multiplayer:** Desktop `127.0.0.1` loopback OAuth + Android `vyuha://auth` deep link + atomic `0600` session storage (`auth-session.json`), Quick Match, single-use invite rooms, friends & user-directory search, direct messages, Elo ratings, **32 data-backed achievements** across 6 categories, and unified bot + player game history.
- **Customization & Scorebook Ledger Design (`DESIGN.md`):** **16 permissive piece sets** (`chaturanga`, `ivory`, `gilded`, `chessnut`, `sahne`, `meridian`, `newspaper`, `fantasy`, `spatial`, `celtic`, `livius`, `rhosgfx`, `skulls`, `eyes`, `prmi`, `freak`), **24 board themes**, **14 procedural surface textures**, neutral elevation, zero ambient radial blobs, and a hairline-ruled `Moves / Why? / Review` scorebook ledger.
- **Modular GitHub Actions CI/CD:** Per-OS build workflows (`build-macos.yml`, `build-windows.yml`, `build-linux.yml`, `build-android.yml`, `build-ios.yml`, `build-engine.yml`, `tauri-release.yml`, `ci.yml`) auto-triggered on push to `main`, plus draft GitHub Releases with `SHA256SUMS.txt` on `v*` tags and `distribution/v0.1.0/` packaging via `make dist-fetch`.

### Fixed
- Deduplicated macOS `speechSynthesis.getVoices()` entries and stabilized React `<option>` keys in `ChooseCoachModal.tsx` / `coachVoice.ts`.
- Cleared all `cargo clippy --workspace --all-targets -- -D warnings` issues across `engine/` and `src-tauri/`.
- Fixed Android CI SDK/NDK setup (`$GITHUB_ENV` export + Gradle/Maven caching) and iOS CI unsigned build (`tauri ios build --no-sign --ci`).
- Earlier codebase audit (`d1cbb7a`): Quick Match pairing transaction, atomic DM increments, Coach blunder grading, `recordBotMastery`, hardened `database.rules.json`, Elo settlement, avatar resolution, auth cleanup, and TTS serialization.
