// Win-probability based Game Review classification, accuracy & coach summaries.

export type MoveClass =
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "book"
  | "forced"
  | "inaccuracy"
  | "mistake"
  | "blunder";

export interface PlyReview {
  ply: number; // 1-based ply index
  san: string;
  uci: string;
  color: "w" | "b";
  bestUci: string;
  evalBeforeWhiteCp: number;
  evalAfterWhiteCp: number;
  mateWhite: number | null;
  winPctLoss: number;
  accuracy: number;
  classification: MoveClass;
}

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  plies: PlyReview[];
  counts: {
    w: Record<MoveClass, number>;
    b: Record<MoveClass, number>;
  };
}

/** Converts centipawns (from White's perspective) to White win probability in [0, 100]. */
export function cpToWinPct(cp: number, mate: number | null = null): number {
  if (cp >= 29000) return 100;
  if (cp <= -29000) return 0;
  if (mate !== null) {
    return mate > 0 ? 100 : 0;
  }
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/** Converts win% loss into per-move accuracy in [0, 100]. */
export function winLossToAccuracy(winPctLoss: number): number {
  const loss = Math.max(0, winPctLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function classifyMove(
  winPctLoss: number,
  isEngineTop: boolean,
  opts?: { isBook?: boolean; isForced?: boolean; prevEvalSwing?: number }
): MoveClass {
  if (opts?.isForced) return "forced";
  if (opts?.isBook) return "book";
  if (isEngineTop && (opts?.prevEvalSwing ?? 0) >= 8) return "great";
  if (isEngineTop || winPctLoss <= 0.5) return "best";
  if (winPctLoss <= 2.0) return "excellent";
  if (winPctLoss <= 5.0) return "good";
  if (winPctLoss <= 10.0) return "inaccuracy";
  if (winPctLoss <= 20.0) return "mistake";
  return "blunder";
}

function emptyCounts(): Record<MoveClass, number> {
  return {
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    forced: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

export function summarizeReview(plies: PlyReview[]): GameReviewSummary {
  const wAcc: number[] = [];
  const bAcc: number[] = [];
  const counts = { w: emptyCounts(), b: emptyCounts() };

  for (const p of plies) {
    if (p.classification !== "book" && p.classification !== "forced") {
      if (p.color === "w") wAcc.push(p.accuracy);
      else bAcc.push(p.accuracy);
    }
    if (p.color === "w") counts.w[p.classification] += 1;
    else counts.b[p.classification] += 1;
  }

  const avg = (arr: number[]) =>
    arr.length === 0 ? 100 : Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;

  return {
    whiteAccuracy: avg(wAcc),
    blackAccuracy: avg(bAcc),
    plies,
    counts,
  };
}

/** Concise Chess.com-style coaching summary for a single reviewed ply. */
export function describeReviewedPly(p: PlyReview, isStalemateAfter = false): string {
  const alt = p.bestUci && p.bestUci !== p.uci ? `${p.bestUci.slice(0, 2)}→${p.bestUci.slice(2, 4)}` : null;
  switch (p.classification) {
    case "forced":
      return `${p.san} was the only legal move available.`;
    case "book":
      return `${p.san} is a standard opening theory move.`;
    case "great":
      return `${p.san} is a great find — it turns the tide of the game!`;
    case "best":
      return `${p.san} is the engine's top choice, keeping full control.`;
    case "excellent":
      return `${p.san} is nearly optimal (${p.winPctLoss}% shift).`;
    case "good":
      return `${p.san} is solid${alt ? `, though ${alt} was slightly stronger.` : "."}`;
    case "inaccuracy":
      return `${p.san} slips slightly (−${p.winPctLoss}% win chance)${alt ? `. Consider ${alt} instead.` : "."}`;
    case "mistake":
      return `${p.san} is a mistake (−${p.winPctLoss}% win chance)${alt ? `. ${alt} held the position much better.` : "."}`;
    case "blunder":
      if (isStalemateAfter) {
        return `${p.san} allowed stalemate, throwing away a win!${alt ? ` ${alt} kept playing for mate.` : ""}`;
      }
      return `${p.san} is a blunder (−${p.winPctLoss}% win chance)${alt ? `. ${alt} was strongly preferred.` : "."}`;
  }
}
