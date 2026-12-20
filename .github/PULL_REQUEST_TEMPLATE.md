## Summary
<!-- What changed and why? Link any related issues. -->

## Area(s) Changed
- [ ] `engine/` (`vyuha-core` / `vyuha-search` / `vyuha-uci` / `vyuha-wasm`)
- [ ] `src-tauri/` (native desktop/Android shell)
- [ ] `web/` (UI, Coach, multiplayer, static export)
- [ ] `database.rules.json` / Firebase Hosting
- [ ] `.github/workflows/` / build tooling
- [ ] `docs/`

## Verification Checklist
- [ ] `cd engine && cargo test --workspace --quiet` (if `engine/` touched)
- [ ] `cd web && npx tsc --noEmit && npm run lint && npm run build` (if `web/` touched)
- [ ] `cd src-tauri && cargo check --locked` (if `src-tauri/` touched)
- [ ] No GPL/AGPL/CC-BY-NC dependencies or proprietary assets added; new assets logged in `docs/LICENSES.md`
- [ ] Responsive behavior checked on mobile (`360px`) and desktop (`1280px+`) for UI changes

## Screenshots / Benchmarks (if applicable)
<!-- Paste SPRT/bench output for engine PRs or before/after screenshots for UI PRs. -->
