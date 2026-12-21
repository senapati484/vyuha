# Contributing to Vyuha

Thank you for contributing to **Vyuha (व्यूह)**! Whether you are strengthening the Rust search, refining the Coach/UI experience, improving Tauri packaging, or adding documentation, this guide keeps everything clean, fast, and GPL-3.0-or-later compliant.

## Licensing & Asset Rules (Strictly Enforced)

- All first-party code and original assets are licensed under **`GPL-3.0-or-later`** (GNU General Public License v3.0 or later).
- **No AGPL, CC-BY-NC, or proprietary/non-commercial** libraries, engine code, opening books, piece SVGs, or audio files. Only GPL-3.0-compatible licenses (e.g., `MIT`, `MIT-0`, `CC0`, `BSD`, `ISC`, `Apache-2.0`, `CC BY 4.0`, `GPL-2.0+`, `GPL-3.0+`) are permitted.
- **No copied proprietary assets**, trademarks, or unauthorized living-player names/likenesses/voice clones (coaches use pre-1962 historical World Champions and legends).
- Log every new external dependency, piece set, or asset in [docs/LICENSES.md](docs/LICENSES.md) before opening a PR.

## Local Setup

```bash
git clone https://github.com/senapati484/vyuha.git
cd vyuha
npm --prefix web ci
cp .env.example web/.env.local   # Optional: needed only for Firebase online features
```

Offline play against bots and coaches works completely without Firebase credentials.

## Verification Checklist Before Opening a PR

Run the checks that match the area you touched:

| Area | Required Commands |
|---|---|
| **`engine/` (Rust)** | `cd engine && cargo test --workspace --quiet` |
| **`engine/` search/eval changes** | `./engine/target/release/vyuha bench 8` + SPRT via `./tools/sprt.sh` (see [docs/TESTING.md](docs/TESTING.md)) |
| **`engine/crates/vyuha-wasm`** | `make wasm && node tools/parity_test.mjs` |
| **`web/` (Next.js / UI)** | `cd web && npx tsc --noEmit && npm run lint && npm run build` |
| **`src-tauri/` (native shell)** | `cd src-tauri && cargo check --locked` |
| **`database.rules.json`** | `python3 -c 'import json; json.load(open("database.rules.json"))'` |

## Engine Contribution Guidelines

1. **Zero heap allocation in hot search paths** inside `vyuha-core` and `vyuha-search`.
2. **Preserve `eval::hce` symmetry & speed** (see [ADR-004](docs/ADR.md)): tapered HCE permanently powers `ReasoningTrace` explanations.
3. **Always verify move-generation changes** with `make perft` and `node tools/parity_test.mjs`.
4. **Never break the `ReasoningTrace` contract** (`trace.top_lines[0]` is the engine's top candidate; `trace.best_move` is the evaluated target move).

## Frontend & Tauri Guidelines

- Keep `web/` statically exportable (`output: "export"` in `web/next.config.ts`). Avoid Server Actions, dynamic SSR routes, or Node-only APIs in client code.
- Use `createEngineClient()` from `web/src/engine/client.ts` rather than constructing `new Worker(...)` directly so desktop & Android continue using native Rust IPC.
- Test responsive layouts at `360px` mobile width as well as `1280px+` desktop width, preserving safe-area insets (`env(safe-area-inset-*)`).
- Keep `src-tauri/capabilities/default.json` minimal (no wildcard permissions).

## Commit & Pull Request Conventions

Use Conventional Commits:
- `feat:` new feature
- `fix:` bug fix
- `perf:` measurable search/eval/UI speedup (include before/after numbers)
- `docs:` documentation updates
- `ci:` GitHub Actions or build script changes
- `refactor:` code reorganization with no behavior change

Fill out the PR template completely and attach screenshots or screen recordings for UI changes.
