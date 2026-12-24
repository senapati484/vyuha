// Typed message contract between the main UI thread and `public/workers/engine-worker.js`.
import ladderData from "@/data/ladder.json";

export interface BotProfile {
  id: string;
  name: string;
  avatar: string;
  accent: string;
  elo: number;
  measuredElo: number;
  calibrationSource: "stockfish_uci_elo" | "internal_anchor" | string;
  opponent?: string;
  record?: string;
  score?: number;
  style: string;
  description: string;
  maxDepth: number;
  maxNodes: number; // 0 = unlimited
  noiseCp: number;
  multipv: number;
  tempCp: number;
  thinkMs: number;
  bookPly: number;
}

export const LADDER_BOTS: BotProfile[] = ladderData.bots as BotProfile[];

export type StrengthConfig = BotProfile;

export const CUSTOM_VYUHA_BOT_ID = "vyuha_custom";
export const CUSTOM_VYUHA_MIN_ELO = 100;
export const CUSTOM_VYUHA_MAX_ELO = 3000;

export function tierLabelForElo(elo: number): string {
  if (elo < 400) return "First Steps";
  if (elo < 700) return "Beginner";
  if (elo < 1000) return "Developing";
  if (elo < 1300) return "Casual Club";
  if (elo < 1600) return "Club Player";
  if (elo < 1900) return "Intermediate";
  if (elo < 2150) return "Advanced";
  if (elo < 2400) return "Candidate Master";
  if (elo < 2700) return "Master";
  if (elo < 2950) return "Grandmaster";
  return "Full Strength";
}

export function createCustomVyuhaBot(elo: number): StrengthConfig {
  const clamped = Math.round(
    Math.max(CUSTOM_VYUHA_MIN_ELO, Math.min(CUSTOM_VYUHA_MAX_ELO, elo)) / 50
  ) * 50;
  const thinkMs =
    clamped >= 2950
      ? 1500
      : Math.round(240 + ((clamped - 100) / 2850) * 1160);
  const label = tierLabelForElo(clamped);
  return {
    id: CUSTOM_VYUHA_BOT_ID,
    name: "Vyuha",
    avatar: "V",
    accent: "#0a7459",
    elo: clamped,
    measuredElo: clamped,
    calibrationSource: "elo_curve",
    style: `Custom · ${label}`,
    description:
      clamped >= 2950
        ? "Unrestricted Vyuha NNUE v4 search — full engine strength."
        : `Tuned Vyuha engine playing at ~${clamped} Elo (${label.toLowerCase()} level).`,
    maxDepth: 0,
    maxNodes: 0,
    noiseCp: 0,
    multipv: 1,
    tempCp: 0,
    thinkMs,
    bookPly: clamped < 500 ? 0 : clamped < 900 ? 3 : clamped < 1500 ? 6 : 12,
  };
}

export interface SearchInfoMsg {
  type: "info";
  reqId: number;
  depth: number;
  seldepth: number;
  score: number;
  mate: number | null;
  nodes: number;
  nps: number;
  hashfull: number;
  pv: string[];
  bestMove: string;
}

export interface BestMoveMsg {
  type: "bestmove";
  reqId: number;
  bestMove: string;
  score: number;
  mate: number | null;
  depth: number;
  nodes: number;
  pv: string[];
  topLines?: { move: string; score: number }[];
}

export interface ThreatItem {
  kind: string;
  square: string;
  description: string;
}

export interface EvalDelta {
  material: number;
  pst: number;
  passedPawns: number;
  pawnStructure: number;
  bishopPair: number;
  rookFiles: number;
  mobility: number;
  kingSafety: number;
  total: number;
}

export interface ReasoningTrace {
  bestMove: string;
  score: number;
  mate: number | null;
  planLabel: string;
  topLines: { move: string; score: number }[];
  threats: ThreatItem[];
  evalDelta: EvalDelta;
  summary: string;
}

export type WorkerResponse =
  | { type: "ready"; loadMs: number }
  | { type: "error"; message: string }
  | { type: "stopped"; reqId: number }
  | { type: "trace"; reqId: number; trace: ReasoningTrace }
  | SearchInfoMsg
  | BestMoveMsg;

export type WorkerCommand =
  | { type: "init" }
  | { type: "newGame" }
  | { type: "setPosition"; fen: string; moves: string[] }
  | { type: "setStrength"; strength: StrengthConfig }
  | {
      type: "explain";
      reqId: number;
      fen: string;
      moves: string[];
      moveUci: string;
      depth?: number;
    }
  | {
      type: "go";
      reqId: number;
      fen: string;
      moves: string[];
      maxDepth: number;
      maxNodes: number;
      thinkMs: number;
      noiseCp?: number;
      multipv?: number;
      tempCp?: number;
      mistakeElo?: number;
      elo?: number;
      useEloCurve?: boolean;
      wantTopLines?: boolean;
    }
  | { type: "stop" };
