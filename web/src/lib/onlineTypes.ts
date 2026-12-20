// Shared TypeScript types & rating helpers for Firebase Realtime Database multiplayer,
// full user profiles, split game history/archives, and social hub.

import type { GameReviewSummary } from "./review";

export type RatingCategory = "bullet" | "blitz" | "rapid";
export type GameKind = "online" | "friend" | "bot" | "coach";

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
  bestStreak?: number;
}

export interface BotProgressEntry {
  beaten: boolean;
  stars: 1 | 2 | 3;
  bestAccuracy?: number;
  wins: number;
  lastPlayedAt: number;
}

export interface CoachPrefs {
  coachId: string;
  level: "casual" | "balanced" | "challenging" | "legend";
  voiceEnabled: boolean;
  speechRate: number;
  voiceEngine?: "auto" | "neural" | "system";
  verbosity?: "every" | "key";
  pauseOnBlunder?: boolean;
  systemVoiceName?: string | null;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string | null;
  handle: string;
  bio?: string;
  country?: string;
  createdAt: number;
  joinedAt?: number;
  lastSeen: number;
  ratings: UserRatings;
  peakRatings?: UserRatings;
  stats: UserStats;
  awards?: Record<string, number>;
  botProgress?: Record<string, BotProgressEntry>;
  coachPrefs?: CoachPrefs;
  activeGameId?: string | null;
}

export interface DirectoryUser {
  uid: string;
  displayName: string;
  handle: string;
  photoURL: string | null;
  country?: string;
  rapid: number;
  blitz: number;
  bullet: number;
  updatedAt?: number;
}

export interface RatingHistoryPoint {
  id: string;
  rating: number;
  delta: number;
  gameId: string;
  ts: number;
}

export interface SeatInfo {
  uid: string;
  displayName: string;
  photoURL: string | null;
  rating: number;
  connected?: boolean;
}

export interface OnlineMoveRecord {
  u: string;
  s: string;
  t: number;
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

export interface PlayerSummarySide {
  uid?: string;
  name: string;
  handle?: string;
  photoURL?: string | null;
  rating: number;
  isBot?: boolean;
  botId?: string;
}

/** Lightweight summary row stored at `userGames/<uid>/<gameId>`. */
export interface CloudSavedGame {
  gameId: string;
  kind: GameKind;
  rated?: boolean;
  opponentName: string; // backwards compat with v1 rows
  opponentRating: number;
  opponentPhoto?: string | null;
  white?: PlayerSummarySide;
  black?: PlayerSummarySide;
  playerColor: "w" | "b";
  score?: 1 | 0.5 | 0;
  result: string;
  resultReason?: string;
  ratingBefore?: number;
  ratingAfter?: number;
  ratingDelta?: number;
  whiteAccuracy?: number | null;
  blackAccuracy?: number | null;
  opening?: string;
  openingEco?: string;
  openingName?: string;
  tcKey?: string;
  category?: RatingCategory | "unlimited";
  movesCount?: number;
  plyCount: number;
  durationSec?: number;
  starred?: boolean;
  coachId?: string;
  coachLevel?: string;
  assistsUsed?: { hints: number; undos: number };
  dateMs: number;
  // Optional inline fields kept for backwards compatibility with earlier saved records
  sanMoves?: string;
  uciMoves?: string;
  startFen?: string;
}

/** Heavy replay + cached review payload stored at `gameArchives/<uid>/<gameId>`. */
export interface GameArchive {
  startFen: string;
  finalFen: string;
  pgn: string;
  uciMoves: string;
  sanMoves: string;
  review?: GameReviewSummary;
}

// ---------- Social Hub types ----------

export interface FriendEntry {
  uid: string;
  handle: string;
  displayName: string;
  photoURL: string | null;
  since: number;
}

export interface FriendRequestEntry {
  fromUid: string;
  fromName: string;
  fromHandle: string;
  fromPhoto: string | null;
  status: "pending";
  createdAt: number;
}

export interface SentFriendRequestEntry {
  toUid: string;
  toName: string;
  toHandle: string;
  toPhoto: string | null;
  createdAt: number;
}

export interface ChallengeEntry {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhoto: string | null;
  fromRating: number;
  gameId: string;
  inviteCode: string;
  tcKey: string;
  baseSec: number;
  incSec: number;
  status: "pending" | "accepted" | "declined";
  createdAt: number;
}

export interface DmInboxItem {
  threadId: string;
  peerUid: string;
  peerName: string;
  peerHandle: string;
  peerPhoto: string | null;
  lastText: string;
  lastAt: number;
  unread: number;
}

export interface NotificationItem {
  id: string;
  type: "friend_request" | "friend_accepted" | "challenge" | "dm";
  fromUid: string;
  fromName: string;
  fromPhoto: string | null;
  text: string;
  gameId?: string;
  inviteCode?: string;
  read: boolean;
  createdAt: number;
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
