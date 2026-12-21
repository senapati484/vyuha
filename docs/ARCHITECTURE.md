# Vyuha Technical Architecture Manual

> **Definitive engineering reference** for contributors, engine developers, mobile/desktop packagers, and security reviewers. Covers the **Rust chess engine**, **Tauri v2 native shell**, **static Next.js 16 frontend**, **Firebase Spark backend**, and **multi-OS CI/CD pipeline**.

---

## Table of Contents
1. [Executive Summary &amp; Audience Reading Paths](#1-executive-summary--audience-reading-paths)
2. [System Architecture](#2-system-architecture)
3. [Chess Engine Workspace (`engine/`)](#3-chess-engine-workspace-engine)
4. [Native Shell (`src-tauri/`)](#4-native-shell-src-tauri)
5. [Frontend Application (`web/`)](#5-frontend-application-web)
6. [Data Models &amp; Firebase Backend](#6-data-models--firebase-backend)
7. [Performance Characteristics &amp; Benchmarks](#7-performance-characteristics--benchmarks)
8. [Security Model &amp; IP Compliance](#8-security-model--ip-compliance)
9. [Build, Deployment &amp; Release Pipeline](#9-build-deployment--release-pipeline)
10. [Troubleshooting &amp; Common Pitfalls](#10-troubleshooting--common-pitfalls)
11. [Glossary](#11-glossary)

---

## 1. Executive Summary &amp; Audience Reading Paths

**Vyuha (व्यूह)** is a **`GPL-3.0-or-later`** licensed, standard FIDE chess engine and cross-platform chess application engineered from scratch. Its defining architectural principle is **one core engine + one static UI shipped across every platform**:

- **Zero-dependency pure Rust core (`vyuha-core` + `vyuha-search`)** compiles cleanly to native desktop (`arm64`/`x64`), native Android (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`), and single-threaded SIMD128 WebAssembly (`wasm32-unknown-unknown`).
- **One static Next.js 16 frontend (`web/out/`)** powers both the hosted web app and the embedded WebView inside Tauri v2 (`.dmg`, `.exe`, `.msi`, `.AppImage`, `.deb`, `.rpm`, `.apk`, `.aab`).
- **Zero-cost cloud multiplayer (`$0/month` Firebase Spark)** adds Google Sign-In, Quick Match, invite rooms, friends, direct messages, live ratings, and game history without requiring a custom backend server.

### Reading Paths
| Role | Recommended Order |
|---|---|
| **Engine developer** | §3 (`engine/`) → §7 (Benchmarks) → [ADR.md](ADR.md) → [TESTING.md](TESTING.md) → [LADDER.md](LADDER.md) |
| **Frontend / UI engineer** | §5 (`web/`) → §4 (`EngineClient` IPC) → [CONTRIBUTING.md](../CONTRIBUTING.md) |
| **Desktop / Android packager** | §4 (`src-tauri/`) → §9 (Release Pipeline) → §10 (Troubleshooting) |
| **Security reviewer** | §8 (Security Model) → §6 (RTDB Rules) → [SECURITY.md](../SECURITY.md) → [LICENSES.md](LICENSES.md) |

---

## 2. System Architecture

### 2.1 High-Level Component Map

```mermaid
flowchart TB
    subgraph Engine["engine/ — Pure Rust Workspace"]
        CORE["vyuha-core\nBitboards, Fancy Magic,\nZobrist, Perft"]
        SEARCH["vyuha-search\nPVS, TT, SEE, LMR,\nHCE + NNUE, Trace"]
        UCI["vyuha-uci\nNative CLI / UCI /\nBench / Datagen"]
        WASM["vyuha-wasm\nwasm-bindgen\nSIMD128 (125 KB)"]
        CORE --> SEARCH
        SEARCH --> UCI
        SEARCH --> WASM
    end

    subgraph Native["src-tauri/ — Tauri v2 Shell"]
        ENG_RS["engine.rs\nDedicated OS Thread +\nAtomic Cancellation"]
        AUTH_RS["auth.rs\n127.0.0.1:0 Loopback\nOAuth HTTP Server"]
        LIB_RS["lib.rs\nopener + deep-link plugins"]
        SEARCH --> ENG_RS
        ENG_RS --> LIB_RS
        AUTH_RS --> LIB_RS
    end

    subgraph Client["web/ — Next.js 16 Static Export (web/out/)"]
        EC["EngineClient\n(src/engine/client.ts)"]
        UI["VyuhaApp, ChessBoard,\nMoveFlightOverlay, ProfileView"]
        COACH["Coach Mode\ncommentary + coachVoice + TTS Worker"]
        FB_CLIENT["onlineService / socialService /\nhistoryService / firebase.ts"]
        UI --> EC
        UI --> COACH
        UI --> FB_CLIENT
    end

    subgraph Cloud["Firebase Spark ($0/mo)"]
        HOST["Hosting\nauth-bridge.html + web/out"]
        AUTH["Firebase Auth\nGoogle OAuth"]
        RTDB["Realtime Database\ndatabase.rules.json"]
    end

    WASM -->|"Browser: Web Worker"| EC
    LIB_RS <-->|"Desktop / Android: invoke + vyuha-engine events"| EC
    FB_CLIENT <--> RTDB
    FB_CLIENT <--> AUTH
    AUTH_RS <-->|"System Browser"| HOST
    HOST --> AUTH
```

### 2.2 Dual-Backend Engine Sequence (Native IPC vs. WASM)

The UI never imports `vyuha-wasm` or Tauri commands directly in components. Instead, `web/src/engine/client.ts` exposes a single `EngineClient` interface (`postMessage`, `onmessage`, `onerror`, `terminate`) mirroring the standard Web Worker contract:

```mermaid
sequenceDiagram
    participant UI as VyuhaApp.tsx
    participant EC as EngineClient
    participant T as Tauri engine.rs (native thread)
    participant W as engine-worker.js (WASM)

    UI->>EC: postMessage({ type: "go", reqId, fen, moves, ... })
    alt Running inside Tauri v2 (macOS/Win/Linux/Android)
        EC->>T: invoke("engine_go", { req })
        loop Depth 1..maxDepth
            T-->>EC: emit("vyuha-engine", { type: "info", ... })
            EC-->>UI: onmessage(info)
        end
        T-->>EC: emit("vyuha-engine", { type: "bestmove", ... })
        EC-->>UI: onmessage(bestmove)
    else Running in Web Browser
        EC->>W: worker.postMessage({ type: "go", ... })
        W-->>EC: postMessage({ type: "info" / "bestmove" })
        EC-->>UI: onmessage(...)
    end
```

### 2.3 Cross-Platform Google Auth Sequence

Embedded WebViews (`WKWebView`, `WebView2`, `WebKitGTK`, Android WebView) are blocked by Google OAuth (`disallowed_useragent`). Vyuha solves this cleanly without a paid backend server:

```mermaid
sequenceDiagram
    participant App as Vyuha Desktop / Android
    participant Rust as auth.rs (127.0.0.1:0)
    participant Browser as System Browser
    participant Bridge as auth-bridge.html (Firebase Hosting)
    participant FB as Firebase Auth

    alt Desktop (macOS / Windows / Linux)
        App->>Rust: invoke("auth_start_loopback", { expectedState })
        Rust-->>App: http://127.0.0.1:<port>/callback
        App->>Browser: openUrl(bridgeUrl + callback + state)
        Browser->>Bridge: User clicks "Continue with Google"
        Bridge->>FB: signInWithPopup (allowed in real browser)
        FB-->>Bridge: Google idToken + accessToken
        Bridge->>Rust: GET /callback?state=...&idToken=...
        Rust-->>Browser: Styled confirmation page ("You're signed in")
        Rust->>App: focus_main_window() + return tokens
    else Android
        App->>Browser: openUrl(bridgeUrl + callback=vyuha://auth)
        Bridge->>FB: signInWithPopup
        Bridge-->>App: vyuha://auth?state=...&idToken=...
    end
    App->>FB: signInWithCredential(GoogleAuthProvider.credential(idToken, accessToken))
```

---

## 3. Chess Engine Workspace (`engine/`)

The Cargo workspace in `engine/Cargo.toml` contains four crates under edition 2021 with **release profile** `opt-level = 3`, `lto = "fat"`, `codegen-units = 1`:

### 3.1 `vyuha-core` — Representation &amp; Move Generation
- **External dependencies:** **None** (`[dependencies]` is empty).
- **Board representation:** Bitboards (`a1 = 0 .. h8 = 63`) paired with a `[Option<Piece>; 64]` mailbox for O(1) piece-on-square queries.
- **Slider attacks:** **Fancy magic bitboards** (portable across Apple Silicon ARM64, x86 without BMI2, Android, and WASM — see [ADR-003](ADR.md)).
- **State &amp; undo:** Packed 16-bit `Move`, fixed-size stack `MoveList` (zero heap allocation in search), irreversible `StateInfo` stack, deterministic Zobrist hashing (`SplitMix64`).
- **Rule completeness:** Castling, en passant, promotions, threefold/twofold repetition checks, 50-move rule (with checkmate priority), and insufficient material draws.

### 3.2 `vyuha-search` — Search, Eval, Bots &amp; Explanations
- **External dependencies:** `vyuha-core` only (optional `nnue` Cargo feature).
- **Search algorithm:** Iterative deepening Principal Variation Search (PVS) with Transposition Table (TT), Static Exchange Evaluation (SEE), aspiration windows, Null Move Pruning (NMP), Reverse Futility Pruning (RFP), razoring, Internal Iterative Reduction (IIR), futility pruning, Late Move Pruning (LMP), and Late Move Reductions (LMR).
- **Dual evaluation ([ADR-004](ADR.md)):**
  - **Tapered HCE (`evaluate_breakdown`):** Computes `phase`, `material`, `pst`, `passed_pawns`, `pawn_structure`, `bishop_pair`, `rook_files`, `mobility`, `king_safety`, and `tempo_white`. Runs in **`81.6 ns/call`** and is permanently retained for explainability even when NNUE weights are loaded.
  - **NNUE feature hook:** Optional `(768 → 256) × 2 → 1` SCReLU architecture (`QA=255, QB=64, SCALE=400`).
- **Human-style strength limiting (`search_with_strength`):** Driven by `StrengthKnobs` (`max_depth`, `max_nodes`, `eval_noise_cp`, `multipv_count`, `softmax_temp_cp`, `rng_seed`, `mistake_elo`) so lower-Elo bots play plausible human mistakes instead of random blunders.
- **Explainable reasoning (`generate_trace`):** Returns a JSON-serializable `ReasoningTrace`.
  > **Important contract:** `generate_trace(searcher, board, move_uci, depth)` sets `trace.best_move = move_uci` and `trace.score = score(move_uci)`. The engine's actual top candidate move is always **`trace.top_lines[0]`** (sorted descending). The mate score sentinel is **`±29000`** (`MATE_THRESHOLD`).

### 3.3 `vyuha-uci` — Native CLI, Bench &amp; Datagen
- Implements standard UCI commands for external GUIs, `fastchess` SPRT runs, and Stockfish gauntlets.
- Provides deterministic `bench 8` for regression checks and multi-threaded `datagen` emitting 32-byte `bulletformat` binary records.

### 3.4 `vyuha-wasm` — Browser Interface
- Exposes `VyuhaEngine` via `wasm-bindgen` with `set_position`, `legal_moves_json`, `game_status`, `search_step`, `search_limited`, `explain_move`, and `eval_breakdown_json`.
- Built single-threaded with `RUSTFLAGS="-C target-feature=+simd128"` so static hosts require **zero COOP/COEP headers** ([ADR-005](ADR.md)).

---

## 4. Native Shell (`src-tauri/`)

`src-tauri/Cargo.toml` directly embeds `vyuha-core` and `vyuha-search` via relative path dependencies — no WASM interpreter, no sidecar process, and full native machine-code speed.

| File | Responsibility |
|---|---|
| `src-tauri/src/lib.rs` | Registers `tauri-plugin-opener`, `tauri-plugin-deep-link`, manages `EngineState` and `AuthState`, and exposes all IPC commands. |
| `src-tauri/src/engine.rs` | Spawns a dedicated `8 MB`-stack worker thread (`"vyuha-engine"`) communicating via `std::sync::mpsc::Sender<EngineCmd>` and `Arc<AtomicBool>` / `Arc<AtomicU64>` cancellation flags. Uses `32 MB` TT on desktop and `16 MB` on mobile. |
| `src-tauri/src/auth.rs` | Desktop-only (`#[cfg(not(mobile))]`) ephemeral HTTP loopback listener (`127.0.0.1:0`) with single-use CSRF `state`, `32 KB` read buffer, `/favicon.ico` ignoring, 180s timeout, styled confirmation HTML, and automatic `focus_main_window()`. |
| `src-tauri/tauri.conf.json` | App ID `com.vyuha.chess`, `frontendDist: "../web/out"`, `beforeBuildCommand: "npm run build"`, deep-link scheme `vyuha://`, strict CSP, and platform bundle settings. |
| `src-tauri/capabilities/default.json` | Minimal permissions: `core:default`, `opener:default`, `deep-link:default`. |

---

## 5. Frontend Application (`web/`)

Built with **Next.js 16.5.3**, **React 19.3.1**, **TypeScript 5**, and **Tailwind CSS 4.3.3** configured as a **100% static export** (`output: "export"`, `images: { unoptimized: true }`).

### 5.1 Key Subsystems
- **Engine transport (`web/src/engine/client.ts`):** Detects Tauri via `'__TAURI_INTERNALS__' in window`; initializes `listen("vyuha-engine")` before invoking `engine_init` so early `ready` events are never missed.
- **Board &amp; motion (`ChessBoard.tsx`, `MoveFlightOverlay.tsx`):** Custom zero-dependency SVG board (excluding GPL-3.0 `chessground`), pointer drag/cancel handling, premoves, right-click arrows with scoped `useId()` SVG markers, top-layer `z-[60]` `requestAnimationFrame` piece flights with rounded 90° L-arcs for knights, and 7 procedural CSS/SVG board finishes (`clean`, `wood`, `marble`, `glass`, `linen`, `carbon`, `stone`, `parchment`).
- **48 playable bots &amp; Coach Mode (`PlayBotsPanel.tsx`, `PlayCoachPanel.tsx`, `coaches.ts`, `coachCommentary.ts`, `coachVoice.ts`):**
  - 40 Elo-ladder bots + 8 classical pre-1962 World Champions (*Capablanca, Alekhine, Lasker, Morphy, Nimzowitsch, Steinitz, Rubinstein, Vera Menchik*).
  - Live blunder/mistake grading compares user play against `beforeTrace.topLines[0]`, pauses with **Take Back / Show Better / Keep Playing**, and speaks concise commentary using ranked OS Enhanced/Natural voices (or optional lazy off-thread Kokoro-82M `q8` neural TTS in `web/public/workers/tts-worker.js`).
- **Responsive Desktop &amp; Mobile Shell (`NavRail.tsx`, `VyuhaApp.tsx`, `ProfileView.tsx`):**
  - Desktop (`lg:`): persistent left navigation rail + board + right analysis/picker panel.
  - Mobile (`< lg`): safe-area `h-14` header, 5-tab bottom navigation bar (`Play`, `Bots`, `Coach`, `Online`, `Profile`), popovers anchored above the bottom bar, always-visible game action strip, stacked mobile Game History cards (`sm:hidden`), and `100dvh`-safe scrollable modals.
- **Accessibility:** Consistent jade `:focus-visible` rings, keyboard/pointer `EvalChart` scrubber (`role="slider"`), `role="meter"` on `EvalBar`, and ARIA `tablist`/`tab`/`switch` semantics.

---

## 6. Data Models &amp; Firebase Backend

All cloud features run on **Firebase Spark (`$0/month`)**. See the full node-by-node schema in [FIREBASE_RTDB_SCHEMA.md](FIREBASE_RTDB_SCHEMA.md).

| RTDB Path | Purpose | Key Integrity Mechanism |
|---|---|---|
| `users/$uid` | Profile, ratings, `settledGames/$gameId` | Transactional exactly-once Elo settlement |
| `userDirectory/$handle` | Public handle/rating index for friend search | Atomic handle swaps; no full `/users` scan |
| `matchmaking/$tcKey/$uid` | Quick Match queue | `onDisconnect().remove()` before `set()`; `applyLocally: false` tx on `matchedGameId` |
| `games/$gameId` | Live multiplayer room &amp; moves | Finished/aborted games lock writes to rematch fields only |
| `invites/$code` | Single-use challenge links | Non-creator `open → claimed` keeps metadata immutable |
| `dmThreads`, `dmMessages`, `userInbox` | Direct messages &amp; unread counts | Atomic multi-path `update()` + `increment(1)`; exact `_`-delimited UID boundary rules |
| `userGames/$uid`, `botMastery/$uid` | Unified bot + online history &amp; stars | `runTransaction` omitting `undefined` fields |

---

## 7. Performance Characteristics &amp; Benchmarks

| Component | Measurement | Notes |
|---|---|---|
| `vyuha-core` perft | `123.9M` nodes in **`0.354s`** (`~350M NPS`) | Apple M2, `startpos perft(5)+perft(6)` |
| `vyuha-search` `bench 8` | `1.29M` nodes in **`265 ms`** (`4.89M NPS`) | Apple M2 release build |
| `eval::hce` | **`81.6 ns/call`** | Exact mirror symmetry across 120+ positions |
| Pre-NNUE strength | **`~2738 Elo` est.** | `8–0` vs SF `1320`, `5–1` vs SF `2000`, `7–1` vs SF `2400` |
| `vyuha-wasm` binary | **`125 KB`** | Single-threaded SIMD128 |
| Native macOS bundle | `Vyuha.app` **`7.77 MiB`**, `.dmg` **`5.33 MiB`** | `opt-level = 3`, `lto = "thin"`, `strip = "symbols"` |
| Native Android APK | **`7.9 MiB`** (`arm64-v8a` `.so` = `6.3 MiB`) | Compiled via NDK `27.1.12297006` |
| Self-play datagen | **`9,973` quiet pos/s** | 4 M2 Air threads, 32-byte records |

---

## 8. Security Model &amp; IP Compliance

- **Firebase RTDB rules (`database.rules.json`):** Zero `.contains(auth.uid)` substring checks; immutable invite metadata on claim; finished games locked except rematch fields; all queries indexed.
- **OAuth safety:** Desktop loopback binds strictly to `127.0.0.1:0` with a 128-bit single-use CSRF `state`. `auth-bridge.html` strictly allowlists `^http://127\.0\.0\.1:\d{1,5}/callback$` and `vyuha://auth`.
- **Tauri hardening:** Minimal scoped capabilities + explicit CSP restricting connections to Firebase endpoints, jsDelivr/HuggingFace (optional neural TTS), and Tauri IPC.
- **IP &amp; License hygiene:** `GPL-3.0-or-later` first-party code; GPL-3.0-compatible third-party dependencies only; zero AGPL/CC-BY-NC/proprietary assets; zero living-GM NIL/trademark usage (historical pre-1962 World Champions only). Full registry: [LICENSES.md](LICENSES.md).

---

## 9. Build, Deployment &amp; Release Pipeline

| Workflow | Trigger | Actions |
|---|---|---|
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | Push / PR to `main` | `engine` tests, `web` type-check + lint + static export, `src-tauri` `cargo check --locked` |
| [`.github/workflows/tauri-release.yml`](../.github/workflows/tauri-release.yml) | Tag `v*` or manual dispatch | Builds macOS (`arm64` + `x64` `.dmg`), Windows (`.exe` + `.msi`), Linux (`.AppImage` + `.deb` + `.rpm`), Android (`.apk` + `.aab`, optional signing), uploads artifacts, and publishes one draft GitHub Release |

**Local Firebase Hosting &amp; Rules deploy:**
```bash
npx firebase-tools deploy --only hosting,database --project vyuha-fd566
```

---

## 10. Troubleshooting &amp; Common Pitfalls

| Symptom | Cause | Fix |
|---|---|---|
| `Site Not Found` during Tauri Google Sign-In | Firebase Hosting not deployed yet | Run `npx firebase-tools deploy --only hosting --project vyuha-fd566` |
| `beforeBuildCommand` fails with `web/web/package.json` | Command in `tauri.conf.json` prefixed with `--prefix web` | Keep `beforeBuildCommand: "npm run build"` (Tauri runs it inside `web/`) |
| `gradle-9.9.2-bin.zip` 10s socket timeout | Default Gradle wrapper timeout on slower networks | Pre-download zip into `~/.gradle/wrapper/dists/gradle-9.9.2-bin/<hash>/` or retry |
| Android APK fails to install ("App not installed") | Release APK is unsigned without keystore secrets | Build debug APK (`--debug --apk`) or sign with `apksigner` / CI keystore secrets |
| `runTransaction` aborts silently on unsubscribed RTDB path | Local cache sees `cur === null` and cancels | Pass `{ applyLocally: false }` when transacting on child nodes like `matchedGameId` |
| Coach never flags blunders | Comparing played move to `trace.bestMove` | Always compare against `beforeTrace.topLines[0]` |

---

## 11. Glossary

- **Fancy Magic Bitboard:** Compact lookup table mapping slider occupancy bits to legal attack masks without x86 `PEXT`.
- **HCE (Hand-Crafted Evaluation):** Classical tapered piece-square + structural chess evaluation kept permanently for move explanations.
- **NNUE:** Efficiently Updatable Neural Network evaluated incrementally on make/unmake.
- **PVS (Principal Variation Search):** Alpha-beta optimization searching non-PV moves with a zero-width null window first.
- **SPRT:** Sequential Probability Ratio Test (`fastchess`) validating Elo gain/regression with bounded Type I/II error.
- **Loopback OAuth:** Desktop sign-in pattern spinning up a temporary `127.0.0.1` HTTP listener so the real system browser handles OAuth safely.
