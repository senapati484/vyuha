// Win-probability based Game Review classification & accuracy (Lichess-style expected score).

export type MoveClass = "best" | "excellent" | "good" | "inaccuracy" | "mistake" | "blunder";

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

export function classifyMove(winPctLoss: number, isEngineTop: boolean): MoveClass {
  if (isEngineTop || winPctLoss <= 0.5) return "best";
  if (winPctLoss <= 2.0) return "excellent";
  if (winPctLoss <= 5.0) return "good";
  if (winPctLoss <= 10.0) return "inaccuracy";
  if (winPctLoss <= 20.0) return "mistake";
  return "blunder";
}

function emptyCounts(): Record<MoveClass, number> {
  return {
    best: 0,
    excellent: 0,
    good: 0,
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
    if (p.color === "w") {
      wAcc.push(p.accuracy);
      counts.w[p.classification] += 1;
    } else {
      bAcc.push(p.accuracy);
      counts.b[p.classification] += 1;
    }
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
