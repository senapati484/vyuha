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
      wantTopLines?: boolean;
    }
  | { type: "stop" };
