// Shared TypeScript types & rating helpers for Firebase Realtime Database multiplayer.

export type RatingCategory = "bullet" | "blitz" | "rapid";

export function categoryForTimeControl(baseSec: number, incSec = 0): RatingCategory {
  const estSec = baseSec + incSec * 40;
  if (estSec <= 120) return "bullet";
  if (estSec < 600) return "blitz";
  return "rapid";
}

export function tcKeyFor(baseSec: number, incSec: number): string {
  return `${baseSec}+${incSec}`;
}

export interface UserRatings {
  bullet: number;
  blitz: number;
  rapid: number;
}

export interface UserStats {
  wins: number;
  losses: number;
  draws: number;
  botWins: number;
  streak: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string | null;
  handle: string;
  createdAt: number;
  lastSeen: number;
  ratings: UserRatings;
  stats: UserStats;
  activeGameId?: string | null;
}

export interface SeatInfo {
  uid: string;
  displayName: string;
  photoURL: string | null;
  rating: number;
  connected?: boolean;
}

export interface OnlineMoveRecord {
  u: string; // UCI e.g. e2e4 or e7e8q
  s: string; // SAN e.g. e4 or Qxe4+
  t: number; // server epoch ms
}

export type OnlineGameStatus = "waiting" | "active" | "finished" | "aborted";
export type OnlineResult = "1-0" | "0-1" | "1/2-1/2";

export interface OnlineGame {
  id: string;
  mode: "online" | "invite";
  status: OnlineGameStatus;
  tcKey: string;
  baseSec: number;
  incSec: number;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  createdBy: string;
  white: SeatInfo | null;
  black: SeatInfo | null;
  startFen: string;
  fen: string;
  turn: "w" | "b";
  ply: number;
  lastMove: string | null;
  lastMoveSan: string | null;
  lastMoveAt: number | null;
  whiteMs: number;
  blackMs: number;
  moves?: Record<string, OnlineMoveRecord>;
  drawOfferBy?: string | null;
  rematchBy?: string | null;
  rematchGameId?: string | null;
  result?: OnlineResult | null;
  resultReason?: string | null;
  winnerUid?: string | null;
  inviteCode?: string | null;
  ratingApplied?: boolean;
}

export interface QueueEntry {
  uid: string;
  displayName: string;
  photoURL: string | null;
  rating: number;
  tcKey: string;
  baseSec: number;
  incSec: number;
  createdAt: number;
  matchedGameId?: string;
}

export interface ChatMessage {
  id: string;
  uid: string;
  name: string;
  text: string;
  ts: number;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  photoURL: string | null;
  rating: number;
  games: number;
}

export interface CloudSavedGame {
  gameId: string;
  kind: "online" | "bot";
  opponentName: string;
  opponentRating: number;
  opponentPhoto?: string | null;
  playerColor: "w" | "b";
  result: string;
  resultReason?: string;
  opening?: string;
  tcKey?: string;
  plyCount: number;
  ratingDelta?: number;
  dateMs: number;
  sanMoves: string;
  uciMoves: string;
  startFen: string;
}

/** Standard Elo delta rounded to nearest integer. */
export function computeEloDelta(
  playerRating: number,
  opponentRating: number,
  score: 1 | 0.5 | 0,
  totalGames = 0
): number {
  const k = totalGames < 30 ? 32 : 24;
  const expected = 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
  return Math.round(k * (score - expected));
}
