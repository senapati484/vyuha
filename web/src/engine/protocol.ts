// Typed message contract between the main UI thread and `public/workers/engine-worker.js`.

export interface StrengthConfig {
  label: string;
  elo: number;
  maxDepth: number;
  maxNodes: number; // 0 = unlimited
  thinkMs: number;
}

export const STARTER_BOTS: StrengthConfig[] = [
  { label: "Novice", elo: 800, maxDepth: 2, maxNodes: 600, thinkMs: 250 },
  { label: "Club", elo: 1400, maxDepth: 5, maxNodes: 8000, thinkMs: 450 },
  { label: "Tactician", elo: 1900, maxDepth: 8, maxNodes: 60000, thinkMs: 700 },
  { label: "Vyuha Prime", elo: 2400, maxDepth: 12, maxNodes: 350000, thinkMs: 1200 },
];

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
}

export type WorkerResponse =
  | { type: "ready"; loadMs: number }
  | { type: "error"; message: string }
  | { type: "stopped"; reqId: number }
  | SearchInfoMsg
  | BestMoveMsg;

export type WorkerCommand =
  | { type: "init" }
  | { type: "newGame" }
  | { type: "setPosition"; fen: string; moves: string[] }
  | { type: "setStrength"; strength: StrengthConfig }
  | {
      type: "go";
      reqId: number;
      fen: string;
      moves: string[];
      maxDepth: number;
      maxNodes: number;
      thinkMs: number;
    }
  | { type: "stop" };
