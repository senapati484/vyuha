# Changelog

All notable changes to **Vyuha** are documented in this file following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] — 2026-12-20

### Added
- **Rust Chess Engine (`engine/`):** From-scratch standard FIDE engine (`vyuha-core`, `vyuha-search`, `vyuha-uci`, `vyuha-wasm`) with fancy magic bitboards, Zobrist hashing, PVS + TT + SEE + LMR/NMP/RFP/razoring, tapered HCE (`81.6 ns/call`), MultiPV softmax mistake model, verified `ReasoningTrace` explanations, deterministic `bench 8`, SPRT/gauntlet scripts, and `bulletformat` self-play datagen.
- **48 Playable Bots & 8 Classical Champion Coaches:** Calibrated/interpolated Elo ladder (250–2800 Elo) plus 8 pre-1962 World Champions and legends (*Capablanca, Alekhine, Lasker, Morphy, Nimzowitsch, Steinitz, Rubinstein, Vera Menchik*) with authentic opening repertoires, live move grading, take-back hints, and Enhanced Web Speech / optional Kokoro neural TTS.
- **Cross-Platform Tauri v2 App (`src-tauri/`):** Native desktop & mobile shell for **macOS (`.dmg`/`.app`)**, **Windows (`.exe`/`.msi`)**, **Linux (`.AppImage`/`.deb`/`.rpm`)**, and **Android (`.apk`/`.aab`)** with embedded native Rust engine thread IPC (`vyuha-engine` events) and bespoke vector Vyuha knight icons.
- **Google Auth Bridge (`src-tauri/src/auth.rs`, `web/public/auth-bridge.html`):** Browser popup on web, `127.0.0.1` loopback HTTP OAuth server on desktop (with auto window focus), and `vyuha://auth` deep-link callback on Android, deployed on Firebase Hosting (Spark `$0/month`).
- **Online Multiplayer & Social (Firebase RTDB):** Quick Match, single-use invite rooms, friends & user-directory search, direct messages, live notifications, ratings, awards, and unified bot + online game history with mobile stacked cards.
- **UI/UX & Accessibility Polish:** Static Next.js 16 export, top-layer piece flight animations (with rounded knight L-paths), 7+ board themes & procedural finishes, safe-area 5-tab mobile navigation, keyboard/pointer `EvalChart` scrubber, consistent `:focus-visible` rings, and ARIA `tablist`/`tab`/`slider` semantics.
- **CI/CD & Open-Source Documentation:** Automated `ci.yml` PR gate and `tauri-release.yml` 5-platform release workflow, plus `docs/ARCHITECTURE.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, and issue/PR templates.

### Fixed
- Full codebase audit (`d1cbb7a`): Quick Match `applyLocally: false` pairing transaction, atomic DM `increment(1)` writes, Coach blunder grading reading `beforeTrace.topLines[0]`, `recordBotMastery` transactions, hardened `database.rules.json` UID boundaries & invite/game locks, exactly-once Elo settlement, avatar prefix resolution, unified `TOTAL_BOT_COUNT = 48`, auth listener cleanup, and TTS worker serialization.
