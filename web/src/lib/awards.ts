// Unlockable Vyuha profile awards derived strictly from real database stats & game history.

import { CloudSavedGame, UserProfile } from "./onlineTypes";

export interface AwardDef {
  id: string;
  title: string;
  description: string;
  accent: string;
  check: (profile: UserProfile | null, games: CloudSavedGame[], friendsCount: number) => boolean;
}

export const AWARD_DEFS: AwardDef[] = [
  {
    id: "first_win",
    title: "First Victory",
    description: "Win your first chess match against a bot or player.",
    accent: "#10b981",
    check: (p, games) =>
      Boolean((p?.stats.wins ?? 0) > 0 || (p?.stats.botWins ?? 0) > 0 || games.some((g) => g.score === 1)),
  },
  {
    id: "bot_slayer_1500",
    title: "Club Challenger",
    description: "Defeat any bot rated 1500 or higher.",
    accent: "#0ea5e9",
    check: (p, games) =>
      games.some((g) => (g.kind === "bot" || g.kind === "coach") && g.score === 1 && g.opponentRating >= 1500) ||
      Boolean(p?.botProgress && ["arjun", "kavya", "dev", "meera", "siddharth", "ishaan", "nandini", "prime"].some((id) => p.botProgress?.[id]?.beaten)),
  },
  {
    id: "accuracy_90",
    title: "Laser Precision",
    description: "Finish a reviewed game with 90%+ accuracy.",
    accent: "#8b5cf6",
    check: (_p, games) =>
      games.some((g) => {
        const acc = g.playerColor === "w" ? g.whiteAccuracy : g.blackAccuracy;
        return typeof acc === "number" && acc >= 90;
      }),
  },
  {
    id: "hot_streak",
    title: "Hot Streak",
    description: "Reach a 3-game winning streak online.",
    accent: "#f97316",
    check: (p) => (p?.stats.bestStreak ?? p?.stats.streak ?? 0) >= 3,
  },
  {
    id: "friendly_rival",
    title: "Friendly Rival",
    description: "Add a friend on Vyuha.",
    accent: "#ec4899",
    check: (_p, _games, friendsCount) => friendsCount >= 1,
  },
  {
    id: "scholar",
    title: "Dedicated Student",
    description: "Complete a guided voice-coach session.",
    accent: "#eab308",
    check: (_p, games) => games.some((g) => g.kind === "coach"),
  },
  {
    id: "explorer",
    title: "Opening Explorer",
    description: "Play 5 distinct named chess openings.",
    accent: "#14b8a6",
    check: (_p, games) => {
      const ecos = new Set<string>();
      for (const g of games) {
        if (g.openingEco) ecos.add(g.openingEco);
        else if (g.opening) ecos.add(g.opening.split(" ")[0]);
      }
      return ecos.size >= 5;
    },
  },
  {
    id: "veteran",
    title: "Rising Veteran",
    description: "Log 10 completed games in your history.",
    accent: "#6366f1",
    check: (_p, games) => games.length >= 10,
  },
];

export function evaluateAwards(
  profile: UserProfile | null,
  games: CloudSavedGame[],
  friendsCount: number
): Array<AwardDef & { unlocked: boolean }> {
  return AWARD_DEFS.map((a) => ({
    ...a,
    unlocked: Boolean(profile?.awards?.[a.id]) || a.check(profile, games, friendsCount),
  }));
}
