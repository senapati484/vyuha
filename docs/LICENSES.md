# Licenses & Attribution Registry

Every code dependency, external tool, opening book, piece set, model weight file, and sound asset must be logged here with its license before inclusion. **No GPL/AGPL dependencies or proprietary chess-site assets are permitted.**

## First-Party Code & Weights
| Component | License | Notes |
| --- | --- | --- |
| `engine/` (`vyuha-core`, `vyuha-search`, `vyuha-uci`, `vyuha-wasm`) | MIT | Written from scratch from ChessProgramming Wiki descriptions |
| `engine/crates/vyuha-search/nnue.bin` | MIT | `(768 → 256) × 2 → 1` SCReLU weights trained strictly from random initialization on Vyuha self-play data (`bullet` Metal GPU) |
| `src-tauri/` (`vyuha-app`) | MIT | Tauri v2 shell, loopback OAuth server, native engine IPC, icons, `.dmg` & Windows installer artwork |
| `web/` | MIT | Original Next.js 16 + React 19 + Tailwind 4 application & `DESIGN.md` |
| `tools/` | MIT | SPRT, gauntlet, calibration, parity, datagen & trainer configs |

## Bundled Dependencies & Assets
| Package / Asset | License | Notes |
| --- | --- | --- |
| `next`, `react`, `react-dom`, `tailwindcss` | MIT | Web UI framework & styling |
| `chess.js` v1+ | BSD-2-Clause | Client move validation & PGN/FEN utilities |
| `lucide-react` | ISC | UI icons |
| `firebase` | Apache 2.0 | Optional Auth & Realtime Database client |
| `@tauri-apps/*` | MIT / Apache 2.0 | Cross-platform native shell APIs & plugins |
| `lichess-org/chess-openings` (`a.tsv`–`e.tsv` subset) | CC0-1.0 | Opening names & ECO codes in `web/src/lib/openings.ts` |
| `web/src/components/pieces.tsx` (`chaturanga`, `ivory`, `gilded`) | MIT (First-party) | Original vector piece sets crafted for Vyuha |
| `web/public/pieces/chessnut/` | Apache 2.0 | Alexis Luengas (`LexLuengas/chessnut-pieces`) |
| `web/public/pieces/sahne/` | MIT-0 | `BarioIsCoding/Sahne-Chess-Checkers-Pieces` |
| `web/public/pieces/meridian/` (`meridian_shaded`) | CC0-1.0 | Martin Sedlák (`kmar/chess_svg_piece_sets`) |
| `web/public/pieces/newspaper/` (`meridian`) | CC0-1.0 | Martin Sedlák (`kmar/chess_svg_piece_sets`) |
| `web/public/pieces/livius/` | CC0-1.0 | Martin Sedlák (`kmar/chess_svg_piece_sets`) |
| `web/public/pieces/rhosgfx/` | CC0-1.0 | RhosGFX (via `lichess-org/lila`) |
| `web/public/pieces/fantasy/` | MIT | Maurizio Monge (`maurimo/chess-art`) |
| `web/public/pieces/spatial/` | MIT | Maurizio Monge (`maurimo/chess-art`) |
| `web/public/pieces/celtic/` | MIT | Maurizio Monge (`maurimo/chess-art`) |
| `web/public/pieces/skulls/` | MIT | Maurizio Monge (`maurimo/chess-art`) |
| `web/public/pieces/eyes/` | MIT | Maurizio Monge (`maurimo/chess-art`) |
| `web/public/pieces/prmi/` | MIT | Maurizio Monge (`maurimo/chess-art`) |
| `web/public/pieces/freak/` | MIT | Maurizio Monge (`maurimo/chess-art`) |
| `web/public/avatars/*.webp` | First-party | Generated specifically for Vyuha |
| Procedural board finishes (`globals.css`, 14 finishes) | MIT (First-party) | Pure CSS & inline SVG noise gradients (zero external rasters) |
| Sound effects (`web/src/lib/sounds.ts`) | MIT (First-party) | Web Audio API synthesized tones |

## Excluded Assets & Libraries
| Package / Asset | License | Reason Excluded |
| --- | --- | --- |
| `chessground` | GPL-3.0 | Copyleft would affect web app licensing |
| `cburnett`, `merida`, `mono` | GPLv2+ | Copyleft piece sets |
| `pixel`, `letter`, `pirouetti` | AGPLv3+ | Copyleft piece sets |
| `cardinal`, `staunty`, `maestro`, `fresca`, `tatiana`, etc. | CC BY-NC-SA 4.0 | Non-commercial restriction |

## External Dev / Testing Tools (Not Bundled)
| Tool | License | Purpose |
| --- | --- | --- |
| `stockfish` | GPL-3.0 | External opponent only for `fastchess` calibration & smoke tests (never linked or copied) |
| `fastchess` | MIT | CLI match runner and SPRT statistical tester |
| `jw1912/bullet` | MIT | External NNUE trainer CLI/library (never bundled into engine binary) |
| `wasm-pack` / `wasm-bindgen` | MIT / Apache-2.0 | Build tooling for `vyuha-wasm` |
