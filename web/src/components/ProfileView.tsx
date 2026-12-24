"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Bot,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Crown,
  Flame,
  GraduationCap,
  Heart,
  MessageSquare,
  Pencil,
  Play,
  Scale,
  Search,
  Shield,
  Star,
  Swords,
  Target,
  Timer,
  Trophy,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import { CharacterAvatar } from "./CharacterAvatar";
import { EditProfileModal } from "./EditProfileModal";
import { RatingTrendChart } from "./RatingTrendChart";
import { ChessPiece } from "./pieces";
import { VYUHA_COACHES } from "@/data/coaches";
import { CUSTOM_VYUHA_BOT_ID, createCustomVyuhaBot } from "@/engine/protocol";
import { ALL_PLAYABLE_BOTS, TOTAL_BOT_COUNT } from "./PlayBotsPanel";
import {
  AWARD_CATEGORY_META,
  AWARD_RARITY_LABEL,
  AwardCategory,
  AwardIconKey,
  AwardRarity,
  evaluateAwards,
} from "@/lib/awards";
import { fetchRatingHistory, fetchUserGames, toggleStarredGame } from "@/lib/historyService";
import {
  BotProgressEntry,
  CloudSavedGame,
  DirectoryUser,
  FriendEntry,
  FriendRequestEntry,
  RatingCategory,
  RatingHistoryPoint,
  SentFriendRequestEntry,
  UserProfile,
} from "@/lib/onlineTypes";
import { BOARD_THEMES, UiPreferences } from "@/lib/preferences";
import { searchDirectoryUsers } from "@/lib/socialService";

type ProfileTab = "overview" | "games" | "stats" | "friends" | "awards";
type GameFilter = "all" | "online" | "friend" | "bot" | "coach" | "starred";
type RosterFilter = "all" | "bots" | "players";

interface ProfileViewProps {
  myProfile: UserProfile | null;
  viewedProfile: UserProfile | null;
  isOwnProfile: boolean;
  localGames: CloudSavedGame[];
  friends: FriendEntry[];
  friendRequests?: FriendRequestEntry[];
  sentRequests?: SentFriendRequestEntry[];
  presenceMap: Record<string, boolean>;
  prefs: UiPreferences;
  localBotProgress: Record<string, BotProgressEntry>;
  onBack: () => void;
  onSignIn: () => Promise<void>;
  onProfileUpdated: (next: UserProfile) => void;
  onOpenCustomize: () => void;
  onReviewGame: (game: CloudSavedGame, ownerUid?: string) => void;
  onOpenFriendProfile: (uid: string) => void;
  onAddFriend?: (targetUid: string) => void;
  onAcceptFriendRequest?: (req: FriendRequestEntry) => void;
  onCancelFriendRequest?: (toUid: string) => void;
  onChallengeFriend?: (friendUid: string) => void;
  onMessageFriend?: (friend: FriendEntry) => void;
  onPlayBot?: (botId: string) => void;
}

function countryFlag(code?: string): string {
  if (!code || code.length !== 2) return "";
  const up = code.toUpperCase();
  return String.fromCodePoint(127397 + up.charCodeAt(0), 127397 + up.charCodeAt(1));
}

function outcomeMeta(g: CloudSavedGame): {
  label: "WIN" | "LOSS" | "DRAW";
  cls: string;
  score: 1 | 0.5 | 0;
} {
  const lower = g.result.toLowerCase();
  if (
    lower === "1/2-1/2" ||
    lower.includes("draw") ||
    lower.includes("stalemate") ||
    lower.includes("insufficient") ||
    lower.includes("repetition") ||
    lower.includes("50-move")
  ) {
    return {
      label: "DRAW",
      cls: "bg-slate-500/15 text-slate-700 ring-1 ring-slate-500/20 dark:text-slate-300",
      score: 0.5,
    };
  }
  const whiteWon = lower === "1-0" || lower.includes("white wins");
  const won =
    typeof g.score === "number"
      ? g.score === 1
      : (whiteWon && g.playerColor === "w") || (!whiteWon && g.playerColor === "b");
  return won
    ? {
        label: "WIN",
        cls: "bg-emerald-600/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300",
        score: 1,
      }
    : {
        label: "LOSS",
        cls: "bg-rose-600/15 text-rose-700 ring-1 ring-rose-500/30 dark:text-rose-300",
        score: 0,
      };
}

function matchBotFromName(name: string, botId?: string) {
  if (botId === CUSTOM_VYUHA_BOT_ID || name.trim().toLowerCase() === "vyuha") {
    return createCustomVyuhaBot(1200);
  }
  if (botId) {
    const clean = botId.replace(/^(coach|legend)_/, "").split("_")[0];
    const direct = ALL_PLAYABLE_BOTS.find(
      (b) => b.id === botId || b.id === clean || b.id === `legend_${clean}`
    );
    if (direct) return direct;
  }
  const normalized = name.replace(/\s*\(coach\)\s*/i, "").trim().toLowerCase();
  return ALL_PLAYABLE_BOTS.find((b) => b.name.toLowerCase() === normalized) ?? null;
}

function matchCoachFromName(name: string, coachId?: string) {
  if (coachId) {
    const direct = VYUHA_COACHES.find((c) => c.id === coachId);
    if (direct) return direct;
  }
  if (!name.toLowerCase().includes("(coach)")) return null;
  const normalized = name.replace(/\s*\(coach\)\s*/i, "").trim().toLowerCase();
  return VYUHA_COACHES.find((c) => c.name.toLowerCase() === normalized) ?? null;
}

function formatShortTc(g: CloudSavedGame): string {
  if (!g.tcKey || g.tcKey === "∞" || g.tcKey === "0+0") return "∞";
  const parts = g.tcKey.split("+");
  const base = Number(parts[0]);
  const inc = Number(parts[1] ?? 0);
  if (Number.isFinite(base) && base > 0) {
    const mins = Math.round(base / 60);
    return inc > 0 ? `${mins}|${inc}` : `${mins} min`;
  }
  return g.tcKey;
}

function modeShortLabel(game: CloudSavedGame): string {
  if (game.kind === "coach") return "Coach";
  if (game.kind === "friend") return "Friend";
  if (game.kind === "online") return "Online";
  return "Bot";
}

function OpponentKindBadge({
  game,
  side,
}: {
  game: CloudSavedGame;
  side: "w" | "b";
}) {
  // Only badge the opponent row (not yourself).
  if (side === game.playerColor) return null;
  if (game.kind === "coach") {
    return (
      <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
        Coach
      </span>
    );
  }
  if (game.kind === "friend") {
    return (
      <span className="shrink-0 rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800 dark:text-violet-300">
        Friend
      </span>
    );
  }
  if (game.kind === "online") {
    return (
      <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 dark:text-sky-300">
        Player
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded bg-slate-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">
      Bot
    </span>
  );
}

function ModeIcon({ game }: { game: CloudSavedGame }) {
  if (game.kind === "coach") return <GraduationCap className="h-5 w-5 text-amber-500" />;
  if (game.kind === "bot") return <Bot className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />;
  if (game.kind === "friend") return <Users className="h-5 w-5 text-violet-500" />;
  if (game.category === "bullet") return <Zap className="h-5 w-5 text-amber-500" />;
  if (game.category === "blitz") return <Flame className="h-5 w-5 text-orange-500" />;
  return <Timer className="h-5 w-5 text-sky-500" />;
}

function PlayerRowAvatar({
  name,
  photoURL,
  botId,
  coachId,
  isSelf,
}: {
  name: string;
  photoURL?: string | null;
  botId?: string;
  coachId?: string;
  isSelf?: boolean;
}) {
  const coach = matchCoachFromName(name, coachId);
  const bot = !coach ? matchBotFromName(name, botId) : null;

  if (photoURL) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoURL}
        alt=""
        className="h-6 w-6 shrink-0 rounded-md object-cover"
        referrerPolicy="no-referrer"
      />
    );
  }
  if (coach) {
    return (
      <CharacterAvatar
        seed={coach.id}
        accent={coach.accent}
        skin={coach.skin}
        hair={coach.hair}
        outfit={coach.outfit}
        glasses={coach.glasses}
        beard={coach.beard}
        size="xs"
        className="!h-6 !w-6 !rounded-md"
      />
    );
  }
  if (bot) {
    return (
      <CharacterAvatar
        seed={bot.id}
        accent={bot.accent}
        size="xs"
        className="!h-6 !w-6 !rounded-md"
      />
    );
  }
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white ${
        isSelf ? "bg-[var(--accent-jade-solid)]" : "bg-sky-600"
      }`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function AwardIcon({ name, className }: { name: AwardIconKey; className?: string }) {
  switch (name) {
    case "trophy":
      return <Trophy className={className} />;
    case "swords":
      return <Swords className={className} />;
    case "bot":
      return <Bot className={className} />;
    case "crown":
      return <Crown className={className} />;
    case "target":
      return <Target className={className} />;
    case "flame":
      return <Flame className={className} />;
    case "graduation":
      return <GraduationCap className={className} />;
    case "compass":
      return <Compass className={className} />;
    case "users":
      return <Users className={className} />;
    case "zap":
      return <Zap className={className} />;
    case "shield":
      return <Shield className={className} />;
    case "star":
      return <Star className={className} />;
    case "clock":
      return <Clock className={className} />;
    case "scale":
      return <Scale className={className} />;
    case "book":
      return <BookOpen className={className} />;
    default:
      return <Award className={className} />;
  }
}

export function ProfileView({
  myProfile,
  viewedProfile,
  isOwnProfile,
  localGames,
  friends,
  friendRequests = [],
  sentRequests = [],
  presenceMap,
  prefs,
  localBotProgress,
  onBack,
  onSignIn,
  onProfileUpdated,
  onOpenCustomize,
  onReviewGame,
  onOpenFriendProfile,
  onAddFriend,
  onAcceptFriendRequest,
  onCancelFriendRequest,
  onChallengeFriend,
  onMessageFriend,
  onPlayBot,
}: ProfileViewProps) {
  const [tab, setTab] = useState<ProfileTab>("overview");
  const [filter, setFilter] = useState<GameFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOpponent, setSelectedOpponent] = useState<string | null>(null);
  const [rosterTab, setRosterTab] = useState<RosterFilter>("all");
  const [ratingCat, setRatingCat] = useState<RatingCategory>("rapid");
  const [ratingPoints, setRatingPoints] = useState<RatingHistoryPoint[]>([]);
  const [cloudGames, setCloudGames] = useState<CloudSavedGame[]>([]);
  const [directoryPlayers, setDirectoryPlayers] = useState<DirectoryUser[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<"handle" | "uid" | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [awardFilter, setAwardFilter] = useState<AwardCategory | "all">("all");

  const profile = viewedProfile ?? myProfile;
  const uid = profile?.uid;
  const friendUids = useMemo(() => new Set(friends.map((f) => f.uid)), [friends]);
  const sentUids = useMemo(() => new Set(sentRequests.map((s) => s.toUid)), [sentRequests]);
  const incomingByUid = useMemo(() => {
    const m = new Map<string, FriendRequestEntry>();
    for (const r of friendRequests) m.set(r.fromUid, r);
    return m;
  }, [friendRequests]);
  const isFriend = Boolean(uid && friendUids.has(uid));
  const isSent = Boolean(uid && sentUids.has(uid));
  const incomingReq = uid ? incomingByUid.get(uid) ?? null : null;
  const theme = BOARD_THEMES[prefs.boardTheme];

  const copyProfileId = async (kind: "handle" | "uid") => {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(kind === "handle" ? `@${profile.handle}` : profile.uid);
      setCopiedId(kind);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard denials.
    }
  };

  useEffect(() => {
    if (!uid) {
      queueMicrotask(() => setCloudGames([]));
      return;
    }
    let alive = true;
    queueMicrotask(() => {
      if (alive) setCloudGames([]);
    });
    void fetchUserGames(uid, 80)
      .then((rows) => {
        if (alive) setCloudGames(rows);
      })
      .catch(() => {
        if (alive) setCloudGames([]);
      });
    return () => {
      alive = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!uid) {
      queueMicrotask(() => setRatingPoints([]));
      return;
    }
    let alive = true;
    queueMicrotask(() => {
      if (alive) setRatingPoints([]);
    });
    void fetchRatingHistory(uid, ratingCat)
      .then((pts) => {
        if (alive) setRatingPoints(pts);
      })
      .catch(() => {
        if (alive) setRatingPoints([]);
      });
    return () => {
      alive = false;
    };
  }, [uid, ratingCat]);

  useEffect(() => {
    if (!myProfile) return;
    let alive = true;
    void searchDirectoryUsers("")
      .then((list) => {
        if (alive) setDirectoryPlayers(list);
      })
      .catch(() => {
        if (alive) setDirectoryPlayers([]);
      });
    return () => {
      alive = false;
    };
  }, [myProfile]);

  const allGames = useMemo(() => {
    const map = new Map<string, CloudSavedGame>();
    for (const g of cloudGames) map.set(g.gameId, g);
    if (isOwnProfile) {
      for (const lg of localGames) {
        if (!map.has(lg.gameId)) map.set(lg.gameId, lg);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.dateMs - a.dateMs);
  }, [cloudGames, localGames, isOwnProfile]);

  // Aggregate W/D/L record per opponent name (normalized lowercase)
  const recordByName = useMemo(() => {
    const map = new Map<string, { w: number; d: number; l: number; games: number }>();
    for (const g of allGames) {
      const key = g.opponentName.replace(/\s*\(coach\)\s*/i, "").trim().toLowerCase();
      const cur = map.get(key) ?? { w: 0, d: 0, l: 0, games: 0 };
      const res = outcomeMeta(g).score;
      if (res === 1) cur.w += 1;
      else if (res === 0.5) cur.d += 1;
      else cur.l += 1;
      cur.games += 1;
      map.set(key, cur);
    }
    return map;
  }, [allGames]);

  // Merged list of all real players (directory + friends + self fallback)
  const realPlayersList = useMemo(() => {
    const byUid = new Map<string, DirectoryUser>();
    for (const p of directoryPlayers) byUid.set(p.uid, p);
    for (const f of friends) {
      if (!byUid.has(f.uid)) {
        byUid.set(f.uid, {
          uid: f.uid,
          displayName: f.displayName,
          handle: f.handle,
          photoURL: f.photoURL,
          rapid: 1200,
          blitz: 1200,
          bullet: 1200,
        });
      }
    }
    if (myProfile && !byUid.has(myProfile.uid)) {
      byUid.set(myProfile.uid, {
        uid: myProfile.uid,
        displayName: myProfile.displayName,
        handle: myProfile.handle,
        photoURL: myProfile.photoURL,
        country: myProfile.country,
        rapid: myProfile.ratings.rapid,
        blitz: myProfile.ratings.blitz,
        bullet: myProfile.ratings.bullet,
      });
    }
    return Array.from(byUid.values()).sort((a, b) => {
      const aOnline = Boolean(presenceMap[a.uid] || a.uid === myProfile?.uid);
      const bOnline = Boolean(presenceMap[b.uid] || b.uid === myProfile?.uid);
      if (aOnline !== bOnline) return aOnline ? -1 : 1;
      return b.rapid - a.rapid;
    });
  }, [directoryPlayers, friends, myProfile, presenceMap]);

  const filterCounts = useMemo(() => {
    const counts: Record<GameFilter, number> = {
      all: allGames.length,
      online: 0,
      friend: 0,
      bot: 0,
      coach: 0,
      starred: 0,
    };
    for (const g of allGames) {
      if (g.kind in counts) counts[g.kind as GameFilter] += 1;
      if (g.starred) counts.starred += 1;
    }
    return counts;
  }, [allGames]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allGames.filter((g) => {
      if (filter === "starred" && !g.starred) return false;
      if (filter !== "all" && filter !== "starred" && g.kind !== filter) return false;
      if (selectedOpponent) {
        const oppClean = g.opponentName.replace(/\s*\(coach\)\s*/i, "").trim().toLowerCase();
        if (oppClean !== selectedOpponent.toLowerCase()) return false;
      }
      if (q) {
        const hay = `${g.opponentName} ${g.opening ?? ""} ${g.white?.name ?? ""} ${g.black?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allGames, filter, selectedOpponent, searchQuery]);

  const botProg = profile?.botProgress ?? (isOwnProfile ? localBotProgress : {});
  const totalStars = Object.values(botProg).reduce((acc, b) => acc + (b?.stars ?? 0), 0);
  const awards = evaluateAwards(profile, allGames, isOwnProfile ? friends.length : 0);

  const openingStats = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; wins: number }>();
    for (const g of allGames) {
      const key = g.opening ?? (g.openingEco ? `${g.openingEco} ${g.openingName ?? ""}`.trim() : "");
      if (!key) continue;
      const prev = counts.get(key) ?? { name: key, count: 0, wins: 0 };
      prev.count += 1;
      if (outcomeMeta(g).score === 1) prev.wins += 1;
      counts.set(key, prev);
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [allGames]);

  const avgAccuracy = useMemo(() => {
    const vals: number[] = [];
    for (const g of allGames) {
      const acc = g.playerColor === "w" ? g.whiteAccuracy : g.blackAccuracy;
      if (typeof acc === "number") vals.push(acc);
    }
    if (!vals.length) return null;
    return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  }, [allGames]);

  const toggleStar = async (g: CloudSavedGame) => {
    if (!isOwnProfile || !uid) return;
    const prevVal = Boolean(g.starred);
    const next = !prevVal;
    setCloudGames((prev) => prev.map((x) => (x.gameId === g.gameId ? { ...x, starred: next } : x)));
    const ok = await toggleStarredGame(uid, g.gameId, next);
    if (!ok) {
      setCloudGames((prev) => prev.map((x) => (x.gameId === g.gameId ? { ...x, starred: prevVal } : x)));
    }
  };

  const joinedTs = profile?.joinedAt ?? profile?.createdAt;
  const joinedLabel = joinedTs
    ? new Date(joinedTs).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : "Member";
  const onlineNow = uid ? Boolean(presenceMap[uid] || isOwnProfile) : false;

  const renderGamesTable = (
    rows: CloudSavedGame[],
    opts?: { headerTitle?: string; onSeeMore?: () => void }
  ) => (
    <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] shadow-[0_6px_22px_-16px_rgba(15,23,42,0.22)]">
      {opts?.headerTitle && (
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
          <h2 className="text-sm font-bold tracking-tight">{opts.headerTitle}</h2>
        </div>
      )}
      {rows.length === 0 ? (
        <div className="px-5 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
          {selectedOpponent ? (
            <div className="space-y-2">
              <p>No games played against this opponent yet.</p>
              <button
                type="button"
                onClick={() => setSelectedOpponent(null)}
                className="btn-tactile rounded-lg bg-emerald-500/12 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-[var(--accent-jade-solid)] hover:text-white dark:text-emerald-200"
              >
                Show all games
              </button>
            </div>
          ) : (
            "No games logged in this filter yet. Play a match to build your archive!"
          )}
        </div>
      ) : (
        <>
          {/* Mobile Stacked Match Cards */}
          <div className="divide-y divide-[var(--border-hairline)] sm:hidden">
            {rows.map((g) => {
              const out = outcomeMeta(g);
              const chipGlyph = out.label === "WIN" ? "+" : out.label === "LOSS" ? "−" : "=";
              const chipCls =
                out.label === "WIN"
                  ? "bg-[var(--accent-jade-solid)] text-white"
                  : out.label === "LOSS"
                  ? "bg-rose-600 text-white"
                  : "bg-slate-500 text-white";
              const oppSide: "w" | "b" = g.playerColor === "w" ? "b" : "w";
              const oppSeat = oppSide === "w" ? g.white : g.black;
              const oppName = oppSeat?.name ?? g.opponentName;
              const oppRating = oppSeat?.rating ?? g.opponentRating;
              const oppPhoto = oppSeat?.photoURL ?? g.opponentPhoto;
              const oppUid = oppSeat?.uid;
              return (
                <div key={g.gameId} className="flex items-center gap-2.5 px-3 py-2.5 text-xs">
                  <div className="flex w-9 shrink-0 flex-col items-center gap-0.5">
                    <ModeIcon game={g} />
                    <span className="font-mono text-[10px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                      {formatShortTc(g)}
                    </span>
                  </div>
                  <PlayerRowAvatar
                    name={oppName}
                    photoURL={oppPhoto}
                    botId={oppSeat?.botId}
                    coachId={g.coachId}
                    isSelf={false}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {oppUid && oppUid !== profile?.uid ? (
                        <button
                          type="button"
                          onClick={() => onOpenFriendProfile(oppUid)}
                          className="truncate font-semibold hover:text-emerald-600 dark:hover:text-emerald-400"
                        >
                          {oppName}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onReviewGame(g, uid)}
                          className="truncate text-left font-semibold hover:text-emerald-600 dark:hover:text-emerald-400"
                        >
                          {oppName}
                        </button>
                      )}
                      <span className="shrink-0 font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                        ({oppRating})
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                      <OpponentKindBadge game={g} side={oppSide} />
                      <span>{g.movesCount ?? Math.ceil((g.plyCount ?? 0) / 2)}m</span>
                      <span>
                        {new Date(g.dateMs).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-[5px] font-mono text-[11px] font-bold leading-none ${chipCls}`}
                      title={out.label}
                    >
                      {chipGlyph}
                    </span>
                    <button
                      type="button"
                      onClick={() => onReviewGame(g, uid)}
                      className="btn-tactile rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[10.5px] font-semibold text-emerald-800 ring-1 ring-inset ring-[var(--border-hairline)] dark:text-emerald-200"
                    >
                      Review
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[580px] text-left text-xs">
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <tr>
                <th className="w-[68px] px-3 py-2.5" aria-label="Mode" />
                <th className="px-2 py-2.5">Players</th>
                <th className="px-2 py-2.5 text-center">Result</th>
                <th className="px-2 py-2.5 text-center">Accuracy</th>
                <th className="px-2 py-2.5 text-center">Moves</th>
                <th className="px-2 py-2.5 text-right">Date</th>
                <th className="w-10 px-3 py-2.5" aria-label="Favorite" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {rows.map((g) => {
                const out = outcomeMeta(g);
                const lower = g.result.toLowerCase();
                const isDraw = out.label === "DRAW";
                const whiteWon =
                  !isDraw && (lower === "1-0" || lower.includes("white wins"));
                const wScore = isDraw ? "½" : whiteWon ? "1" : "0";
                const bScore = isDraw ? "½" : whiteWon ? "0" : "1";
                const chipGlyph = out.label === "WIN" ? "+" : out.label === "LOSS" ? "−" : "=";
                const chipCls =
                  out.label === "WIN"
                    ? "bg-[var(--accent-jade-solid)] text-white"
                    : out.label === "LOSS"
                    ? "bg-rose-600 text-white"
                    : "bg-slate-500 text-white";
                const hasAcc =
                  typeof g.whiteAccuracy === "number" && typeof g.blackAccuracy === "number";

                const oppName = g.opponentName;
                const meName = profile?.displayName ?? "You";
                const meRating =
                  g.ratingBefore ??
                  profile?.ratings[
                    g.category && g.category !== "unlimited" ? g.category : "rapid"
                  ] ??
                  1200;
                const whiteLabel = g.white?.name ?? (g.playerColor === "w" ? meName : oppName);
                const whiteRating =
                  g.white?.rating ?? (g.playerColor === "w" ? meRating : g.opponentRating);
                const whitePhoto =
                  g.white?.photoURL ??
                  (g.playerColor === "w" ? profile?.photoURL : g.opponentPhoto);
                const whiteUid =
                  g.white?.uid ?? (g.playerColor === "w" ? profile?.uid : undefined);
                const blackLabel = g.black?.name ?? (g.playerColor === "b" ? meName : oppName);
                const blackRating =
                  g.black?.rating ?? (g.playerColor === "b" ? meRating : g.opponentRating);
                const blackPhoto =
                  g.black?.photoURL ??
                  (g.playerColor === "b" ? profile?.photoURL : g.opponentPhoto);
                const blackUid =
                  g.black?.uid ?? (g.playerColor === "b" ? profile?.uid : undefined);

                return (
                  <tr
                    key={g.gameId}
                    className="transition-colors hover:bg-[var(--surface-subtle)]/45"
                  >
                    <td className="px-3 py-3 text-center align-middle">
                      <div
                        className="flex flex-col items-center justify-center gap-0.5"
                        title={`${modeShortLabel(g)} · ${formatShortTc(g)}`}
                      >
                        <ModeIcon game={g} />
                        <span className="font-mono text-[10px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                          {formatShortTc(g)}
                        </span>
                      </div>
                    </td>

                    <td className="px-2 py-2.5 align-middle">
                      <div className="space-y-1 text-[12px]">
                        <div className="flex items-center gap-2">
                          <PlayerRowAvatar
                            name={whiteLabel}
                            photoURL={whitePhoto}
                            botId={g.white?.botId}
                            coachId={g.playerColor === "b" ? g.coachId : undefined}
                            isSelf={g.playerColor === "w"}
                          />
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#f4f0e6] ring-1 ring-black/25 dark:ring-white/30"
                          />
                          {whiteUid && whiteUid !== profile?.uid ? (
                            <button
                              type="button"
                              onClick={() => onOpenFriendProfile(whiteUid)}
                              className="truncate font-semibold hover:text-emerald-600 hover:underline dark:hover:text-emerald-400"
                            >
                              {whiteLabel}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onReviewGame(g, uid)}
                              className="truncate text-left font-semibold hover:text-emerald-600 dark:hover:text-emerald-400"
                            >
                              {whiteLabel}
                            </button>
                          )}
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            ({whiteRating})
                          </span>
                          <OpponentKindBadge game={g} side="w" />
                        </div>
                        <div className="flex items-center gap-2">
                          <PlayerRowAvatar
                            name={blackLabel}
                            photoURL={blackPhoto}
                            botId={g.black?.botId}
                            coachId={g.playerColor === "w" ? g.coachId : undefined}
                            isSelf={g.playerColor === "b"}
                          />
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#334155] ring-1 ring-black/20 dark:bg-[#1e293b] dark:ring-white/30"
                          />
                          {blackUid && blackUid !== profile?.uid ? (
                            <button
                              type="button"
                              onClick={() => onOpenFriendProfile(blackUid)}
                              className="truncate font-semibold hover:text-emerald-600 hover:underline dark:hover:text-emerald-400"
                            >
                              {blackLabel}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onReviewGame(g, uid)}
                              className="truncate text-left font-semibold hover:text-emerald-600 dark:hover:text-emerald-400"
                            >
                              {blackLabel}
                            </button>
                          )}
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            ({blackRating})
                          </span>
                          <OpponentKindBadge game={g} side="b" />
                        </div>
                      </div>
                    </td>

                    <td className="px-2 py-2.5 text-center align-middle">
                      <div className="inline-flex items-center gap-2">
                        <span className="flex flex-col font-mono text-[11.5px] font-bold leading-snug tabular-nums">
                          <span>{wScore}</span>
                          <span>{bScore}</span>
                        </span>
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-[4px] font-mono text-[11px] font-bold leading-none ${chipCls}`}
                          title={out.label}
                        >
                          {chipGlyph}
                        </span>
                      </div>
                    </td>

                    <td className="px-2 py-2.5 text-center align-middle">
                      {hasAcc ? (
                        <button
                          type="button"
                          onClick={() => onReviewGame(g, uid)}
                          title="Open cached game review"
                          className="inline-flex flex-col font-mono text-[11px] font-semibold leading-snug text-slate-700 tabular-nums hover:text-emerald-600 dark:text-slate-200 dark:hover:text-emerald-400"
                        >
                          <span>{g.whiteAccuracy!.toFixed(1)}</span>
                          <span>{g.blackAccuracy!.toFixed(1)}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onReviewGame(g, uid)}
                          className="btn-tactile rounded-lg bg-[var(--surface-subtle)] px-3 py-1.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-[var(--border-hairline)] hover:bg-[var(--accent-jade-solid)] hover:text-white hover:ring-[var(--accent-jade-solid)] dark:text-emerald-200"
                        >
                          Review
                        </button>
                      )}
                    </td>

                    <td className="px-2 py-2.5 text-center align-middle font-mono text-[11.5px] text-slate-700 tabular-nums dark:text-slate-300">
                      {g.movesCount ?? Math.ceil((g.plyCount ?? 0) / 2)}
                    </td>

                    <td className="whitespace-nowrap px-2 py-2.5 text-right align-middle text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {new Date(g.dateMs).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>

                    <td className="px-3 py-2.5 text-right align-middle">
                      {isOwnProfile && uid && (
                        <button
                          type="button"
                          aria-label={g.starred ? "Unstar game" : "Star game"}
                          onClick={() => void toggleStar(g)}
                          className="btn-tactile rounded-lg p-1 hover:bg-[var(--surface-subtle)]"
                        >
                          <Heart
                            className={`h-4 w-4 ${
                              g.starred ? "fill-rose-500 text-rose-500" : "text-slate-400"
                            }`}
                          />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
      {opts?.onSeeMore && (
        <button
          type="button"
          onClick={opts.onSeeMore}
          className="flex w-full items-center justify-center gap-1 border-t border-[var(--border-hairline)] py-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-[var(--surface-subtle)]/70 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
        >
          See More
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <div className="anim-panel-reveal mx-auto w-full max-w-6xl flex-1 space-y-4 px-3 py-4 sm:px-5 lg:py-6">
      {/* Back to Board */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="btn-tactile flex items-center gap-1.5 rounded-xl bg-[var(--surface-panel)] px-3 py-1.5 text-xs font-semibold shadow-sm ring-1 ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Board
        </button>
      </div>

      {/* Profile Header Card */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5 shadow-[0_8px_28px_-20px_rgba(15,23,42,0.22)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            {profile?.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.photoURL}
                alt=""
                className="h-20 w-20 shrink-0 rounded-2xl object-cover ring-2 ring-emerald-500/35"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-emerald-600/20 text-3xl font-bold text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300">
                {profile ? profile.displayName.slice(0, 1).toUpperCase() : "G"}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-2xl font-bold tracking-[-0.025em]">
                  {profile ? profile.handle : "guest_player"}
                </h1>
                {profile?.country && (
                  <span className="text-lg" aria-label={profile.country}>
                    {countryFlag(profile.country)}
                  </span>
                )}
              </div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {profile ? profile.displayName : "Guest Player"}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {profile?.bio || (isOwnProfile ? "Add a status bio in Edit Profile" : "Playing on Vyuha")}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span>Joined {joinedLabel}</span>
                <span>{isOwnProfile ? `${friends.length} Friends` : `${allGames.length} Games`}</span>
                <span>{allGames.length} Played</span>
                <span className={onlineNow ? "font-semibold text-emerald-600 dark:text-emerald-400" : ""}>
                  {onlineNow ? "● Online now" : "Offline"}
                </span>
                {profile && (
                  <>
                    <button
                      type="button"
                      onClick={() => void copyProfileId("handle")}
                      title="Copy @handle for friend search"
                      className="btn-tactile inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200"
                    >
                      {copiedId === "handle" ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      @{profile.handle}
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyProfileId("uid")}
                      title={`Copy User ID: ${profile.uid}`}
                      className="btn-tactile inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200"
                    >
                      {copiedId === "uid" ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      UID: {profile.uid.slice(0, 8)}…
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Header Actions */}
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              {!profile ? (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => {
                    setSignInError(null);
                    setSigningIn(true);
                    void onSignIn()
                      .catch((e: unknown) => {
                        setSignInError(
                          e instanceof Error ? e.message : "Google sign-in failed. Please try again."
                        );
                      })
                      .finally(() => setSigningIn(false));
                  }}
                  className="instrument-cta rounded-xl px-4 py-2 text-xs font-bold disabled:cursor-wait disabled:opacity-60"
                >
                  {signingIn ? "Waiting for browser…" : "Sign in with Google"}
                </button>
              ) : isOwnProfile ? (
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="btn-tactile flex items-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-semibold ring-1 ring-[var(--border-hairline)] hover:opacity-90"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Profile
              </button>
            ) : (
              <>
                {isFriend ? (
                  <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/12 px-3 py-2 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-500/30 dark:text-emerald-300">
                    <Check className="h-3.5 w-3.5" />
                    Friends
                  </span>
                ) : incomingReq && onAcceptFriendRequest ? (
                  <button
                    type="button"
                    onClick={() => onAcceptFriendRequest(incomingReq)}
                    className="instrument-cta flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Accept Request
                  </button>
                ) : isSent && onCancelFriendRequest ? (
                  <button
                    type="button"
                    onClick={() => onCancelFriendRequest(profile.uid)}
                    className="btn-tactile rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-[var(--border-hairline)] hover:text-rose-600 dark:text-slate-300"
                  >
                    Request Sent (Cancel)
                  </button>
                ) : (
                  onAddFriend && (
                    <button
                      type="button"
                      onClick={() => onAddFriend(profile.uid)}
                      className="instrument-cta flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add Friend
                    </button>
                  )
                )}
                {onChallengeFriend && (
                  <button
                    type="button"
                    onClick={() => onChallengeFriend(profile.uid)}
                    className="btn-tactile flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <Swords className="h-3.5 w-3.5" />
                    Challenge
                  </button>
                )}
                {onMessageFriend && isFriend && (
                  <button
                    type="button"
                    onClick={() =>
                      onMessageFriend({
                        uid: profile.uid,
                        displayName: profile.displayName,
                        handle: profile.handle,
                        photoURL: profile.photoURL,
                        since: Date.now(),
                      })
                    }
                    className="btn-tactile flex items-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-semibold ring-1 ring-[var(--border-hairline)]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Message
                  </button>
                )}
              </>
            )}
            </div>
            {signInError && (
              <p
                role="alert"
                className="max-w-xs rounded-lg bg-rose-500/12 px-2.5 py-1.5 text-[11px] font-medium text-rose-800 ring-1 ring-inset ring-rose-500/25 dark:text-rose-200"
              >
                {signInError}
              </p>
            )}
          </div>
        </div>

        {/* Profile Sub-Tabs */}
        <div
          role="tablist"
          aria-label="Profile sections"
          className="mt-4 flex flex-nowrap gap-1 overflow-x-auto border-t border-[var(--border-hairline)] pt-3 text-xs font-semibold sm:mt-5"
        >
          {(["overview", "games", "stats", "friends", "awards"] as ProfileTab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`btn-tactile shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 capitalize transition-colors ${
                tab === t
                  ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
                  : "text-slate-500 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              {t === "games" ? `Games (${allGames.length})` : t}
            </button>
          ))}
        </div>
      </div>

      {/* Overview Tab */}
      {tab === "overview" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_280px]">
          <div className="space-y-4">
            {/* Rating Progression Card */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 shadow-[0_6px_22px_-16px_rgba(15,23,42,0.2)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {ratingCat === "bullet" && <Zap className="h-4 w-4 text-amber-500" />}
                  {ratingCat === "blitz" && <Flame className="h-4 w-4 text-orange-500" />}
                  {ratingCat === "rapid" && <Timer className="h-4 w-4 text-emerald-500" />}
                  <div>
                    <div className="text-xs font-semibold capitalize text-slate-500 dark:text-slate-400">
                      {ratingCat}
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-bold tabular-nums">
                        {profile?.ratings[ratingCat] ?? 1200}
                      </span>
                      {profile?.peakRatings?.[ratingCat] && (
                        <span className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                          Peak {profile.peakRatings[ratingCat]}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex gap-1 rounded-lg bg-[var(--surface-subtle)] p-0.5 text-[11px] font-semibold">
                  {(["bullet", "blitz", "rapid"] as RatingCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setRatingCat(cat)}
                      className={`rounded-md px-2.5 py-1 capitalize ${
                        ratingCat === cat ? "bg-[var(--surface-elevated)] shadow-sm" : "opacity-65"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-2">
                <RatingTrendChart
                  points={ratingPoints}
                  currentRating={profile?.ratings[ratingCat] ?? 1200}
                />
              </div>
            </div>

            {/* Recent Games Card */}
            {renderGamesTable(allGames.slice(0, 5), {
              headerTitle: `Game History (${allGames.length})`,
              onSeeMore: () => setTab("games"),
            })}
          </div>

          {/* Right Companion Column */}
          <div className="space-y-4">
            <button
              type="button"
              onClick={onOpenCustomize}
              className="btn-tactile block w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 text-left shadow-sm hover:border-emerald-500/40"
            >
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span>{isOwnProfile ? "Your theme" : "Board theme"}</span>
                <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                  {theme.label} · {prefs.boardFinish}
                </span>
              </div>
              <div className="relative grid grid-cols-4 grid-rows-2 overflow-hidden rounded-lg ring-1 ring-black/15">
                {prefs.boardFinish !== "clean" && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 z-10 board-finish-${prefs.boardFinish}`}
                  />
                )}
                {(["bq", "bb", "bn", "bp", "wk", "wr", "wq", "wn"] as const).map((code, idx) => {
                  const isLight = (Math.floor(idx / 4) + (idx % 4)) % 2 === 0;
                  return (
                    <div
                      key={code}
                      className="flex aspect-square items-center justify-center"
                      style={{ backgroundColor: isLight ? theme.light : theme.dark }}
                    >
                      <ChessPiece
                        code={code}
                        pieceSet={prefs.pieceSet}
                        className="relative z-20 h-[85%] w-[85%]"
                      />
                    </div>
                  );
                })}
              </div>
            </button>

            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Bot Mastery</span>
                <span className="flex items-center gap-1 font-mono text-[11px] text-amber-500 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400" />
                  {totalStars} / {TOTAL_BOT_COUNT * 3}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                <div
                  className="h-full origin-left rounded-full bg-amber-400 transition-transform"
                  style={{
                    transform: `scaleX(${Math.min(1, Math.max(0.02, totalStars / (TOTAL_BOT_COUNT * 3)))})`,
                  }}
                />
              </div>
            </div>

            {isOwnProfile && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-sm">
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span>Friends ({friends.length})</span>
                <button
                  type="button"
                  onClick={() => setTab("friends")}
                  className="text-[10.5px] text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  All
                </button>
              </div>
              {friends.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Add friends from the left rail to challenge them directly.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {friends.slice(0, 8).map((f) => (
                    <button
                      key={f.uid}
                      type="button"
                      title={f.displayName}
                      onClick={() => onOpenFriendProfile(f.uid)}
                      className="relative"
                    >
                      {f.photoURL ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={f.photoURL}
                          alt={f.displayName}
                          className="h-9 w-9 rounded-xl object-cover ring-1 ring-[var(--border-hairline)]"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-xs font-bold text-white">
                          {f.displayName.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      {presenceMap[f.uid] && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--surface-panel)]" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
            )}

            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-sm">
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span>
                  Awards ({awards.filter((a) => a.unlocked).length}/{awards.length})
                </span>
                <button
                  type="button"
                  onClick={() => setTab("awards")}
                  className="text-[10.5px] text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  View
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[...awards]
                  .sort((a, b) => Number(b.unlocked) - Number(a.unlocked))
                  .slice(0, 8)
                  .map((a) => (
                    <span
                      key={a.id}
                      title={`${a.title}: ${a.description}`}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        a.unlocked ? "text-white shadow-sm" : "bg-[var(--surface-subtle)] opacity-35"
                      }`}
                      style={a.unlocked ? { backgroundColor: a.accent } : undefined}
                    >
                      <AwardIcon name={a.icon} className="h-4 w-4" />
                    </span>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Games Tab — Table + Bots & Real Players Roster */}
      {tab === "games" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_292px]">
          <div className="min-w-0 space-y-3">
            {/* Filter Pills + Search */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
                {(["all", "online", "friend", "bot", "coach", "starred"] as GameFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`btn-tactile rounded-lg px-2.5 py-1.5 capitalize ${
                      filter === f
                        ? "bg-[var(--accent-jade-solid)] text-white shadow-sm"
                        : "bg-[var(--surface-panel)] text-slate-600 ring-1 ring-inset ring-[var(--border-hairline)] hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                    }`}
                  >
                    {f}{" "}
                    <span className="font-mono text-[10px] opacity-80 tabular-nums">
                      {filterCounts[f]}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 rounded-xl bg-[var(--surface-panel)] px-2.5 py-1.5 ring-1 ring-[var(--border-hairline)]">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search games…"
                  className="w-36 bg-transparent text-xs outline-none placeholder:text-slate-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {selectedOpponent && (
              <div className="flex items-center justify-between rounded-xl bg-emerald-500/12 px-3 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-500/30 dark:text-emerald-300">
                <span>Showing games vs {selectedOpponent}</span>
                <button
                  type="button"
                  onClick={() => setSelectedOpponent(null)}
                  className="flex items-center gap-1 hover:underline"
                >
                  Clear <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {renderGamesTable(filteredGames)}
          </div>

          {/* Bots & Real Players Roster Sidebar */}
          <aside className="flex max-h-[680px] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] shadow-[0_6px_22px_-16px_rgba(15,23,42,0.2)]">
            <div className="border-b border-[var(--border-hairline)] p-3 pb-2.5">
              <h2 className="text-sm font-bold tracking-tight">Bots &amp; Real Players</h2>
              <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-subtle)] p-0.5 text-[11px] font-semibold">
                {(
                  [
                    ["all", "All"],
                    ["players", `Players (${realPlayersList.length})`],
                    ["bots", `Bots (${TOTAL_BOT_COUNT})`],
                  ] as Array<[RosterFilter, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setRosterTab(id)}
                    className={`rounded-md py-1 transition-colors ${
                      rosterTab === id
                        ? "bg-[var(--surface-elevated)] text-slate-900 shadow-sm dark:text-white"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-2.5 text-xs">
              {/* Real Players Directory */}
              {(rosterTab === "all" || rosterTab === "players") && (
                <div className="space-y-1">
                  <div className="px-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Real players ({realPlayersList.length})
                  </div>
                  {realPlayersList.length === 0 ? (
                    <p className="px-2 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                      Sign in with Google to browse players online.
                    </p>
                  ) : (
                    realPlayersList.map((p) => {
                      const isSelf = p.uid === myProfile?.uid;
                      const online = Boolean(presenceMap[p.uid] || isSelf);
                      const rec = recordByName.get(p.displayName.toLowerCase());
                      const isSelected = selectedOpponent?.toLowerCase() === p.displayName.toLowerCase();
                      return (
                        <div
                          key={p.uid}
                          className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition-colors ${
                            isSelected
                              ? "bg-emerald-500/15 ring-1 ring-emerald-500/40"
                              : "hover:bg-[var(--surface-subtle)]/75"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedOpponent(isSelected ? null : p.displayName)
                            }
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <span className="relative shrink-0">
                              {p.photoURL ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={p.photoURL}
                                  alt=""
                                  className="h-8 w-8 rounded-lg object-cover ring-1 ring-[var(--border-hairline)]"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600 text-xs font-bold text-white">
                                  {p.displayName.slice(0, 1).toUpperCase()}
                                </span>
                              )}
                              {online && (
                                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--surface-panel)]" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 truncate font-bold leading-tight">
                                <span className="truncate">{p.displayName}</span>
                                {isSelf && (
                                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="truncate font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                                @{p.handle} · {p.rapid}
                                {rec ? ` · ${rec.w}-${rec.d}-${rec.l}` : ""}
                              </div>
                            </div>
                          </button>
                          {!isSelf && (
                            <div className="flex shrink-0 items-center gap-1">
                              {!friendUids.has(p.uid) && !sentUids.has(p.uid) && !incomingByUid.has(p.uid) && onAddFriend && (
                                <button
                                  type="button"
                                  title={`Add ${p.displayName}`}
                                  aria-label={`Add ${p.displayName}`}
                                  onClick={() => onAddFriend(p.uid)}
                                  className="btn-tactile rounded-lg bg-[var(--surface-subtle)] p-1.5 text-emerald-700 hover:bg-[var(--accent-jade-solid)] hover:text-white dark:text-emerald-300"
                                >
                                  <UserPlus className="h-3 w-3" />
                                </button>
                              )}
                              {incomingByUid.has(p.uid) && onAcceptFriendRequest && (
                                <button
                                  type="button"
                                  title={`Accept ${p.displayName}`}
                                  aria-label={`Accept ${p.displayName}`}
                                  onClick={() => onAcceptFriendRequest(incomingByUid.get(p.uid)!)}
                                  className="instrument-cta rounded-lg px-1.5 py-1 text-[10px] font-bold"
                                >
                                  Accept
                                </button>
                              )}
                              {sentUids.has(p.uid) && (
                                <span className="rounded-md bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                                  Sent
                                </span>
                              )}
                              {onChallengeFriend && (
                                <button
                                  type="button"
                                  title={`Challenge ${p.displayName}`}
                                  aria-label={`Challenge ${p.displayName}`}
                                  onClick={() => onChallengeFriend(p.uid)}
                                  className="btn-tactile rounded-lg bg-emerald-500/15 p-1.5 text-emerald-700 hover:bg-[var(--accent-jade-solid)] hover:text-white dark:text-emerald-300"
                                >
                                  <Swords className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* All Playable Vyuha Bots & World Champions */}
              {(rosterTab === "all" || rosterTab === "bots") && (
                <div className="space-y-1">
                  <div className="px-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Vyuha bots &amp; champions ({TOTAL_BOT_COUNT})
                  </div>
                  {ALL_PLAYABLE_BOTS.map((b) => {
                    const rec = recordByName.get(b.name.toLowerCase());
                    const stars = botProg[b.id]?.stars ?? 0;
                    const isSelected = selectedOpponent?.toLowerCase() === b.name.toLowerCase();
                    return (
                      <div
                        key={b.id}
                        className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition-colors ${
                          isSelected
                            ? "bg-emerald-500/15 ring-1 ring-emerald-500/40"
                            : "hover:bg-[var(--surface-subtle)]/75"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedOpponent(isSelected ? null : b.name)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <CharacterAvatar seed={b.id} accent={b.accent} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate font-bold leading-tight">
                              <span className="truncate">{b.name}</span>
                              <span className="font-mono text-[10px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                                {b.elo}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                              <span className="truncate font-mono tabular-nums">
                                {rec ? `${rec.w}W ${rec.d}D ${rec.l}L` : b.style}
                              </span>
                              {stars > 0 && (
                                <span className="flex shrink-0 items-center">
                                  {Array.from({ length: stars }).map((_, i) => (
                                    <Star key={i} className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                                  ))}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                        {onPlayBot && (
                          <button
                            type="button"
                            title={`Play ${b.name}`}
                            aria-label={`Play ${b.name}`}
                            onClick={() => onPlayBot(b.id)}
                            className="btn-tactile shrink-0 rounded-lg bg-[var(--surface-subtle)] p-1.5 text-emerald-700 hover:bg-[var(--accent-jade-solid)] hover:text-white dark:text-emerald-300"
                          >
                            <Play className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Stats Tab */}
      {tab === "stats" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 text-xs shadow-sm">
            <h3 className="mb-3 text-sm font-bold">Lifetime Summary</h3>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-emerald-500/12 p-3">
                <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {profile?.stats.wins ?? 0}
                </div>
                <div className="text-[11px] font-medium opacity-75">Wins</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] p-3">
                <div className="font-mono text-2xl font-bold tabular-nums">{profile?.stats.draws ?? 0}</div>
                <div className="text-[11px] font-medium opacity-75">Draws</div>
              </div>
              <div className="rounded-xl bg-rose-500/12 p-3">
                <div className="font-mono text-2xl font-bold text-rose-700 tabular-nums dark:text-rose-400">
                  {profile?.stats.losses ?? 0}
                </div>
                <div className="text-[11px] font-medium opacity-75">Losses</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--surface-subtle)]/65 px-3 py-2">
              <span className="font-medium">Average reviewed accuracy</span>
              <span className="font-mono font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                {avgAccuracy !== null ? `${avgAccuracy}%` : "—"}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 text-xs shadow-sm">
            <h3 className="mb-3 text-sm font-bold">Top Openings</h3>
            {openingStats.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">Play more games to see your opening repertoire.</p>
            ) : (
              <div className="space-y-2">
                {openingStats.map((o) => (
                  <div key={o.name} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-subtle)]/60 px-2.5 py-2">
                    <span className="truncate font-semibold">{o.name}</span>
                    <span className="shrink-0 font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                      {o.count}g · {Math.round((o.wins / o.count) * 100)}% W
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Friends Tab */}
      {tab === "friends" && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {!isOwnProfile ? (
            <div className="col-span-full rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--surface-panel)] p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Friends lists are private to each player.
            </div>
          ) : friends.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--surface-panel)] p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No friends added yet. Use the Friends icon at the bottom of the left rail to search and send requests!
            </div>
          ) : (
            friends.map((f) => (
              <div
                key={f.uid}
                className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3 shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => onOpenFriendProfile(f.uid)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className="relative shrink-0">
                    {f.photoURL ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.photoURL} alt="" className="h-10 w-10 rounded-xl object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-sm font-bold text-white">
                        {f.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    {presenceMap[f.uid] && (
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--surface-panel)]" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{f.displayName}</p>
                    <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">@{f.handle}</p>
                  </div>
                </button>
                {onChallengeFriend && (
                  <button
                    type="button"
                    aria-label={`Challenge ${f.displayName}`}
                    onClick={() => onChallengeFriend(f.uid)}
                    className="btn-tactile rounded-lg bg-emerald-500/15 p-2 text-emerald-700 hover:bg-[var(--accent-jade-solid)] hover:text-white dark:text-emerald-400"
                  >
                    <Swords className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Awards Tab */}
      {tab === "awards" && (() => {
        const unlockedCount = awards.filter((a) => a.unlocked).length;
        const totalPct = awards.length > 0 ? Math.round((unlockedCount / awards.length) * 100) : 0;
        const visibleAwards =
          awardFilter === "all" ? awards : awards.filter((a) => a.category === awardFilter);
        const rarityStyle: Record<AwardRarity, string> = {
          common: "bg-slate-500/12 text-slate-700 dark:text-slate-300",
          rare: "bg-sky-500/14 text-sky-800 dark:text-sky-200",
          epic: "bg-violet-500/14 text-violet-800 dark:text-violet-200",
          legendary: "bg-amber-500/16 text-amber-800 dark:text-amber-200",
        };
        const rarityCounts = (["common", "rare", "epic", "legendary"] as AwardRarity[]).map(
          (r) => ({
            rarity: r,
            got: awards.filter((a) => a.rarity === r && a.unlocked).length,
            total: awards.filter((a) => a.rarity === r).length,
          })
        );
        return (
          <div className="space-y-4">
            {/* Summary Progress Banner */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold">
                    Achievements ({unlockedCount} / {awards.length})
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Tracked automatically from your matches, bot mastery, ratings, and classical coach games.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold">
                  {rarityCounts.map(({ rarity, got, total }) => (
                    <span
                      key={rarity}
                      className={`rounded-md px-2 py-0.5 tabular-nums ${rarityStyle[rarity]}`}
                    >
                      {AWARD_RARITY_LABEL[rarity]} {got}/{total}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                <div
                  className="h-full origin-left rounded-full bg-emerald-600 transition-transform duration-300 dark:bg-emerald-500"
                  style={{ transform: `scaleX(${Math.max(0.015, totalPct / 100)})` }}
                />
              </div>
              {/* Category Filter Pills */}
              <div
                role="tablist"
                aria-label="Achievement categories"
                className="mt-3 flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 text-[11px] font-semibold"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={awardFilter === "all"}
                  onClick={() => setAwardFilter("all")}
                  className={`btn-tactile shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 transition-colors ${
                    awardFilter === "all"
                      ? "bg-[var(--accent-jade-solid)] text-white"
                      : "bg-[var(--surface-subtle)] text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  All ({awards.length})
                </button>
                {(Object.keys(AWARD_CATEGORY_META) as AwardCategory[]).map((cat) => {
                  const catItems = awards.filter((a) => a.category === cat);
                  const catDone = catItems.filter((a) => a.unlocked).length;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={awardFilter === cat}
                      onClick={() => setAwardFilter(cat)}
                      className={`btn-tactile shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 transition-colors ${
                        awardFilter === cat
                          ? "bg-[var(--accent-jade-solid)] text-white"
                          : "bg-[var(--surface-subtle)] text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                      }`}
                    >
                      {AWARD_CATEGORY_META[cat].label} ({catDone}/{catItems.length})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Achievements Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {visibleAwards.map((a) => (
                <div
                  key={a.id}
                  className={`flex flex-col rounded-2xl border p-4 text-xs shadow-sm transition-colors ${
                    a.unlocked
                      ? "border-emerald-500/35 bg-[var(--surface-panel)]"
                      : "border-[var(--border-hairline)] bg-[var(--surface-panel)]/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${
                        a.unlocked ? "" : "opacity-45"
                      }`}
                      style={{ backgroundColor: a.unlocked ? a.accent : "#475569" }}
                    >
                      <AwardIcon name={a.icon} className="h-5 w-5" />
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                        rarityStyle[a.rarity]
                      }`}
                    >
                      {AWARD_RARITY_LABEL[a.rarity]}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <h4 className="font-bold">{a.title}</h4>
                    {a.unlocked && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-label="Unlocked"
                      />
                    )}
                  </div>
                  <p className="mt-0.5 flex-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {a.description}
                  </p>
                  <div className="mt-3 space-y-1">
                    <div className="flex items-center justify-between font-mono text-[10px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                      <span>{a.unlocked ? "Unlocked" : "Progress"}</span>
                      <span>
                        {a.current}/{a.target}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                      <div
                        className="h-full origin-left rounded-full transition-transform duration-300"
                        style={{
                          transform: `scaleX(${Math.max(0.02, a.pct / 100)})`,
                          backgroundColor: a.unlocked ? a.accent : "#64748b",
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {profile && isOwnProfile && editOpen && (
        <EditProfileModal
          key={`${profile.uid}-${profile.lastSeen}`}
          open={editOpen}
          profile={profile}
          onSaved={onProfileUpdated}
          onClose={() => setEditOpen(false)}
        />
      )}
    </div>
  );
}
