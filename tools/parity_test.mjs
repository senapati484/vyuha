// 50-game legality & status parity test between chess.js and vyuha-wasm.
// Run from repo root: node tools/parity_test.mjs

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const require = createRequire(import.meta.url);
const { Chess } = require(path.join(repoRoot, "web/node_modules/chess.js"));

const wasmJsUrl = "file://" + path.join(repoRoot, "web/public/wasm/vyuha_wasm.js");
const wasmBytes = fs.readFileSync(path.join(repoRoot, "web/public/wasm/vyuha_wasm_bg.wasm"));
const { default: initWasm, VyuhaEngine } = await import(wasmJsUrl);

await initWasm({ module_or_path: wasmBytes });

const engine = new VyuhaEngine(4);

// Deterministic PRNG for reproducible parity verification.
let seed = 0x5659_5548_4150_4152n;
function nextRand() {
  seed = (seed + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
  let z = seed;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
  return Number((z ^ (z >> 31n)) & 0xffffffffn);
}

const GAMES = 50;
const MAX_PLIES = 180;
let totalPlies = 0;

for (let g = 0; g < GAMES; g++) {
  const chess = new Chess();
  const uciHistory = [];
  engine.new_game();

  for (let ply = 0; ply < MAX_PLIES; ply++) {
    totalPlies += 1;
    engine.set_position("startpos", JSON.stringify(uciHistory));

    const jsMoves = chess
      .moves({ verbose: true })
      .map((m) => `${m.from}${m.to}${m.promotion ?? ""}`)
      .sort();
    const rsMoves = JSON.parse(engine.legal_moves_json());

    if (jsMoves.length !== rsMoves.length || jsMoves.some((m, i) => m !== rsMoves[i])) {
      console.error(`MISMATCH in game ${g} ply ${ply} fen=${chess.fen()}`);
      console.error("chess.js:", jsMoves.filter((m) => !rsMoves.includes(m)));
      console.error("vyuha:   ", rsMoves.filter((m) => !jsMoves.includes(m)));
      process.exit(1);
    }

    if (chess.inCheck() !== engine.in_check()) {
      console.error(`CHECK MISMATCH in game ${g} ply ${ply} fen=${chess.fen()}`);
      process.exit(1);
    }

    const rsStatus = engine.game_status();
    if (chess.isCheckmate() && rsStatus !== "checkmate") {
      console.error(`CHECKMATE MISMATCH in game ${g} ply ${ply}: vyuha=${rsStatus}`);
      process.exit(1);
    }
    if (chess.isStalemate() && rsStatus !== "stalemate") {
      console.error(`STALEMATE MISMATCH in game ${g} ply ${ply}: vyuha=${rsStatus}`);
      process.exit(1);
    }
    if (chess.isThreefoldRepetition() && rsStatus !== "draw_rep") {
      console.error(`REPETITION MISMATCH in game ${g} ply ${ply}: vyuha=${rsStatus} fen=${chess.fen()}`);
      process.exit(1);
    }

    if (chess.isGameOver() || jsMoves.length === 0) break;

    const chosen = jsMoves[nextRand() % jsMoves.length];
    chess.move({
      from: chosen.slice(0, 2),
      to: chosen.slice(2, 4),
      promotion: chosen.length > 4 ? chosen[4] : undefined,
    });
    uciHistory.push(chosen);
  }
}

console.log(`PARITY OK: ${GAMES} random legal games (${totalPlies} plies) — 100% agreement between chess.js and vyuha-wasm.`);
