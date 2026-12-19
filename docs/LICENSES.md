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
| `chess.js` v1+ | BSD-2-Clause | Installed (Phase 5) |
| `lucide-react` | ISC | Installed (Phase 5) — UI icons |
| `react-chessboard` v5+ | MIT | Not used — replaced with custom zero-dep SVG board (`ChessBoard.tsx`) |
| `lichess-org/chess-openings` (`a.tsv`–`e.tsv` subset) | CC0-1.0 (Public Domain) | Included in `web/src/lib/openings.ts` (Phase 9) |
| Piece SVGs (`web/src/components/pieces.tsx`) | Original / MIT | Built (Phase 5) — `chaturanga` (Vyuha), `ivory` (Studio), `gilded` (Bronze), zero chess.com art |
| `web/public/pieces/chessnut/` (`chessnut`) | Apache 2.0 | Alexis Luengas (`LexLuengas/chessnut-pieces`, fetched via `lichess-org/lila`) |
| `web/public/pieces/meridian/` (`meridian_shaded`) | CC0 1.0 (Public Domain) | Martin Sedlák (`kmar/chess_svg_piece_sets`) |
| `web/public/pieces/fantasy/` (`fantasy`) | MIT | Maurizio Monge (`maurimo/chess-art`, fetched via `lichess-org/lila`) |
| `web/public/pieces/spatial/` (`spatial`) | MIT | Maurizio Monge (`maurimo/chess-art`, fetched via `lichess-org/lila`) |
| `web/public/pieces/celtic/` (`celtic`) | MIT | Maurizio Monge (`maurimo/chess-art`, fetched via `lichess-org/lila`) |
| `web/public/pieces/livius/` (`livius`) | CC0 1.0 (Public Domain) | Martin Sedlák (`kmar/chess_svg_piece_sets`) |
| `web/public/pieces/rhosgfx/` (`rhosgfx`) | CC0 1.0 (Public Domain) | RhosGFX (fetched via `lichess-org/lila`) |
| `web/public/avatars/*.webp` | Original / First-party | Generated specifically for Vyuha using Gemini |
| Procedural board finishes (`globals.css`) | Original / MIT | Pure CSS / inline SVG noise gradients (`wood`, `marble`, `glass`) |
| Sound effects (`web/src/lib/sounds.ts`) | Original / MIT | Built (Phase 5) — Web Audio API synthesized tones, zero external files |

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
