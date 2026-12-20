// Authentic playing-style selector & opening repertoire matcher for Vyuha Legend Coaches.
// Works seamlessly for both Coach Mode and Legend Bot matches in Play Bots.

import { Chess } from "chess.js";
import { COACH_OPENINGS } from "@/data/coachOpenings";
import type { CoachProfile } from "@/data/coaches";

export interface CandidateLine {
  move: string;
  score: number;
}

const PIECE_VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Checks if the current move history matches one of this Legend Coach's curated
 * opening lines, returning the legal next UCI move + opening name if so.
 */
export function pickLegendOpeningMove(
  coachId: string,
  fen: string,
  uciMoves: string[],
  seed = 0
): { uci: string; name: string } | null {
  const lines = COACH_OPENINGS[coachId];
  if (!lines || uciMoves.length >= 10) return null;

  const matches: Array<{ uci: string; name: string }> = [];
  for (const line of lines) {
    if (uciMoves.length >= line.moves.length) continue;
    let prefixOk = true;
    for (let i = 0; i < uciMoves.length; i++) {
      if (line.moves[i] !== uciMoves[i]) {
        prefixOk = false;
        break;
      }
    }
    if (!prefixOk) continue;
    const candidate = line.moves[uciMoves.length];
    try {
      const c = new Chess(fen);
      const from = candidate.slice(0, 2);
      const to = candidate.slice(2, 4);
      const promo = candidate.length > 4 ? candidate[4] : undefined;
      if (c.move({ from, to, promotion: promo })) {
        matches.push({ uci: candidate, name: line.name });
      }
    } catch {
      // Ignore invalid line entry.
    }
  }

  if (matches.length === 0) return null;
  return matches[Math.abs(seed) % matches.length];
}

function manhattanToSquare(sq: string, target: string): number {
  const f1 = sq.charCodeAt(0) - 97;
  const r1 = Number(sq[1]) - 1;
  const f2 = target.charCodeAt(0) - 97;
  const r2 = Number(target[1]) - 1;
  return Math.abs(f1 - f2) + Math.abs(r1 - r2);
}

function findEnemyKing(chess: Chess, enemyColor: "w" | "b"): string | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (cell && cell.type === "k" && cell.color === enemyColor) {
        return cell.square;
      }
    }
  }
  return null;
}

function countMaterial(chess: Chess): number {
  let total = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) total += PIECE_VAL[cell.type] ?? 0;
    }
  }
  return total;
}

function styleBonusCp(coach: CoachProfile, fen: string, uci: string): number {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return 0;
  }
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci.length > 4 ? uci[4] : undefined;
  const mover = chess.turn();
  const enemy: "w" | "b" = mover === "w" ? "b" : "w";
  const enemyKing = findEnemyKing(chess, enemy);
  const beforeDist = enemyKing ? manhattanToSquare(from, enemyKing) : 6;
  const afterDist = enemyKing ? manhattanToSquare(to, enemyKing) : 6;
  const isFullBoard = countMaterial(chess) >= 48;

  const mv = chess.move({ from, to, promotion: promo });
  if (!mv) return -1000;

  const givesCheck = chess.inCheck();
  const isCapture = Boolean(mv.captured);
  const capturedQueen = mv.captured === "q";
  const isCastle = mv.flags.includes("k") || mv.flags.includes("q");
  const isCenter = ["d4", "e4", "d5", "e5", "c4", "c5", "f4", "f5"].includes(to);
  const isMinorDev =
    (mv.piece === "n" || mv.piece === "b") &&
    ((mover === "w" && from[1] === "1") || (mover === "b" && from[1] === "8"));
  const movesTowardKing = beforeDist - afterDist;

  let bonus = 0;
  switch (coach.styleBias) {
    case "attacker":
      if (givesCheck) bonus += 24;
      if (isCapture) bonus += 12;
      if (movesTowardKing > 0 && mv.piece !== "k") bonus += movesTowardKing * 6;
      if (capturedQueen && isFullBoard) bonus -= 14; // keep attacking tension
      if (mv.piece === "p" && ["f", "g", "h"].includes(to[0]) && isFullBoard) bonus += 6;
      break;
    case "grinder":
      if (capturedQueen) bonus += 18; // loves clean endgame transitions
      if (isCastle) bonus += 14;
      if (isCenter) bonus += 9;
      if (mv.piece === "p" && ["c", "d", "e"].includes(to[0])) bonus += 6;
      if (isCapture && !capturedQueen) bonus += 4;
      break;
    case "tactician":
      if (givesCheck) bonus += 16;
      if (isCapture) bonus += 10;
      if (isCenter) bonus += 10;
      if (isMinorDev) bonus += 12;
      if (isCastle) bonus += 10;
      break;
    case "educator":
      if (isMinorDev) bonus += 18;
      if (isCastle) bonus += 22;
      if (isCenter) bonus += 12;
      if (mv.piece === "q" && chess.moveNumber() <= 4) bonus -= 18; // discourages early queen raids
      break;
    case "theorist":
      if (isCenter) bonus += 12;
      if (isMinorDev) bonus += 14;
      if (isCastle) bonus += 16;
      if (mv.piece === "b" && mv.captured === "n") bonus -= 6; // values bishop pair slightly
      break;
    case "sculptor":
      if (isCastle) bonus += 16;
      if (isCenter) bonus += 10;
      if (isMinorDev) bonus += 12;
      if (capturedQueen) bonus += 8;
      if (movesTowardKing > 0 && mv.piece === "p" && isFullBoard) bonus -= 6; // keeps pawn shield calm
      break;
  }

  return bonus;
}

/**
 * Given Vyuha engine `topLines` (sorted best-first from mover POV), picks the
 * candidate matching this Legend Coach's signature style within `styleToleranceCp`.
 */
export function chooseStyledCandidate(
  coach: CoachProfile,
  fen: string,
  topLines: CandidateLine[]
): string | null {
  if (!topLines || topLines.length === 0) return null;
  const bestScore = topLines[0].score;
  let bestUci = topLines[0].move;
  let bestWeighted = -Infinity;

  for (const line of topLines) {
    if (bestScore - line.score > coach.styleToleranceCp) continue;
    const weighted = line.score + styleBonusCp(coach, fen, line.move);
    if (weighted > bestWeighted) {
      bestWeighted = weighted;
      bestUci = line.move;
    }
  }
  return bestUci;
}
