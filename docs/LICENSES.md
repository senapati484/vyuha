# Licenses & Attribution Registry

Every code dependency, external tool, opening book, piece set, and sound asset must be logged here with its license before inclusion. **No GPL dependencies or chess.com assets are permitted.**

## First-Party Code
| Component | License | Notes |
|---|---|---|
| `engine/` (`vyuha-core`, `vyuha-search`, `vyuha-uci`, `vyuha-wasm`) | MIT | Written from scratch from ChessProgramming Wiki descriptions |
| `web/` | MIT | Original Next.js web application |
| `tools/` | MIT | SPRT, gauntlet, calibration, and datagen orchestration scripts |
| Original NNUE weights (Phase 7) | MIT | Trained from random weights on self-generated games |

## Planned Web Dependencies (to be added in Phase 5 / Phase 9)
| Package / Asset | License | Status |
|---|---|---|
| `next`, `react`, `react-dom` | MIT | Installed in Phase 0 |
| `tailwindcss` | MIT | Installed in Phase 0 |
| `chess.js` v1+ | BSD-2-Clause | Planned (Phase 5) |
| `react-chessboard` v5+ | MIT | Planned (Phase 5) |
| `lichess-org/chess-openings` (`a.tsv`–`e.tsv`) | CC0-1.0 (Public Domain) | Planned (Phase 9) |
| Piece SVGs (`web/public/pieces/`) | Original / MIT | Planned (Phase 5) — zero chess.com art |
| Sound effects (`web/public/sounds/`) | Original / CC0 | Planned (Phase 5) — log exact source on import |

## Excluded Libraries
| Package | License | Reason Excluded |
|---|---|---|
| `chessground` | GPL-3.0 | Copyleft would affect web app licensing |

## External Dev / Testing Tools (Not Bundled)
| Tool | License | Purpose |
|---|---|---|
| `stockfish` | GPL-3.0 | External opponent only for `fastchess` calibration & smoke tests (never linked or copied) |
| `fastchess` | MIT | CLI match runner and SPRT statistical tester |
| `jw1912/bullet` | MIT | External NNUE trainer CLI/library (never bundled into engine binary) |
| `wasm-pack` / `wasm-bindgen` | MIT / Apache-2.0 | Build tooling for `vyuha-wasm` |
