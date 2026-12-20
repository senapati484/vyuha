// Conversational Coach Move Evaluator & Natural Commentary Generator.
// Transforms raw engine evals + Rust tactical traces into crisp, human-sounding
// persona commentary in real SAN notation — ZERO "e2e4", ZERO "(cp)", ZERO jargon.

import { Chess } from "chess.js";
import type { CoachProfile } from "@/data/coaches";
import type { ReasoningTrace } from "@/engine/protocol";
import { lookupOpening } from "@/lib/openings";
import { classifyMove, cpToWinPct, MoveClass } from "@/lib/review";

export interface CoachFeedback {
  id: number;
  ply: number;
  moveSan: string;
  moveUci: string;
  verdict: MoveClass;
  winPctLoss: number;
  headline: string;
  text: string;
  betterMoveUci: string | null;
  betterMoveSan: string | null;
  threatReplyUci: string | null;
  threatReplySan: string | null;
  suggestTakeback: boolean;
  canRetry: boolean;
  isReply?: boolean;
}

const PIECE_WORDS: Record<string, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

export function uciToSan(fen: string, uci?: string | null): string | null {
  if (!uci || uci.length < 4 || uci === "0000") return null;
  try {
    const c = new Chess(fen);
    const mv = c.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return mv ? mv.san : null;
  } catch {
    return null;
  }
}

function describeMoveAction(fenBefore: string, moveUci: string, moveSan: string): string | null {
  try {
    const c = new Chess(fenBefore);
    const mv = c.move({
      from: moveUci.slice(0, 2),
      to: moveUci.slice(2, 4),
      promotion: moveUci.length > 4 ? moveUci[4] : undefined,
    });
    if (!mv) return null;
    if (c.isCheckmate()) return `That's checkmate with ${moveSan}!`;
    if (mv.flags.includes("k")) return "Castling tucks your king away and wakes up your rook.";
    if (mv.flags.includes("q")) return "Castling queenside gets your king safe and activates the rook.";
    if (mv.promotion) return `Promoting to a ${PIECE_WORDS[mv.promotion] ?? "piece"} changes the game.`;
    if (mv.captured) {
      const capWord = PIECE_WORDS[mv.captured] ?? "piece";
      if (mv.captured === "q") return `Winning the queen with ${moveSan} is massive.`;
      if (mv.captured === "r") return `Grabbing the rook puts you right in control.`;
      if (c.inCheck()) return `${moveSan} wins a ${capWord} with check.`;
      return `Capturing the ${capWord} keeps things forcing.`;
    }
    if (c.inCheck()) return `${moveSan} delivers check and forces a response.`;
    if (mv.piece === "p" && ["e4", "d4", "e5", "d5"].includes(mv.to)) {
      return `Claiming the center with ${moveSan} opens lines for your pieces.`;
    }
    if (mv.piece === "p" && ["c4", "c5", "f4", "f5"].includes(mv.to)) {
      return `${moveSan} challenges the center early.`;
    }
    if (
      (mv.piece === "n" || mv.piece === "b") &&
      ((mv.color === "w" && mv.from[1] === "1") || (mv.color === "b" && mv.from[1] === "8"))
    ) {
      return `Developing your ${PIECE_WORDS[mv.piece]} to ${mv.to} builds active pressure.`;
    }
    if (mv.piece === "r" && ["d", "e", "c", "f"].includes(mv.to[0])) {
      return `Sliding the rook toward the central files gives it real scope.`;
    }
    return null;
  } catch {
    return null;
  }
}

function cleanThreatLine(threat?: { kind: string; description: string } | null): string | null {
  if (!threat) return null;
  const desc = threat.description.trim();
  if (!desc) return null;
  if (threat.kind === "fork") return desc;
  if (threat.kind === "pin") return desc;
  if (threat.kind === "discovered_check") return desc;
  if (threat.kind === "back_rank") return "Watch the back rank — that hits hard.";
  if (threat.kind === "mate") return "That sets up checkmate!";
  if (threat.kind === "hanging") return desc.replace("Threatens the hanging", "Leaves an eye on the loose");
  return null;
}

/**
 * Generates crisp, human-sounding Coach feedback for a **player's move**
 * comparing `beforeTrace` (position before user moved) vs `afterTrace` (after user moved).
 */
export function buildPlayerMoveFeedback(params: {
  id: number;
  coach: CoachProfile;
  ply: number;
  uciHistoryAfter: string[];
  fenBefore: string;
  fenAfter: string;
  moveUci: string;
  moveSan: string;
  beforeTrace: ReasoningTrace | null;
  afterTrace: ReasoningTrace | null;
}): CoachFeedback {
  const { id, coach, ply, uciHistoryAfter, fenBefore, fenAfter, moveUci, moveSan, beforeTrace, afterTrace } =
    params;

  // `trace.rs` sets `bestMove`/`score` to the analyzed move (`playedUci`), NOT the engine's top move.
  // Always read the engine's true best candidate from `topLines[0]` (sorted best-first in `strength.rs`).
  const engineBest = beforeTrace?.topLines?.[0] ?? null;
  const bestCandidateUci = engineBest?.move ?? beforeTrace?.bestMove ?? "";
  const isTopMove = Boolean(bestCandidateUci && bestCandidateUci === moveUci);

  const beforeMoverCp = engineBest ? engineBest.score : beforeTrace ? beforeTrace.score : 0;
  const beforeMate =
    beforeMoverCp >= 29000
      ? 1
      : beforeMoverCp <= -29000
      ? -1
      : null;
  // `afterTrace.score` is from the opponent's POV!
  const afterMoverCp = afterTrace ? -afterTrace.score : beforeMoverCp;
  const afterMate =
    afterTrace?.mate != null
      ? -afterTrace.mate
      : afterMoverCp >= 29000
      ? 1
      : afterMoverCp <= -29000
      ? -1
      : null;

  const beforeWp = cpToWinPct(beforeMoverCp, beforeMate);
  const afterWp = cpToWinPct(afterMoverCp, afterMate);
  const rawLoss = Math.max(0, beforeWp - afterWp);
  const evalGain = afterWp - beforeWp;

  let isForced = false;
  let isGameOver = false;
  try {
    const cBefore = new Chess(fenBefore);
    isForced = cBefore.moves().length === 1;
    const cAfter = new Chess(fenAfter);
    isGameOver = cAfter.isGameOver();
  } catch {
    // ignore
  }

  const opening = ply <= 10 ? lookupOpening(uciHistoryAfter) : null;
  const isBook = Boolean(opening && rawLoss <= 3.5);

  // If the engine spots an opponent mate when none existed before, treat as blunder.
  const allowsNewMate =
    afterTrace?.mate != null &&
    afterTrace.mate > 0 &&
    !(beforeMate !== null && beforeMate < 0);

  const verdict: MoveClass = allowsNewMate
    ? "blunder"
    : classifyMove(rawLoss, isTopMove, {
        isBook,
        isForced,
        prevEvalSwing: evalGain,
      });

  const betterMoveUci =
    bestCandidateUci && bestCandidateUci !== moveUci && bestCandidateUci !== "0000"
      ? bestCandidateUci
      : null;
  const betterMoveSan = uciToSan(fenBefore, betterMoveUci);

  const threatReplyUci =
    afterTrace?.bestMove && afterTrace.bestMove !== "0000" && !isGameOver ? afterTrace.bestMove : null;
  const threatReplySan = uciToSan(fenAfter, threatReplyUci);

  const winPctLoss = Math.round(rawLoss * 10) / 10;
  const suggestTakeback = verdict === "blunder" || verdict === "mistake";
  const canRetry = !isForced && !isGameOver;

  const actionNote = describeMoveAction(fenBefore, moveUci, moveSan);
  const oppThreatNote =
    suggestTakeback && threatReplySan
      ? allowsNewMate
        ? `${threatReplySan} threatens checkmate!`
        : `I can answer with ${threatReplySan}.`
      : null;

  let text = "";
  let headline = "";

  if (verdict === "blunder") {
    headline = "Blunder — take back?";
    const opener = pick(coach.phrases.blunder, ply);
    const threatPart = oppThreatNote ? ` ${oppThreatNote}` : "";
    const altPart = betterMoveSan ? ` Try ${betterMoveSan} instead.` : "";
    text = `${opener}${threatPart}${altPart}`.trim();
  } else if (verdict === "mistake") {
    headline = "Mistake — want a retry?";
    const opener = pick(coach.phrases.mistake, ply);
    const threatPart = oppThreatNote ? ` Watch for ${threatReplySan}.` : "";
    const altPart = betterMoveSan ? ` ${betterMoveSan} was much stronger.` : "";
    text = `${opener}${threatPart}${altPart}`.trim();
  } else if (verdict === "inaccuracy") {
    headline = "Slightly inaccurate";
    const opener = pick(coach.phrases.inaccuracy, ply);
    const altPart = betterMoveSan
      ? ` ${betterMoveSan} looks a touch cleaner, though you can keep playing.`
      : "";
    text = `${opener}${altPart}`.trim();
  } else if (verdict === "book") {
    headline = opening ? opening.name : "Book move";
    const opener = pick(coach.phrases.book, ply);
    text = opening
      ? `${moveSan} enters the ${opening.name}. ${opener}`
      : `${opener} ${actionNote ?? ""}`.trim();
  } else if (verdict === "great") {
    headline = "Great find!";
    const opener = pick(coach.phrases.great, ply);
    const tactical = cleanThreatLine(beforeTrace?.threats?.[0]);
    text = `${opener} ${tactical ?? actionNote ?? ""}`.trim();
  } else if (verdict === "forced") {
    headline = "Forced move";
    text = `${moveSan} was your only legal reply — good, now look for active counterplay.`;
  } else {
    headline = verdict === "best" ? "Top move" : verdict === "excellent" ? "Strong move" : "Solid move";
    const opener = pick(coach.phrases.good, ply);
    const reason =
      actionNote ??
      (verdict === "best" && afterTrace?.evalDelta && afterTrace.evalDelta.material <= -80
        ? "Keeps full initiative."
        : "");
    text = reason ? `${opener} ${reason}` : opener;
  }

  return {
    id,
    ply,
    moveSan,
    moveUci,
    verdict,
    winPctLoss,
    headline,
    text,
    betterMoveUci,
    betterMoveSan,
    threatReplyUci,
    threatReplySan,
    suggestTakeback,
    canRetry,
  };
}

/** Concise natural narration when the Coach itself plays a reply move. */
export function buildCoachReplyNote(params: {
  id: number;
  coach: CoachProfile;
  ply: number;
  fenBefore: string;
  moveUci: string;
  moveSan: string;
  openingName?: string | null;
}): CoachFeedback {
  const { id, coach, ply, fenBefore, moveUci, moveSan, openingName } = params;
  const lead = pick(coach.phrases.replyLead, ply);
  let detail = "";
  try {
    const c = new Chess(fenBefore);
    const mv = c.move({
      from: moveUci.slice(0, 2),
      to: moveUci.slice(2, 4),
      promotion: moveUci.length > 4 ? moveUci[4] : undefined,
    });
    if (mv) {
      if (c.isCheckmate()) detail = `Checkmate with ${moveSan}.`;
      else if (c.inCheck()) detail = `${moveSan}, check — watch your king.`;
      else if (openingName && ply <= 8) detail = `I'll answer with ${moveSan} from the ${openingName}.`;
      else if (mv.flags.includes("k") || mv.flags.includes("q")) detail = `I castle to keep my king safe.`;
      else if (mv.captured) detail = `I capture with ${moveSan} — your turn.`;
      else detail = `${lead} I play ${moveSan}.`;
    } else {
      detail = `${lead} I play ${moveSan}.`;
    }
  } catch {
    detail = `${lead} I play ${moveSan}.`;
  }

  return {
    id,
    ply,
    moveSan,
    moveUci,
    verdict: "good",
    winPctLoss: 0,
    headline: `${coach.name} played ${moveSan}`,
    text: detail,
    betterMoveUci: null,
    betterMoveSan: null,
    threatReplyUci: null,
    threatReplySan: null,
    suggestTakeback: false,
    canRetry: false,
    isReply: true,
  };
}
