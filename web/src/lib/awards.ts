// Unlockable Vyuha profile achievements (32 total) derived strictly from real database
// stats, bot mastery, classical champion games, and saved game history.

import { CloudSavedGame, UserProfile } from "./onlineTypes";

export type AwardCategory =
  | "milestones"
  | "bots"
  | "coaches"
  | "precision"
  | "competitive"
  | "social";

export type AwardRarity = "common" | "rare" | "epic" | "legendary";

export type AwardIconKey =
  | "trophy"
  | "swords"
  | "bot"
  | "crown"
  | "target"
  | "flame"
  | "graduation"
  | "compass"
  | "users"
  | "zap"
  | "shield"
  | "star"
  | "award"
  | "clock"
  | "scale"
  | "book";

export interface AwardProgress {
  current: number;
  target: number;
  unit?: string;
}

export interface AwardDef {
  id: string;
  title: string;
  description: string;
  category: AwardCategory;
  rarity: AwardRarity;
  accent: string;
  icon: AwardIconKey;
  progress: (
    profile: UserProfile | null,
    games: CloudSavedGame[],
    friendsCount: number
  ) => AwardProgress;
  check: (
    profile: UserProfile | null,
    games: CloudSavedGame[],
    friendsCount: number
  ) => boolean;
}

export interface EvaluatedAward extends AwardDef {
  unlocked: boolean;
  current: number;
  target: number;
  pct: number;
}

export const AWARD_CATEGORY_META: Record<AwardCategory, { label: string }> = {
  milestones: { label: "Milestones" },
  bots: { label: "Bots & Mastery" },
  coaches: { label: "Champions" },
  precision: { label: "Precision" },
  competitive: { label: "Competitive" },
  social: { label: "Social & Openings" },
};

export const AWARD_RARITY_LABEL: Record<AwardRarity, string> = {
  common: "Common",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

const LEGEND_IDS = [
  "capablanca",
  "alekhine",
  "lasker",
  "morphy",
  "nimzowitsch",
  "steinitz",
  "rubinstein",
  "menchik",
];

function isWin(g: CloudSavedGame): boolean {
  if (typeof g.score === "number") return g.score === 1;
  const r = g.result.toLowerCase();
  if (g.playerColor === "w") return r === "1-0" || r.includes("white wins");
  return r === "0-1" || r.includes("black wins");
}

function getPlayerAccuracy(g: CloudSavedGame): number | null {
  const acc = g.playerColor === "w" ? g.whiteAccuracy : g.blackAccuracy;
  return typeof acc === "number" && Number.isFinite(acc) ? acc : null;
}

function getMoveCount(g: CloudSavedGame): number {
  return g.movesCount ?? Math.ceil((g.plyCount ?? 0) / 2);
}

function totalGamesPlayed(profile: UserProfile | null, games: CloudSavedGame[]): number {
  const statTotal =
    (profile?.stats.wins ?? 0) + (profile?.stats.losses ?? 0) + (profile?.stats.draws ?? 0);
  return Math.max(games.length, statTotal);
}

function distinctBotsBeaten(profile: UserProfile | null, games: CloudSavedGame[]): number {
  const beaten = new Set<string>();
  if (profile?.botProgress) {
    for (const [id, entry] of Object.entries(profile.botProgress)) {
      if (entry?.beaten) beaten.add(id.toLowerCase());
    }
  }
  for (const g of games) {
    if ((g.kind === "bot" || g.kind === "coach") && isWin(g)) {
      const oppBot = g.playerColor === "w" ? g.black?.botId : g.white?.botId;
      beaten.add((oppBot ?? g.opponentName).toLowerCase());
    }
  }
  return beaten.size;
}

function totalBotStars(profile: UserProfile | null): number {
  if (!profile?.botProgress) return 0;
  let sum = 0;
  for (const entry of Object.values(profile.botProgress)) {
    sum += entry?.stars ?? 0;
  }
  return sum;
}

function highestBeatenBotElo(profile: UserProfile | null, games: CloudSavedGame[]): number {
  let best = 0;
  for (const g of games) {
    if ((g.kind === "bot" || g.kind === "coach") && isWin(g)) {
      best = Math.max(best, g.opponentRating || 0);
    }
  }
  const knownBotElos: Record<string, number> = {
    arjun: 1500,
    kavya: 1650,
    dev: 1800,
    meera: 2000,
    siddharth: 2200,
    ishaan: 2400,
    nandini: 2600,
    prime: 2800,
    legend_steinitz: 2600,
    legend_morphy: 2550,
    legend_rubinstein: 2650,
    legend_nimzowitsch: 2680,
    legend_lasker: 2720,
    legend_capablanca: 2725,
    legend_alekhine: 2750,
    legend_menchik: 2420,
  };
  if (profile?.botProgress) {
    for (const [id, entry] of Object.entries(profile.botProgress)) {
      if (entry?.beaten) best = Math.max(best, knownBotElos[id] ?? 0);
    }
  }
  return best;
}

function distinctChampionsPlayed(games: CloudSavedGame[]): number {
  const seen = new Set<string>();
  for (const g of games) {
    if (g.coachId && LEGEND_IDS.includes(g.coachId.toLowerCase())) {
      seen.add(g.coachId.toLowerCase());
      continue;
    }
    const oppBot = (g.playerColor === "w" ? g.black?.botId : g.white?.botId)?.toLowerCase() ?? "";
    const stripped = oppBot.replace(/^(legend|coach)_/, "");
    if (LEGEND_IDS.includes(stripped)) {
      seen.add(stripped);
      continue;
    }
    const lowerName = g.opponentName.toLowerCase();
    for (const lid of LEGEND_IDS) {
      if (lowerName.includes(lid)) seen.add(lid);
    }
  }
  return seen.size;
}

function distinctOpeningsPlayed(games: CloudSavedGame[]): number {
  const ecos = new Set<string>();
  for (const g of games) {
    if (g.openingEco) ecos.add(g.openingEco);
    else if (g.openingName) ecos.add(g.openingName.split(":")[0].trim());
    else if (g.opening) ecos.add(g.opening.split(" ")[0]);
  }
  return ecos.size;
}

function maxOnlineRating(profile: UserProfile | null): number {
  if (!profile) return 0;
  return Math.max(
    profile.peakRatings?.bullet ?? 0,
    profile.peakRatings?.blitz ?? 0,
    profile.peakRatings?.rapid ?? 0,
    profile.ratings.bullet ?? 0,
    profile.ratings.blitz ?? 0,
    profile.ratings.rapid ?? 0
  );
}

function bestStreak(profile: UserProfile | null): number {
  return Math.max(profile?.stats.bestStreak ?? 0, profile?.stats.streak ?? 0);
}

function maxAccuracy(games: CloudSavedGame[]): number {
  let best = 0;
  for (const g of games) {
    const acc = getPlayerAccuracy(g);
    if (acc !== null && acc > best) best = acc;
  }
  return Math.round(best);
}

export const AWARD_DEFS: AwardDef[] = [
  // ── Milestones (5) ────────────────────────────────────────────────────────
  {
    id: "first_win",
    title: "First Victory",
    description: "Win your first chess match against a bot or player.",
    category: "milestones",
    rarity: "common",
    accent: "#10b981",
    icon: "trophy",
    progress: (p, games) => ({
      current: Math.min(1, (p?.stats.wins ?? 0) + (p?.stats.botWins ?? 0) + games.filter(isWin).length),
      target: 1,
    }),
    check: (p, games) =>
      Boolean((p?.stats.wins ?? 0) > 0 || (p?.stats.botWins ?? 0) > 0 || games.some(isWin)),
  },
  {
    id: "first_online_win",
    title: "Arena Debut",
    description: "Win your first live online or friend match.",
    category: "milestones",
    rarity: "common",
    accent: "#0ea5e9",
    icon: "swords",
    progress: (_p, games) => ({
      current: games.some((g) => (g.kind === "online" || g.kind === "friend") && isWin(g)) ? 1 : 0,
      target: 1,
    }),
    check: (_p, games) => games.some((g) => (g.kind === "online" || g.kind === "friend") && isWin(g)),
  },
  {
    id: "veteran",
    title: "Rising Veteran",
    description: "Log 10 completed games in your history.",
    category: "milestones",
    rarity: "common",
    accent: "#6366f1",
    icon: "award",
    progress: (p, games) => ({ current: Math.min(10, totalGamesPlayed(p, games)), target: 10 }),
    check: (p, games) => totalGamesPlayed(p, games) >= 10,
  },
  {
    id: "seasoned_25",
    title: "Board Regular",
    description: "Complete 25 matches across any mode.",
    category: "milestones",
    rarity: "rare",
    accent: "#3b82f6",
    icon: "shield",
    progress: (p, games) => ({ current: Math.min(25, totalGamesPlayed(p, games)), target: 25 }),
    check: (p, games) => totalGamesPlayed(p, games) >= 25,
  },
  {
    id: "centurion_50",
    title: "Half-Century",
    description: "Reach 50 completed games in your Vyuha career.",
    category: "milestones",
    rarity: "epic",
    accent: "#8b5cf6",
    icon: "crown",
    progress: (p, games) => ({ current: Math.min(50, totalGamesPlayed(p, games)), target: 50 }),
    check: (p, games) => totalGamesPlayed(p, games) >= 50,
  },

  // ── Bots & Mastery (6) ────────────────────────────────────────────────────
  {
    id: "bot_slayer_1500",
    title: "Club Challenger",
    description: "Defeat any bot or legend rated 1500 or higher.",
    category: "bots",
    rarity: "common",
    accent: "#0ea5e9",
    icon: "bot",
    progress: (p, games) => ({ current: Math.min(1500, highestBeatenBotElo(p, games)), target: 1500, unit: "Elo" }),
    check: (p, games) => highestBeatenBotElo(p, games) >= 1500,
  },
  {
    id: "bot_slayer_2000",
    title: "Master Hunter",
    description: "Defeat any bot or legend rated 2000 or higher.",
    category: "bots",
    rarity: "rare",
    accent: "#0284c7",
    icon: "target",
    progress: (p, games) => ({ current: Math.min(2000, highestBeatenBotElo(p, games)), target: 2000, unit: "Elo" }),
    check: (p, games) => highestBeatenBotElo(p, games) >= 2000,
  },
  {
    id: "bot_slayer_2400",
    title: "Titan Breaker",
    description: "Defeat any bot or legend rated 2400 or higher.",
    category: "bots",
    rarity: "epic",
    accent: "#7c3aed",
    icon: "swords",
    progress: (p, games) => ({ current: Math.min(2400, highestBeatenBotElo(p, games)), target: 2400, unit: "Elo" }),
    check: (p, games) => highestBeatenBotElo(p, games) >= 2400,
  },
  {
    id: "prime_conqueror",
    title: "Vyuha Conqueror",
    description: "Topple Vyuha Prime at full 2800 strength.",
    category: "bots",
    rarity: "legendary",
    accent: "#d97706",
    icon: "crown",
    progress: (p, games) => ({
      current:
        Boolean(p?.botProgress?.prime?.beaten) ||
        games.some((g) => (g.kind === "bot") && isWin(g) && g.opponentRating >= 2800)
          ? 1
          : 0,
      target: 1,
    }),
    check: (p, games) =>
      Boolean(p?.botProgress?.prime?.beaten) ||
      games.some((g) => g.kind === "bot" && isWin(g) && g.opponentRating >= 2800),
  },
  {
    id: "bot_roster_5",
    title: "Ladder Climber",
    description: "Defeat 5 distinct bots on the ladder.",
    category: "bots",
    rarity: "common",
    accent: "#14b8a6",
    icon: "bot",
    progress: (p, games) => ({ current: Math.min(5, distinctBotsBeaten(p, games)), target: 5 }),
    check: (p, games) => distinctBotsBeaten(p, games) >= 5,
  },
  {
    id: "bot_mastery_15",
    title: "Star Collector",
    description: "Earn 15 Bot Mastery stars across the roster.",
    category: "bots",
    rarity: "rare",
    accent: "#eab308",
    icon: "star",
    progress: (p) => ({ current: Math.min(15, totalBotStars(p)), target: 15 }),
    check: (p) => totalBotStars(p) >= 15,
  },

  // ── Classical Champions & Coach (4) ───────────────────────────────────────
  {
    id: "scholar",
    title: "Dedicated Student",
    description: "Complete a guided voice-coach session.",
    category: "coaches",
    rarity: "common",
    accent: "#eab308",
    icon: "graduation",
    progress: (_p, games) => ({ current: games.some((g) => g.kind === "coach") ? 1 : 0, target: 1 }),
    check: (_p, games) => games.some((g) => g.kind === "coach"),
  },
  {
    id: "coach_victory",
    title: "Outclass the Mentor",
    description: "Defeat your coach during a Coach Mode game.",
    category: "coaches",
    rarity: "rare",
    accent: "#0d9488",
    icon: "trophy",
    progress: (_p, games) => ({
      current: games.some((g) => g.kind === "coach" && isWin(g)) ? 1 : 0,
      target: 1,
    }),
    check: (_p, games) => games.some((g) => g.kind === "coach" && isWin(g)),
  },
  {
    id: "legend_trio",
    title: "History Buff",
    description: "Play against 3 different classical World Champions.",
    category: "coaches",
    rarity: "rare",
    accent: "#c2410c",
    icon: "book",
    progress: (_p, games) => ({ current: Math.min(3, distinctChampionsPlayed(games)), target: 3 }),
    check: (_p, games) => distinctChampionsPlayed(games) >= 3,
  },
  {
    id: "legend_all_8",
    title: "Pantheon Scholar",
    description: "Face all 8 classical World Champion legends.",
    category: "coaches",
    rarity: "legendary",
    accent: "#b45309",
    icon: "crown",
    progress: (_p, games) => ({ current: Math.min(8, distinctChampionsPlayed(games)), target: 8 }),
    check: (_p, games) => distinctChampionsPlayed(games) >= 8,
  },

  // ── Precision & Style (7) ─────────────────────────────────────────────────
  {
    id: "accuracy_80",
    title: "Clean Calculation",
    description: "Finish a reviewed game with 80%+ accuracy.",
    category: "precision",
    rarity: "common",
    accent: "#059669",
    icon: "target",
    progress: (_p, games) => ({ current: Math.min(80, maxAccuracy(games)), target: 80, unit: "%" }),
    check: (_p, games) => maxAccuracy(games) >= 80,
  },
  {
    id: "accuracy_90",
    title: "Laser Precision",
    description: "Finish a reviewed game with 90%+ accuracy.",
    category: "precision",
    rarity: "rare",
    accent: "#8b5cf6",
    icon: "target",
    progress: (_p, games) => ({ current: Math.min(90, maxAccuracy(games)), target: 90, unit: "%" }),
    check: (_p, games) => maxAccuracy(games) >= 90,
  },
  {
    id: "accuracy_95",
    title: "Engine-Like",
    description: "Finish a reviewed game with 95%+ accuracy.",
    category: "precision",
    rarity: "epic",
    accent: "#9333ea",
    icon: "star",
    progress: (_p, games) => ({ current: Math.min(95, maxAccuracy(games)), target: 95, unit: "%" }),
    check: (_p, games) => maxAccuracy(games) >= 95,
  },
  {
    id: "pure_victory",
    title: "Zero Assists",
    description: "Win a bot match without using hints or undos.",
    category: "precision",
    rarity: "rare",
    accent: "#10b981",
    icon: "shield",
    progress: (_p, games) => ({
      current: games.some(
        (g) =>
          g.kind === "bot" &&
          isWin(g) &&
          g.assistsUsed &&
          g.assistsUsed.hints === 0 &&
          g.assistsUsed.undos === 0
      )
        ? 1
        : 0,
      target: 1,
    }),
    check: (_p, games) =>
      games.some(
        (g) =>
          g.kind === "bot" &&
          isWin(g) &&
          g.assistsUsed &&
          g.assistsUsed.hints === 0 &&
          g.assistsUsed.undos === 0
      ),
  },
  {
    id: "dual_color",
    title: "Both Sides",
    description: "Record at least one win with White and one with Black.",
    category: "precision",
    rarity: "common",
    accent: "#475569",
    icon: "scale",
    progress: (_p, games) => {
      const wonW = games.some((g) => g.playerColor === "w" && isWin(g)) ? 1 : 0;
      const wonB = games.some((g) => g.playerColor === "b" && isWin(g)) ? 1 : 0;
      return { current: wonW + wonB, target: 2 };
    },
    check: (_p, games) =>
      games.some((g) => g.playerColor === "w" && isWin(g)) &&
      games.some((g) => g.playerColor === "b" && isWin(g)),
  },
  {
    id: "quick_checkmate",
    title: "Miniature Master",
    description: "Win a crisp attacking game in 20 moves or fewer.",
    category: "precision",
    rarity: "rare",
    accent: "#e11d48",
    icon: "zap",
    progress: (_p, games) => ({
      current: games.some((g) => isWin(g) && getMoveCount(g) > 0 && getMoveCount(g) <= 20) ? 1 : 0,
      target: 1,
    }),
    check: (_p, games) => games.some((g) => isWin(g) && getMoveCount(g) > 0 && getMoveCount(g) <= 20),
  },
  {
    id: "endgame_marathon",
    title: "Endgame Grinder",
    description: "Prevail in a deep battle lasting 50 moves or more.",
    category: "precision",
    rarity: "rare",
    accent: "#0f766e",
    icon: "clock",
    progress: (_p, games) => ({
      current: games.some((g) => isWin(g) && getMoveCount(g) >= 50) ? 1 : 0,
      target: 1,
    }),
    check: (_p, games) => games.some((g) => isWin(g) && getMoveCount(g) >= 50),
  },

  // ── Competitive & Streaks (6) ─────────────────────────────────────────────
  {
    id: "hot_streak",
    title: "Hot Streak",
    description: "Reach a 3-game winning streak online.",
    category: "competitive",
    rarity: "common",
    accent: "#f97316",
    icon: "flame",
    progress: (p) => ({ current: Math.min(3, bestStreak(p)), target: 3 }),
    check: (p) => bestStreak(p) >= 3,
  },
  {
    id: "unstoppable_5",
    title: "On Fire",
    description: "Reach a 5-game winning streak online.",
    category: "competitive",
    rarity: "rare",
    accent: "#ea580c",
    icon: "flame",
    progress: (p) => ({ current: Math.min(5, bestStreak(p)), target: 5 }),
    check: (p) => bestStreak(p) >= 5,
  },
  {
    id: "unbeatable_10",
    title: "Untouchable",
    description: "Hold a 10-game online winning streak.",
    category: "competitive",
    rarity: "legendary",
    accent: "#dc2626",
    icon: "crown",
    progress: (p) => ({ current: Math.min(10, bestStreak(p)), target: 10 }),
    check: (p) => bestStreak(p) >= 10,
  },
  {
    id: "speed_demon",
    title: "Speed Specialist",
    description: "Win both a Bullet and a Blitz game.",
    category: "competitive",
    rarity: "rare",
    accent: "#f59e0b",
    icon: "zap",
    progress: (_p, games) => {
      const wonBullet = games.some((g) => g.category === "bullet" && isWin(g)) ? 1 : 0;
      const wonBlitz = games.some((g) => g.category === "blitz" && isWin(g)) ? 1 : 0;
      return { current: wonBullet + wonBlitz, target: 2 };
    },
    check: (_p, games) =>
      games.some((g) => g.category === "bullet" && isWin(g)) &&
      games.some((g) => g.category === "blitz" && isWin(g)),
  },
  {
    id: "rating_1400",
    title: "Rising Tactician",
    description: "Reach 1400+ rating in Bullet, Blitz, or Rapid.",
    category: "competitive",
    rarity: "rare",
    accent: "#2563eb",
    icon: "trophy",
    progress: (p) => ({ current: Math.min(1400, maxOnlineRating(p)), target: 1400, unit: "Elo" }),
    check: (p) => maxOnlineRating(p) >= 1400,
  },
  {
    id: "rating_1600",
    title: "Club Ace",
    description: "Reach 1600+ rating in Bullet, Blitz, or Rapid.",
    category: "competitive",
    rarity: "epic",
    accent: "#4f46e5",
    icon: "crown",
    progress: (p) => ({ current: Math.min(1600, maxOnlineRating(p)), target: 1600, unit: "Elo" }),
    check: (p) => maxOnlineRating(p) >= 1600,
  },

  // ── Social & Openings (4) ─────────────────────────────────────────────────
  {
    id: "explorer",
    title: "Opening Explorer",
    description: "Play 5 distinct named chess openings.",
    category: "social",
    rarity: "common",
    accent: "#14b8a6",
    icon: "compass",
    progress: (_p, games) => ({ current: Math.min(5, distinctOpeningsPlayed(games)), target: 5 }),
    check: (_p, games) => distinctOpeningsPlayed(games) >= 5,
  },
  {
    id: "theorist_12",
    title: "Opening Theorist",
    description: "Play 12 distinct named chess openings.",
    category: "social",
    rarity: "rare",
    accent: "#0d9488",
    icon: "book",
    progress: (_p, games) => ({ current: Math.min(12, distinctOpeningsPlayed(games)), target: 12 }),
    check: (_p, games) => distinctOpeningsPlayed(games) >= 12,
  },
  {
    id: "friendly_rival",
    title: "Friendly Rival",
    description: "Add your first friend on Vyuha.",
    category: "social",
    rarity: "common",
    accent: "#ec4899",
    icon: "users",
    progress: (_p, _g, friendsCount) => ({ current: Math.min(1, friendsCount), target: 1 }),
    check: (_p, _g, friendsCount) => friendsCount >= 1,
  },
  {
    id: "social_circle",
    title: "Chess Circle",
    description: "Build a roster of 5 friends on Vyuha.",
    category: "social",
    rarity: "rare",
    accent: "#db2777",
    icon: "users",
    progress: (_p, _g, friendsCount) => ({ current: Math.min(5, friendsCount), target: 5 }),
    check: (_p, _g, friendsCount) => friendsCount >= 5,
  },
];

export function evaluateAwards(
  profile: UserProfile | null,
  games: CloudSavedGame[],
  friendsCount: number
): EvaluatedAward[] {
  return AWARD_DEFS.map((a) => {
    const prog = a.progress(profile, games, friendsCount);
    const unlocked = Boolean(profile?.awards?.[a.id]) || a.check(profile, games, friendsCount);
    const current = unlocked ? prog.target : Math.max(0, Math.min(prog.current, prog.target));
    const pct = prog.target > 0 ? Math.min(100, Math.round((current / prog.target) * 100)) : 0;
    return {
      ...a,
      unlocked,
      current,
      target: prog.target,
      pct,
    };
  });
}
