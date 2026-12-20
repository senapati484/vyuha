# Vyuha — Project State

> Read this file first in every session. Update it last before committing.

## Current Status
- **Completed Phase:** ALL PHASES 0–9 COMPLETE + UI/UX & Motion Overhaul (Phase 7 NNUE training run optional/ready to execute)
- **Next Phase:** Optional — run 10M+ datagen + `bullet --features metal` + tighter `--games 200` ladder calibration + Vercel/GitHub Releases deployment

## Repository Layout
```text
Vyuha/
├── engine/
│   ├── Cargo.toml                  # Rust workspace (edition 2021, MIT, release fat LTO)
│   └── crates/
│       ├── vyuha-core/             # Bitboards, fancy magic movegen, Zobrist, perft (Phase 1 DONE)
│       ├── vyuha-search/           # PVS, TT, SEE, LMR, pruning, tapered HCE + EvalBreakdown (Phases 2–3 DONE)
│       ├── vyuha-uci/              # Threaded UCI protocol, options, bench CLI (Phase 4 DONE)
│       └── vyuha-wasm/             # cdylib + rlib, single-threaded chunked SIMD128 WASM (Phase 5 DONE)
├── web/                            # Next.js 16.5.3, React 19.3.1, Tailwind 4.3.3, chess.js, custom SVG board (Phase 5 DONE)
├── tools/
│   ├── calibrate.py                # Two-tier fastchess calibration -> docs/ladder.json & docs/LADDER.md
│   ├── parity_test.mjs             # 50-game chess.js vs vyuha-wasm legality parity check
│   ├── sprt.sh                     # fastchess SPRT runner (default: tc=10+0.1, concurrency=4)
│   ├── gauntlet.sh                 # Stockfish UCI_Elo gauntlet runner (1320+)
│   ├── openings_mini.epd           # 20 balanced classical starter openings
│   ├── datagen/                    # Output dir for binary bulletformat shards (gitignored)
│   └── train/                      # Ready-to-run bullet trainer crate (--features metal / cuda)
├── docs/
│   ├── ADR.md                      # Architectural Decision Records (ADR-001 to ADR-009)
│   ├── LICENSES.md                 # Dependency & asset license registry
│   ├── LADDER.md                   # Generated 16-bot calibration summary & methodology
│   ├── ladder.json                 # Machine-generated bot Elo -> knob table (copied to web/src/data/)
│   └── reference/                  # Archived original .md & .html playbooks
├── Makefile                        # test, test-release, build, perft, bench, wasm, web, web-build, check, clean
├── LICENSE                         # MIT
├── README.md
└── STATE.md
```

## Key Verified Commands
- `make test` — runs `cargo test --workspace` (4 crates)
- `make build` — builds `engine/target/release/vyuha`
- `make bench` — runs deterministic fixed-depth `vyuha bench 8` (20 positions)
- `make web` — starts Next.js dev server (`npm run dev` in `web/`)
- `make web-build` — builds production Next.js bundle (`npm run build` in `web/`)
- `make check` — runs Rust tests + `npm run lint` in `web/`

## Host Baseline
- Apple M2 (`arm64`), 8 cores (4P + 4E, fanless Air), 8 GiB RAM, ~29 GiB free disk
- Installed: `rustc 1.98.0`, `cargo`, `node v24.19.0`, `npm`, `git`, `python3`, `Homebrew 7.0.18`, `stockfish 19`, `fastchess alpha 1.8.3` (`tools/bin/fastchess`), `wasm32-unknown-unknown`, `wasm-pack 0.15.2`

## Locked Decisions (Summary — see `docs/ADR.md`)
- Standard FIDE chess; MIT license; zero GPL deps or chess.com assets
- Portable fancy magic bitboards (no BMI2/`PEXT`) + deterministic seeded Zobrist keys
- Dual evaluation: keep Phase 3 tapered HCE (`EvalBreakdown`) permanently alongside Phase 7 NNUE (`(768->256)x2->1`, SCReLU, `QA=255, QB=64, SCALE=400`)
- Single-threaded chunked WASM (`simd128`) in a Web Worker
- Two-tier Elo calibration: Stockfish `UCI_Elo` for `>= 1320`, internal anchors for `< 1320`
- Hardware-aware datagen: pilot 10–20M binary positions before scaling to 100M+

## Phase 1 Verified Benchmarks & Tests
- `cargo test -p vyuha-core --release` — 8/8 perft tests + 8/8 rules tests PASS (0 warnings)
- `cargo test --workspace` (debug, full Zobrist `debug_assert_eq!`) — ALL PASS
- `startpos perft(5) + perft(6)` (`123,925,933` nodes) in **`0.354s`** release (~350M NPS on Apple M2, target `< 10s`)
- Perft suites verified: startpos 0–6, Kiwipete 1–4, CPW Positions 3–6, Promotion Stress Position 7 (`n1n5/PPPk4/...`)

## Phase 2 Verified Benchmarks & Tests (Progression)
- 2.1 Negamax + alpha-beta + material: `bench 4` = `1,588,477` nodes (`319 ms`, `4.98M NPS`)
- 2.2 Iterative deepening + TimeManager + PV table: `bench 4` = `1,749,016` nodes (`344 ms`, `5.08M NPS`)
- 2.3 SEE + QSearch (un-ordered): `bench 4` = `531,732,552` nodes (`38.1 s`, `13.94M NPS`)
- 2.4 TT + Staged move ordering (MVV-LVA, SEE, killers, history): `bench 4` = `180,045` nodes; `bench 6` = `5,033,775` nodes (`654 ms`)
- 2.5 PVS: `bench 6` = `3,203,904` nodes (`316 ms`, `10.14M NPS`)
- 2.6 Aspiration, check ext, NMP, RFP, razoring (d1), IIR (!is_pv), futility, LMP, LMR: **`bench 6` = `145,199` nodes (`21 ms`)**, **`bench 8` = `789,355` nodes (`90 ms`, `8.77M NPS`)**
- Tests: 20/20 mate-in-2 puzzles pass, checkmate-over-50-move passes, deterministic `bench` passes, 3 SEE tests pass, TT mate-normalization test passes (0 warnings).

## Phase 3 Verified Benchmarks & Tests
- Tapered HCE (`eval/hce.rs`) with `const TRACK: bool` generic sharing exact math with `EvalBreakdown` (material, PST, passed pawns + king proximity, pawn structure, bishop pair, rook files/7th, safe mobility, king safety shield/open files/attack zone, tempo).
- Symmetry test: **120+ diverse positions** exact color+rank mirror match across `evaluate()` and EVERY `EvalBreakdown` field.
- Speed test: `600,000` eval calls in `48.95 ms` (**`81.6 ns/call`**, target `< 1,000 ns/call`).
- `vyuha bench 8` (with full HCE): **`1,294,928` nodes**, **`265 ms`**, **`4.89M NPS`**.
- All unit & tactics tests pass (0 warnings).

## Phase 4 Verified Matches & Tests
- Live piped UCI check: `depth 11 / seldepth 22` in `84 ms` (`3.78M NPS`), `stop` latency **`0.15 ms`**.
- **Vyuha vs Stockfish 19 (`UCI_Elo=1320`, `2+0.05`):** **`8–0–0` (`100.00%`)**, 0 illegal moves, 0 crashes.
- **Vyuha vs Stockfish 19 (`UCI_Elo=2000`, `2+0.05`):** **`5–1–0` (`83.33%`, `+279.6 Elo`, `99.28% LOS`)**, 0 illegal moves, 0 crashes.
- `tools/sprt.sh` verified with `fastchess` printing real `LLR` verdict (`20` games at `1+0.02`, `LLR: -0.24 (-2.94, 2.94)`).
- Time-control polish after ultra-bullet check: `Move Overhead` default raised to `20 ms`, hard limit tightened (`2x base`, `3/4 usable`), polling tightened to every `512` nodes.

## Phase 5 Verified Checks
- `vyuha-wasm` (`RUSTFLAGS="-C target-feature=+simd128" wasm-pack build --target web --release`): **`vyuha_wasm_bg.wasm = 125 KB`** (single-threaded, zero COOP/COEP headers required).
- `node tools/parity_test.mjs`: **`50 random legal games (8,823 plies)` — 100% agreement** on legal move set, check, checkmate, stalemate, and threefold repetition between `chess.js` and `vyuha-wasm`.
- `vyuha-wasm` native smoke test: 2/2 pass.
- `web/` build: Next.js `16.5.3` static production build clean (`1.56s`), ESLint clean (`0` errors, `0` warnings).
- Features shipped: original geometric SVG pieces, pointer drag + click moves, legal move dots/rings, last-move & check glow, right-click arrows & square marks, promotion picker, interactive move list (`|< < > >|`), live clocks + increment, captured pieces + material diff, Hint arrow, Undo/Takeback, Flip, Draw, Resign, New Game modal, PGN/FEN copy & import, synthesized Web Audio SFX, dark/light themes, responsive mobile layout.

## Phase 6 Verified Checks
- `vyuha-search::strength`: `StrengthKnobs`, `score_root_candidates`, `sample_candidate` (Gaussian noise + MultiPV softmax sampling), `search_with_strength`.
- Exposed UCI options (`UCI_LimitStrength`, `UCI_Elo`, `SkillDepth`, `SkillNodes`, `SkillNoise`, `SkillMultiPV`, `SkillTemp`) and WASM `search_limited(...)`.
- Live `tools/calibrate.py` sweep (`8` games/bot at `1+0.02`, concurrency `4`) generated `docs/ladder.json`, `web/src/data/ladder.json`, and `docs/LADDER.md` (caught & fixed a real `per_move_nodes` starvation bug during calibration).
  - Sample measured anchors: `Arjun` (1500) = 4-4 vs `SF_1500` (**`1500 Elo`**), `Dev` (1800) = 5-3 vs `SF_1800` (**`1889 Elo`**), `Vyuha Prime` = 7-1 vs `SF_2400` (**`2738 Elo`**).
  - Re-run `python3 tools/calibrate.py --games 200 --tc 5+0.05` overnight for tighter error bars before shipping.
- Web UI: full 16-bot selector modal with avatars, accent colors, target Elo badges, style tags, and descriptions; Next.js build (`951ms`) & ESLint (`0/0`) clean; 34/34 workspace tests pass.

## Phase 7 Verified Checks
- `vyuha-search::eval::nnue`: exact `(768->256)x2->1` SCReLU network matching `jw1912/bullet` `SavedFormat` (`394,754` bytes, `QA=255, QB=64, SCALE=400`, `l1b` scaled by `QA*QB`), O(1) incremental `Accumulator`, overflow-safe `i32` SCReLU. Feature-gated via `--features vyuha-search/nnue` while permanently retaining HCE `EvalBreakdown` (ADR-004).
- All 4 NNUE unit tests pass: exact binary round-trip, incremental vs full refresh, `i32` vs `f32` reference (`<= 1 cp` diff), and mirror symmetry.
- `vyuha datagen` (multi-threaded 32-byte `bulletformat::ChessBoard` writer, quiet-only filtering, randomized openings, early win/draw adjudication) verified live on M2 Air: **`20,331` positions (`269` games, `0.62 MB`) in `2.04s` = `9,973 pos/s`** at 4 threads / 1,500 nodes (~17 min for 10M pilot!).
- `tools/train/` (`vyuha-trainer`) configured for `bullet --features metal` / `cuda` strictly from random weights (see `tools/train/README.md`).
- **Pending long compute step (optional when ready):** run 10–20M pilot datagen → `bullet --features metal` → copy `quantised.bin` to `engine/crates/vyuha-search/nnue.bin` → verify SPRT `>= +100 Elo` → re-calibrate `docs/ladder.json`.

## Phase 8 Verified Checks
- **Reasoning Trace (`vyuha-search::trace` + WASM `explain_move` + `TracePanel.tsx`):** returns top 3 lines, verified tactical threats (check, mate, back-rank check, discovered/double check, fork, pin, SEE hanging pieces), exact before/after HCE `EvalBreakdown` deltas, rule-derived plan label, and offline plain-English template summary.
- **Human-Style Mistake Model (`vyuha-search::mistake`):** masks long-range captures, knight forks, discovered checks, and back-rank checks for bots `< 1900` Elo with smooth linear taper to zero at 1900+, sanity-capped to plausible top-N moves.
- **Adaptive Mode (`web/src/lib/adaptive.ts` + `AdaptiveChart.tsx`):** 4-move EMA of player eval balance shifting effective bot Elo up to ±50/move within `±300` band, with live badge & inline SVG strength curve.
- **45/45 workspace release tests pass** (0 warnings), `make wasm` (`2.42s`), **50-game / 8,823-ply parity OK**, ESLint `0/0`, Next.js build `1.40s`.

## Phase 9 Verified Checks
- **Game Review (`web/src/lib/review.ts` + `EvalBar.tsx`):** win-probability sigmoid (`W = 50 + 50*(2/(1+exp(-0.00368208*cp))-1)`), move classification (`best/excellent/good/inaccuracy/mistake/blunder`), White/Black accuracy %, live vertical eval bar, colored move list entries, best-move emerald arrow overlay.
- **Opening Names (`web/src/lib/openings.ts`):** curated CC0-1.0 ECO opening database (`lichess-org/chess-openings` lines) displaying ECO + name live.
- **Persistence (`web/src/lib/storage.ts`):** IndexedDB auto-saving completed games with Saved Games modal (load, review, delete).
- **Accessibility & UX:** keyboard shortcuts (`ArrowLeft/Right`, `Home/End`, `f` flip), `aria-live="polite"` move/result announcements, polished `README.md` with Mermaid architecture diagram, UCI/SPRT/calibration/NNUE guides.
- **Final Verification:** ESLint `0/0`, Next.js `16.5.3` static build `1.18s`, **45/45 Rust release tests pass** (0 warnings), **50 games / 8,823 plies parity OK**.

## UI/UX & Motion Overhaul (Post-Phase 9)
- **GPU-composited Chess Motion (`ChessBoard.tsx`, `globals.css`):** persistent `translate3d` piece layer with stable piece IDs handling normal moves, castling (king + rook simultaneously), en passant & capture fading ghosts, promotion color-match glide, undo/history reverse glide, and clean resets on `>4`-piece diffs; pure React 19 state reconciliation (no refs read during render, no cascading effect `setState`). Added `4px` drag threshold, lifted dragged piece, animated legal dots/rings, SVG `pathLength={1}` arrow draw, one-shot check pulse, tactile button press feedback, and `prefers-reduced-motion` handling — zero extra animation dependencies.
- **Themes & Settings (`preferences.ts`, `SettingsPopover.tsx`):** persisted `localStorage` preferences via `useSyncExternalStore`, 3 board themes (`Jade`, `Walnut`, `Slate`), 3 animation speeds (`Normal 170ms`, `Snappy 85ms`, `Off 0ms`), coordinates toggle, sound toggle, dark/light appearance toggle, Escape & outside-click dismissal (with toggle button guard).
- **Layout & Craft (`VyuhaApp.tsx`, `EvalBar.tsx`, `TracePanel.tsx`, `AdaptiveChart.tsx`, `NewGameModal.tsx`, `SavedGamesModal.tsx`, `layout.tsx`):** `Plus Jakarta Sans` + `JetBrains Mono` via `next/font/google` (fixed CSS variable naming cycle in `@theme inline`), slim sticky header, GPU `scaleY` EvalBar visible on mobile (`w-3 sm:w-5`), 3-tab right panel (`Moves` / `Why?` / `Review`) with sliding indicator and unread trace dot, skeleton loading trace panel, `pathLength={1}` adaptive chart draw, collapsible PGN/FEN drawer, extracted `NewGameModal` & `SavedGamesModal` with backdrop/Escape close, and sticky mobile bottom thumb-zone dock with safe-area padding.
- **Verification:** Impeccable detector (`detect.mjs`) `0` findings (`[]`), ESLint `0/0`, Next.js `16.5.3` static production build `0.71s`.
- **Screenshot Audit & Functional Fixes (Safari + live game review):**
  - Fixed Game Review hanging permanently at `"Analyzing game… Ply N of N"` on stalemate/checkmate final plies (engine returns `bestMove: "0000"`; verified live via `vyuha-wasm` on both stalemate and Scholar's Mate). Handled review completion before `"0000"` guard using exact `chess.js` terminal eval and actual FEN turn, isolated review `info` messages from live engine bar, and cleared in-flight review on `stopSearch`/error/worker crash.
  - Persisted Draw, Resign, and Timeout finishes to IndexedDB; separated `gameResult` from `showResultBanner` so dismissing the overlay or loading a saved game keeps a crisp persistent result pill (`Rematch` / outcome) visible; fixed `SavedGamesModal` `onLoad` to clear stale trace/hint/review/liveInfo state safely.
  - Guarded bot-trigger `useEffect` via `adaptiveRef` so updating adaptive Elo can never double-fire `go`; formatted mate scores in `TracePanel.tsx` (`#`, `M1`, etc. instead of `+30000`); expanded `openings.ts` with common `1. e4` defenses.
  - Visual & Safari polish: widened `EvalBar` (`sm:w-8`) with compact formatting (`+50`, `½-½`, `1-0`, `0-1`, `M3`) to eliminate label clipping; added `onDark` silhouette rim contrast on captured Black pieces on dark player cards; replaced stark white `Load` button in dark mode; added `color-scheme: light/dark` + custom `role="switch"` toggle for `Adaptive strength` (replacing Safari's white native checkbox); padded `NewGameModal` bot scroll area with bottom fade cue so `ring-2` never clips; added result badges (`1-0`/`0-1`/`½-½`) in `SavedGamesModal`; moved `|< < > >|` playback nav outside `Moves` tab so it stays available in `Moves`, `Why?`, and `Review`; added clickable `EvalChart` win-probability curve and classification count pills in `Review`.
- **Typography & Craft Pass:**
  - Switched typography to **`Bricolage Grotesque`** (variable ink-trap geometric UI & display face), **`Yatra One`** (sculpted Devanagari display mark for `व्यूह`), and **`JetBrains Mono`** (tabular clocks, SAN moves, Elo, coordinates) — all self-hosted via `next/font/google`.
  - Added cohesive `--surface-elevated` token, recessed segmented controls across `NewGameModal` (`Play as` with mini King piece icons + `Time control`), `SettingsPopover` (`Move animation`), and the right sidebar tabs, reserving solid emerald strictly for the primary CTA.
  - Added bot strength tier filters (`All` / `Beginner` / `Club` / `Master`) with Elo tier dots in `NewGameModal`, subtle ambient radial arena wash + framed board bezel in `VyuhaApp`, calmer active-turn clock ring (pulsing red `< 20s`), thinking pulse dot on the engine bar, review classification dots directly inside `Moves`, and keyboard shortcut keycap hints (`H`, `U`, `F`) in the empty move state.
  - Verified: `detect.mjs` `0` findings (`[]`), ESLint `0/0`, Next.js `16.5.3` static build `2.5s`.
- **Bot Piece Movement & Flight Arc Upgrade (`ChessBoard.tsx`, `VyuhaApp.tsx`, `globals.css`, `preferences.ts`):**
  - Added natural bot reply pacing (`420ms` rapid/unlimited, `280ms` blitz, `140ms` bullet, subtracting actual search time and cancelled cleanly on `stopSearch`/unmount) so the player's piece always finishes landing before the bot lifts and glides its piece.
  - Upgraded piece glide timing (`normal 260ms`, `snappy 130ms`, `off 0ms`) with landing-beat sound sync (`190ms` / `90ms` / `0ms`).
  - Added GPU `piece-glide-lift` and higher-arc **`piece-knight-hop`** keyframes (knights visibly leap with deeper floating shadow), departure origin fade ring (`anim-depart-fade`), touchdown landing ripple (`anim-land-ring`, amber on capture), `prefers-reduced-motion` coverage, and board-flip snap guard so flipping orientation never launches all 32 pieces across the board.
  - Verified: `detect.mjs` `0` findings (`[]`), ESLint `0/0`, Next.js `16.5.3` static build `2.1s`.
- **Chess.com-Informed UI/UX Upgrade Pass (`MoveBadge.tsx`, `botDialogue.ts`, `ChessBoard.tsx`, `VyuhaApp.tsx`, `review.ts`, `sounds.ts`, `preferences.ts`, `SettingsPopover.tsx`):**
  - Researched Chess.com vs Lichess UI/UX patterns (zero third-party assets/copy) and implemented Vyuha's own distraction-free version combining Chess.com's tactile feedback with Lichess's clean zero-clutter workspace:
  - **Board-corner review badges (`MoveBadge.tsx`, `ChessBoard.tsx`, `review.ts`):** added `great`, `best`, `excellent`, `good`, `book`, `forced`, `inaccuracy`, `mistake`, and `blunder` classifications, square-tint highlights, animated corner badges on `lastMove.to`, and inline mini badges inside `Moves`.
  - **Guided Coach Review (`VyuhaApp.tsx`, `review.ts`):** added a Coach Verdict Card at the top of `Review` with plain-English `describeReviewedPly` feedback, a one-click **`Explain Why?`** button wired directly to Vyuha's Rust WASM `explain_move` tactical trace for *that reviewed ply*, **`Next moment →`** jump navigation, and a full White vs Black move-quality breakdown table.
  - **Bot Banter Speech Bubble (`botDialogue.ts`, `VyuhaApp.tsx`):** tier-specific contextual dialogue (`beginner` / `club` / `sharp` / `master`) reacting to openings, big captures, checks, castling, promotions, and game outcomes; dismissible and toggleable in Settings.
  - **Single-Move Premoves (`ChessBoard.tsx`, `VyuhaApp.tsx`):** geometric premove validation while the bot thinks, soft rose square highlights, Escape/right-click cancel, automatic legality-checked execution after the bot's glide lands, and toggle in Settings.
  - **L-Shaped Knight Arrows, Drag Ring & Acoustic Wood SFX (`ChessBoard.tsx`, `sounds.ts`):** Chess.com-style rounded 90-degree L-shaped knight arrows with modifier colors (`Shift` emerald, `Alt` sky, `Ctrl/Meta` red), inner hover ring while dragging, and filtered-noise wooden *tok/clack* synthesis via Web Audio API.
  - **Focus / Zen Mode (`VyuhaApp.tsx`):** header toggle + `Z` shortcut expanding the hero board calmly without chrome clutter.
  - Verified: `detect.mjs` `0` findings (`[]`), ESLint `0/0`, Next.js `16.5.3` static build `2.1s`.
- **Online Multiplayer — Firebase Spark Free Plan (`database.rules.json`, `firebase.json`, `docs/FIREBASE_RTDB_SCHEMA.md`, `.env.example`, `firebase.ts`, `onlineTypes.ts`, `onlineService.ts`, `AuthButton.tsx`, `OnlineLobbyModal.tsx`, `OnlineChatTab.tsx`, `SavedGamesModal.tsx`, `VyuhaApp.tsx`):**
  - Target project: `vyuha-fd566` (`https://vyuha-fd566-default-rtdb.firebaseio.com`), Spark `$0/month` free tier, Google Login (`signInWithPopup`) + flat low-bandwidth Realtime Database schema (`users`, `usernames`, `presence`, `matchmaking/<tcKey>`, `games`, `invites`, `userGames`, `leaderboard`, `chat`).
  - Strict RTDB Security Rules (`database.rules.json`): auth-gated writes, owner-only profile/leaderboard updates, pre-write turn-ownership validation on `games/$gameId/moves/$ply`, atomic single-claim `matchmaking` & `invites`, indexed queries (`.indexOn`), and `<= 240`-char append-only match chat.
  - Features wired: Google sign-in + avatar/ratings menu (`Bullet`/`Blitz`/`Rapid`, W/L/D), `onDisconnect()` online presence, `.info/serverTimeOffset` synchronized clocks, Quick Match atomic pairing, Play a Friend 6-char invite codes + `?game=CODE` auto-join URLs, live move sync + premoves + acoustic SFX, draw offer/accept/decline, resign/abort (`ply < 2`), rematch handshake, Elo rating settlement + public leaderboard, live match chat, cloud-synced saved games merged with IndexedDB, and fair-play locks (`Hint`/`Undo`/`EvalBar`/`Review` locked during active online games, unlocked automatically post-game).
  - Verified: `database.rules.json` & `firebase.json` valid JSON, `firebase` installed (`0` vulnerabilities), `detect.mjs` `0` findings (`[]`), ESLint `0/0`, Next.js `16.5.3` static build `1.47s`.
  - **User console steps remaining:** Enable Google Sign-In in Firebase Auth, publish `database.rules.json` in RTDB Rules, copy `.env.example` → `web/.env.local` with Web App `apiKey`/`messagingSenderId`/`appId`, restart `npm run dev`.
  - **Next track ready when desired:** Unique engine brand rename + search/NNUE strength upgrade (`vyuha datagen` 10–20M pilot + `bullet --features metal`).
- **Platform Architecture, Customizer, Piece Sets & Profile Dashboard (`pieces.tsx`, `preferences.ts`, `ChessBoard.tsx`, `CustomizeModal.tsx`, `ProfileModal.tsx`, `NavRail.tsx`, `PlayHubCard.tsx`, `OnlineLobbyModal.tsx`, `VyuhaApp.tsx`):**
  - Original platform upgrade inspired structurally by Play Hub / Board Customizer / Profile Dashboard while preserving Vyuha's own obsidian-slate + jade + `Bricolage Grotesque` + `Yatra One` zero-ad identity.
  - **3 Switchable Original SVG Piece Sets (`pieces.tsx`):** `Vyuha` (`chaturanga`, sculpted & gradient-shaded), `Studio` (`ivory`, crisp flat vector), and `Bronze` (`gilded`, warm metallic sheen) — 100% original MIT-licensed SVGs.
  - **6 Board Themes & Coordinate Modes (`preferences.ts`, `ChessBoard.tsx`):** added `Sandstone`, `Dusk`, and `Espresso` alongside `Jade`, `Walnut`, and `Slate`; added `coordMode` (`inside` / `outside` / `off` preserving exact board pointer geometry) and `highlightLastMove`.
  - **Live 3×3 Board & Pieces Customizer (`CustomizeModal.tsx`):** tabbed modal (`Boards` / `Pieces` / `Gameplay`) with real-time 3×3 preview reflecting theme, piece set, coordinates, and last-move tint.
  - **Slim Desktop Left Rail & Play Hub (`NavRail.tsx`, `PlayHubCard.tsx`):** persistent desktop left nav rail (`Play`, `Online`, `Bots`, `History`, `Profile`, `Customize`, `Focus`, dark/light, user pill) + tactile Play Hub cards (`Play Online`, `Play Bots`, `Adaptive Coach`, `Play a Friend`, `Game History`, `Leaderboard`) in the right panel before move 1, morphing seamlessly into `Moves / Why? / Review`.
  - **Profile & Stats Dashboard (`ProfileModal.tsx`):** Google avatar, `@handle`, Bullet/Blitz/Rapid rating cards, W/L/D streak strip, and merged cloud+local Game History table with side swatches, outcome badges, rating deltas, and one-click `Review`.
  - Verified: `detect.mjs` `0` findings (`[]`), ESLint `0/0`, Next.js `16.5.3` static build `1.75s`.
- **Social Hub, 5-Tier Play Bots, Voiceover Coach & Full Profile/Game Archives (`database.rules.json`, `docs/FIREBASE_RTDB_SCHEMA.md`, `onlineTypes.ts`, `onlineService.ts`, `socialService.ts`, `historyService.ts`, `awards.ts`, `coaches.ts`, `coachVoice.ts`, `CharacterAvatar.tsx`, `ChooseCoachModal.tsx`, `PlayCoachPanel.tsx`, `PlayBotsPanel.tsx`, `RatingTrendChart.tsx`, `EditProfileModal.tsx`, `ProfileView.tsx`, `FriendsPopover.tsx`, `MessagesPopover.tsx`, `NotificationsPopover.tsx`, `QuickMenuPopover.tsx`, `NavRail.tsx`, `PlayHubCard.tsx`, `SavedGamesModal.tsx`, `VyuhaApp.tsx`):**
  - **Social Hub (Spark Free RTDB):** `userDirectory` search by name/`@handle`, bidirectional friend requests (`Friends` | `Requests` | `Sent`), direct friend challenges with one-click **`Accept & Play`** notification cards, isolated DM threads (`dmThreads`/`dmMessages`/`userInbox` with live unread counters), unified `Notifications` bell with `"Only show unread"` toggle, and `QuickMenuPopover` (`Board & Pieces`, `Light/Dark`, `Focus Mode`, `Keyboard Shortcuts`, `Sign Out`).
  - **5-Tier Play Bots Panel:** All 16 calibrated Vyuha bots arranged in 5 collapsible tiers with deterministic original SVG portraits (`CharacterAvatar.tsx`), hero card, `1–3` star mastery crowns synced to `users/$uid/botProgress` (guest `localStorage` fallback), expandable match options, and pinned `Play As` / `Play` bar.
  - **Voiceover Coach Mode:** 6 original Vyuha coaches (`Acharya`, `Ananya`, `Kabir`, `Meera`, `Dev`, `Tara`), `Choose Your Coach` modal with audible intros, zero-cost pluggable Web Speech API voiceover engine (`coachVoice.ts`) grounded directly in Rust WASM `explain_move` summaries + tactical threats, `Casual`/`Balanced`/`Challenging` levels mapped to `StrengthConfig`, live speech bubble/`Replay`/`Mute`/`Hint`/`Retry`/`Why?`, and persisted `users/$uid/coachPrefs`.
  - **Zero-Ad Full User Profile & Split Game Archives:** Replaced `ProfileModal.tsx` with full `ProfileView.tsx` (`Overview`, `Games`, `Stats`, `Friends`, `Awards`), editable bio/country/`@handle` (`EditProfileModal.tsx`), `RatingTrendChart.tsx` progression curve, 8 unlockable milestone awards (`awards.ts`), `Bot Mastery X/48` bar, `Your theme` live swatch, and split `userGames` summary rows + `gameArchives` full replay & cached WASM Review (`0ms` instant re-open).
  - **Verified:** `database.rules.json` valid JSON, `detect.mjs` `0` findings (`[]`), ESLint `0/0`, Next.js `16.5.3` static build `902ms`.
- **Open Piece Sets, Procedural Board Finishes & Tactical Overlays (`web/public/pieces/{chessnut,meridian,fantasy}/`, `docs/LICENSES.md`, `boardOverlays.ts`, `preferences.ts`, `pieces.tsx`, `globals.css`, `ChessBoard.tsx`, `CustomizeModal.tsx`, `ProfileView.tsx`, `VyuhaApp.tsx`):**
  - **6 Switchable Piece Sets:** Added 3 verified permissive open-source SVG sets (**Chessnut** Apache 2.0 by Alexis Luengas, **Meridian 1952** CC0 1.0 by Martin Sedlák, **Fantasy** MIT by Maurizio Monge — `260 KB` total with upstream `LICENSE` files) alongside Vyuha's 3 original MIT sets (`Vyuha`, `Studio`, `Bronze`).
  - **8 Themes + 4 Procedural Material Finishes:** Added `Manuscript` (parchment/terracotta) and `Obsidian` (silver/smoked slate) themes plus zero-PNG inline-SVG CSS finishes (`Clean`, `Wood`, `Marble`, `Glass`) with matching board bezels and live `CustomizeModal` / `ProfileView` previews.
  - **Tactical Overlays & Blindfold Training (auto-locked during live online games):** Pure client-side `boardOverlays.ts` powering the **Square Control Heatmap (`M` key + hover W/B attacker pill)**, **Hover Threat & Defense Arrows** (always-on toggle or `Shift+Hover` with crimson incoming threats, amber attacks, emerald defenses), **Progressive Blindfold Mode** (`Off` / `Discs` / `Full`), and major-capture (`Q`/`R`) shockwave ripples.
  - **Verified:** `detect.mjs` `0` findings (`[]`), ESLint `0/0`, Next.js `16.5.3` static build clean.
- **Screenshot Audit & Game History Opponents Roster (`ProfileView.tsx`, `VyuhaApp.tsx`, `CharacterAvatar.tsx`, `CustomizeModal.tsx`, `ChessBoard.tsx`, `globals.css`, `socialService.ts`):**
  - **Game History (`Games` tab) upgraded with Bots & Real Players Roster:** Added a sticky 2-column `Bots & Real Players` roster (`All` | `Players` | `Bots`) listing **all 16 Vyuha bots** (`CharacterAvatar`, Elo, stars, W-D-L, one-click `Play`) and **all real players** from Firebase `userDirectory` + `friends` (`photoURL`, live green online dot, `@handle`, Rapid rating, W-D-L, one-click `Challenge`), with click-to-filter history, search box, live filter pill counts, full side avatars (matching even legacy bot/coach rows), bold `WIN`/`LOSS`/`DRAW` pills, ratings, and opening subtitles. Fixed `Joined Member` bug (`joinedAt ?? createdAt`).
  - **Fixed `PlayCoachPanel` / `PlayBotsPanel` Clipping Bug:** Pulled `PlayBotsPanel` and `PlayCoachPanel` out of the cramped inner `moveListScrollRef` container so they render cleanly at full right-panel height (`lg:h-[708px]`) without the `French Defense` banner, tab strip, or `Hint/Undo/Resign` bar colliding with them. During live Coach games, added a sleek compact horizontal Coach Voice Banner directly above `Moves | Why? | Review` so live coaching and full move history stay visible together.
  - **Light Mode & Readability Polish:** Deepened Light Mode surface separation (`--surface-canvas: #e8e4da`, `--surface-panel: #ffffff`, stronger borders); added crisp dark contours on captured white pieces in Light Mode; replaced mid-word truncated bot speech bubbles with `line-clamp-2`; mirrored `boardFinish` (`Wood`/`Marble`/`Glass`) onto all 8 theme swatches in `CustomizeModal`; gently scaled pieces when `coordMode === "inside"` so rank numbers (`8`) never collide with piece silhouettes (`Fantasy`).
  - **Clipped Button Border Sweep (`CustomizeModal.tsx`, `PlayCoachPanel.tsx`, `PlayBotsPanel.tsx`, `ChooseCoachModal.tsx`, `NewGameModal.tsx`, `ProfileView.tsx`, `VyuhaApp.tsx`):** Fixed `overflow-y-auto` scroll containers clipping outer `ring-2` / `ring-1` box-shadow borders by switching selectable cards & buttons to `ring-inset` and adding subtle scroll-container padding (`p-0.5` / `-mx-1 px-1 py-1.5`).
  - **16 Board Themes + 8 Tactile Surface Textures (`preferences.ts`, `globals.css`, `CustomizeModal.tsx`, `ChessBoard.tsx`, `VyuhaApp.tsx`):** Doubled themes from 8 to 16 (added `Club`, `Ocean`, `Coral`, `Birch`, `Emerald`, `Mahogany`, `Indigo`, `Graphite`), strengthened `Wood`/`Marble`/`Glass` visibility, and added 4 new inline-SVG/CSS textures (`Linen`, `Carbon`, `Granite`, `Parchment`) with live miniature preview swatches inside `CustomizeModal` and matching board bezels.
  - **17 Gemini Character Avatars + 10 Total Piece Sets (`web/public/avatars/*.webp`, `web/public/pieces/{spatial,celtic,livius,rhosgfx}/`, `CharacterAvatar.tsx`, `pieces.tsx`, `preferences.ts`, `docs/LICENSES.md`):** Generated 17 cohesive illustrated `192×192` WebP portraits via Gemini (`108 KB` total covering all 16 bots + coach `Acharya`; shared portraits for `Ananya`, `Kabir`, `Dev`, `Meera`, `Tara`) wired seamlessly into `CharacterAvatar.tsx` with SVG fallback. Added 4 more permissive open-source SVG piece sets (**Spatial** MIT, **Celtic** MIT, **Livius** CC0 1.0, **Rhos** CC0 1.0 — **10 piece sets total**).
  - **Atomic Friend Lifecycle & Full User ID Search (`socialService.ts`, `onlineService.ts`, `FriendsPopover.tsx`, `ProfileView.tsx`, `VyuhaApp.tsx`, `docs/FIREBASE_RTDB_SCHEMA.md`):** Fixed friend search to resolve any user via O(1) direct lookups on exact Firebase `UID` and `@handle` (with or without `@`) + `userDirectory`/`users` fallback scan; converted `sendFriendRequest`, `acceptFriendRequest`, `cancelFriendRequest`, `declineFriendRequest`, and `removeFriend` to single atomic multi-path RTDB `update()` calls (eliminating concurrent rule race conditions and handling reverse auto-accept + duplicate guards); added copyable `@handle`/`UID` chips and real permission-error surfacing; documented the full RTDB friend lifecycle diagram.
  - **40-Bot Balanced Ladder (`8` per tier) + 41 Total Gemini WebP Avatars (`web/src/data/ladder.json`, `docs/ladder.json`, `web/public/avatars/*.webp`, `CharacterAvatar.tsx`, `NavRail.tsx`, `PlayHubCard.tsx`, `ProfileView.tsx`):** Added 24 new original bots spanning 200–2740 Elo (anchored smoothly around the 16 calibrated core bots, zero orphan grid slots: exact 4×2 grids in every tier) with 24 new cohesive `192×192` Gemini WebP portraits (`41` avatars total in `268 KB`); switched bot counts and `Bot Mastery` ceiling (`120` max stars) dynamically to `LADDER_BOTS.length`.
  - **Restyled `Game History` Table (`ProfileView.tsx`):** Aligned the Overview card (`Game History (N)` header + centered `See More ›` footer) and `Games` table layout with crisp mode icon + short TC (`10 min`, `3|2`, `∞`), `h-6 w-6` rounded player avatars + white/dark square swatches + `(rating)`, stacked `1`/`0`/`½` score beside `+`/`−`/`=` badge, inline `Review` button (or stacked White/Black accuracy once reviewed), `Moves`, non-wrapping `Date`, and trailing favorite `Heart` toggle while preserving the `Bots & Real Players` roster sidebar.
  - **8 Classical World Champion Coaches, Live Move Evaluation & Natural Voiceover (`coaches.ts`, `coachOpenings.ts`, `coachStyle.ts`, `coachCommentary.ts`, `coachVoice.ts`, `tts-worker.js`, `ChooseCoachModal.tsx`, `PlayCoachPanel.tsx`, `PlayBotsPanel.tsx`, `VyuhaApp.tsx`, `TracePanel.tsx`, `CharacterAvatar.tsx`):** Replaced robotic `e2e4 (cp)` coach output and fictional coaches with **8 real historical World Champions & classical masters** (`Capablanca`, `Alekhine`, `Lasker`, `Morphy`, `Nimzowitsch`, `Steinitz`, `Rubinstein`, `Vera Menchik` — all pre-1962, zero living-GM NIL/trademark risk) featuring authentic historical opening repertoires, distinct teaching tones, `49` Gemini WebP portraits (`6` upgraded to `256×256` stylized 3D-2D cartoon caricatures with `?v=2` cache bust; `Steinitz` & `Vera Menchik` keep their existing `192×192` illustrated portraits pending image-quota reset; `acharya.webp` retained for legacy rows), and a playable `World Champions & Coaches` tier in Play Bots (`48` bots total). Includes two-tier voiceover (**Enhanced Web Speech** ranking Siri/Premium/Enhanced/Natural voices + **optional off-thread Kokoro-82M Neural HD** via `tts-worker.js` with WAV cache and chess-English SAN normalizer), real-time pre/post-move grading with pause-on-blunder **`Take Back` / `Show Better` / `Threat` / `Keep Playing`** controls, `Every move` / `Key moments` verbosity, and suppressed generic bot banter during Coach mode.
  - **Single-Use Challenge Lifecycle & Top-Layer Guided Piece Motion (`socialService.ts`, `onlineService.ts`, `NotificationsPopover.tsx`, `NavRail.tsx`, `MoveFlightOverlay.tsx`, `ChessBoard.tsx`, `globals.css`, `preferences.ts`, `VyuhaApp.tsx`):** Atomically dismisses both `challenges` and matching `notifications` entries on accept/decline, validates `invites/$code/status` live to auto-prune claimed/expired (`>24h`) single-use challenge links, deduplicates alerts & bell badge counts, blocks re-entering finished/aborted invite games, and adds `Decline` + notification `Dismiss` buttons. Added `requestAnimationFrame`-driven **`MoveFlightOverlay`** rendered strictly **on top of all board sections (`z-[60]`, `overflow-visible`, board frame `z-20`)**: pure piece motion with **no arrows or path lines** (rounded 90° L-shaped arc for knights, smooth glide for sliders/pawns/castling, lift + shadow, delayed impact capture fade, zero double-piece flicker; `normal: 460ms / 561ms knight`, `snappy: 240ms / 293ms knight`), synced landing SFX (`410ms`/`210ms`) and premove waits (`560ms`/`300ms`), plus **natural varied bot thinking delays** (`0.48–0.85s` rapid/casual, `0.28–0.50s` blitz, `0.12–0.24s` bullet; `0.42–0.65s` opening book moves).
  - **Post-Match Back Button, Complete Match History & Bot vs Player Badges (`VyuhaApp.tsx`, `onlineService.ts`, `historyService.ts`, `ProfileView.tsx`):** Added **`Back`** beside `Rematch` in the completed-match status bar and **`Home`** on the board result overlay (`handleBackToHub` stops search/voice, leaves online room safely, resets board to Play Hub). Hardened `settleMyOnlineGame` so friend & online matches always persist to `userGames`/`gameArchives` (with explicit `isBot: false` sides) even if a secondary rating/leaderboard write fails, added un-indexed fallback reads to `fetchUserGames` and `listCloudGames` so every game kind loads even without `.indexOn`, and added crisp **`Bot` / `Coach` / `Friend` / `Player`** micro-badges plus distinct mode icons & tooltips in Profile `Game History`.
  - **Full Codebase Audit & Bug-Fix Pass (`database.rules.json`, `onlineService.ts`, `socialService.ts`, `historyService.ts`, `coachCommentary.ts`, `review.ts`, `coachVoice.ts`, `tts-worker.js`, `CharacterAvatar.tsx`, `PlayBotsPanel.tsx`, `PlayCoachPanel.tsx`, `PlayHubCard.tsx`, `NewGameModal.tsx`, `NavRail.tsx`, `ChooseCoachModal.tsx`, `EditProfileModal.tsx`, `OnlineLobbyModal.tsx`, `MessagesPopover.tsx`, `FriendsPopover.tsx`, `ProfileView.tsx`, `TracePanel.tsx`, `EvalBar.tsx`, `MoveFlightOverlay.tsx`, `ChessBoard.tsx`, `VyuhaApp.tsx`):** Fixed **Quick Match** transaction aborting locally (`applyLocally: false` on `matchedGameId` + `onDisconnect` before `set` + stale queue filter), **DM `PERMISSION_DENIED`** (atomic `update()` with `increment(1)`, draft preserved on failure, live `markDmThreadRead`), **Coach blunder grading** (read `beforeTrace.topLines[0]` instead of `bestMove` + aligned `cpToWinPct` mate threshold to `29000`), **Bot Mastery cloud sync** (omitted `undefined` `bestAccuracy` via `runTransaction`), **RTDB rules** (locked finished/aborted games, immutable invite metadata on claim, exact `_`-delimited DM/inbox auth), **transient challenge-read deletion** (`isInviteOpen` returns `boolean | null` + `disposed` unsubscribe guards), **multiplayer settlement & races** (`settledGames` sentinel inside `users/$uid` tx, settle before rematch jump, transactional move/timeout/resign/draw/rematch/join), **`legend_*` avatars** (`resolveAvatarKey` + `matchBotFromName`), **unified `48` bot counts & `144` mastery ceiling**, stale modal/popover/profile state, mobile popover toggle guard, `authSeq` + listener cleanup, `stopSearch()` trace cancel, serialized `tts-worker.js` + `coachVoice.ts` `onEnd`/URL cleanup, `onPointerCancel`/dark promo/unique arrow keys, `FriendsPopover`/`TracePanel`/`MoveFlightOverlay`/`EvalBar` fixes, and dark-mode contrast.
  - **Verified:** `database.rules.json` valid JSON, `cargo test --workspace` OK, `tts-worker.js` syntax OK, `detect.mjs` `0` findings (`[]`), `tsc --noEmit` OK, ESLint `0/0`, Next.js `16.5.3` static build clean.

## Optional Next Actions (Post-v1)
- Run 10–20M pilot datagen (`vyuha datagen`) → train NNUE with `tools/train/` (`bullet --features metal`) → embed `nnue.bin` → verify SPRT `>= +100 Elo`.
- Re-run `python3 tools/calibrate.py --games 200 --tc 5+0.05` overnight for tighter Elo error bars.
- Deploy `web/` to Vercel and attach release binaries (`vyuha`) via GitHub Releases.
