"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Award,
  Flame,
  Heart,
  MessageSquare,
  Pencil,
  Sparkles,
  Star,
  Swords,
  Timer,
  UserPlus,
  Zap,
} from "lucide-react";
import { ChessPiece } from "./pieces";
import { EditProfileModal } from "./EditProfileModal";
import { RatingTrendChart } from "./RatingTrendChart";
import { evaluateAwards } from "@/lib/awards";
import { fetchRatingHistory, fetchUserGames, toggleStarredGame } from "@/lib/historyService";
import {
  BotProgressEntry,
  CloudSavedGame,
  FriendEntry,
  RatingCategory,
  RatingHistoryPoint,
  UserProfile,
} from "@/lib/onlineTypes";
import { BOARD_THEMES, UiPreferences } from "@/lib/preferences";

type ProfileTab = "overview" | "games" | "stats" | "friends" | "awards";
type GameFilter = "all" | "online" | "friend" | "bot" | "coach" | "starred";

interface ProfileViewProps {
  myProfile: UserProfile | null;
  viewedProfile: UserProfile | null;
  isOwnProfile: boolean;
  localGames: CloudSavedGame[];
  friends: FriendEntry[];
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
  onChallengeFriend?: (friendUid: string) => void;
  onMessageFriend?: (friend: FriendEntry) => void;
}

function countryFlag(code?: string): string {
  if (!code || code.length !== 2) return "";
  const up = code.toUpperCase();
  return String.fromCodePoint(
    127397 + up.charCodeAt(0),
    127397 + up.charCodeAt(1)
  );
}

function outcomeBadge(g: CloudSavedGame): { top: string; bot: string; chip: string; cls: string } {
  if (g.result === "1/2-1/2" || g.result.toLowerCase().includes("draw") || g.result.toLowerCase().includes("stalemate")) {
    return { top: "½", bot: "½", chip: "=", cls: "bg-slate-500/20 text-slate-600 dark:text-slate-300" };
  }
  const whiteWon = g.result === "1-0" || g.result.toLowerCase().includes("white wins");
  const won = (whiteWon && g.playerColor === "w") || (!whiteWon && g.playerColor === "b");
  return {
    top: whiteWon ? "1" : "0",
    bot: whiteWon ? "0" : "1",
    chip: won ? "+" : "−",
    cls: won ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400" : "bg-red-500/20 text-red-600 dark:text-red-400",
  };
}

export function ProfileView({
  myProfile,
  viewedProfile,
  isOwnProfile,
  localGames,
  friends,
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
  onChallengeFriend,
  onMessageFriend,
}: ProfileViewProps) {
  const [tab, setTab] = useState<ProfileTab>("overview");
  const [filter, setFilter] = useState<GameFilter>("all");
  const [ratingCat, setRatingCat] = useState<RatingCategory>("rapid");
  const [ratingPoints, setRatingPoints] = useState<RatingHistoryPoint[]>([]);
  const [cloudGames, setCloudGames] = useState<CloudSavedGame[]>([]);
  const [editOpen, setEditOpen] = useState(false);

  const profile = viewedProfile ?? myProfile;
  const uid = profile?.uid;
  const isFriend = Boolean(uid && friends.some((f) => f.uid === uid));
  const theme = BOARD_THEMES[prefs.boardTheme];

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    void fetchUserGames(uid, 60).then((rows) => {
      if (alive) setCloudGames(rows);
    });
    return () => {
      alive = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    void fetchRatingHistory(uid, ratingCat).then((pts) => {
      if (alive) setRatingPoints(pts);
    });
    return () => {
      alive = false;
    };
  }, [uid, ratingCat]);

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

  const filteredGames = useMemo(() => {
    return allGames.filter((g) => {
      if (filter === "all") return true;
      if (filter === "starred") return Boolean(g.starred);
      return g.kind === filter;
    });
  }, [allGames, filter]);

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
      if (g.score === 1) prev.wins += 1;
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
    const next = !g.starred;
    setCloudGames((prev) => prev.map((x) => (x.gameId === g.gameId ? { ...x, starred: next } : x)));
    await toggleStarredGame(uid, g.gameId, next);
  };

  const joinedLabel = profile?.joinedAt
    ? new Date(profile.joinedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : "Member";
  const onlineNow = uid ? Boolean(presenceMap[uid] || isOwnProfile) : false;

  const renderGamesTable = (rows: CloudSavedGame[]) => (
    <div className="overflow-x-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)]">
      {rows.length === 0 ? (
        <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          No games logged in this filter yet. Play a match to build your archive!
        </div>
      ) : (
        <table className="w-full min-w-[520px] text-left text-xs">
          <thead className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5">Mode</th>
              <th className="px-3 py-2.5">Players</th>
              <th className="px-2 py-2.5 text-center">Result</th>
              <th className="px-2 py-2.5 text-center">Acc</th>
              <th className="px-2 py-2.5 text-center">Moves</th>
              <th className="px-2 py-2.5">Date</th>
              <th className="px-3 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {rows.map((g) => {
              const out = outcomeBadge(g);
              const myAcc = g.playerColor === "w" ? g.whiteAccuracy : g.blackAccuracy;
              const oppName = g.opponentName;
              const meName = profile?.displayName ?? "You";
              const whiteLabel = g.white?.name ?? (g.playerColor === "w" ? meName : oppName);
              const whiteRating = g.white?.rating ?? (g.playerColor === "w" ? g.ratingBefore : g.opponentRating);
              const blackLabel = g.black?.name ?? (g.playerColor === "b" ? meName : oppName);
              const blackRating = g.black?.rating ?? (g.playerColor === "b" ? g.ratingBefore : g.opponentRating);
              return (
                <tr key={g.gameId} className="hover:bg-[var(--surface-subtle)]/35">
                  <td className="px-3 py-2.5">
                    <span className="inline-flex flex-col items-center font-mono text-[9.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      <span>{g.kind}</span>
                      <span className="font-normal opacity-75">{g.tcKey ?? "∞"}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="space-y-0.5 text-[11.5px]">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-[2px] bg-[#f4f0e6] ring-1 ring-black/25" />
                        <span className="font-semibold">{whiteLabel}</span>
                        {typeof whiteRating === "number" && (
                          <span className="font-mono text-[10px] opacity-60 tabular-nums">({whiteRating})</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1e293b] ring-1 ring-white/25" />
                        <span className="font-semibold">{blackLabel}</span>
                        {typeof blackRating === "number" && (
                          <span className="font-mono text-[10px] opacity-60 tabular-nums">({blackRating})</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold tabular-nums">
                      <span className="flex flex-col leading-tight">
                        <span>{out.top}</span>
                        <span>{out.bot}</span>
                      </span>
                      <span className={`flex h-4 w-4 items-center justify-center rounded ${out.cls}`}>
                        {out.chip}
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-center font-mono text-[11px] tabular-nums">
                    {typeof myAcc === "number" ? `${myAcc.toFixed(0)}%` : "—"}
                  </td>
                  <td className="px-2 py-2.5 text-center font-mono text-[11px] text-slate-500 tabular-nums">
                    {g.movesCount ?? Math.ceil((g.plyCount ?? 0) / 2)}
                  </td>
                  <td className="px-2 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {new Date(g.dateMs).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onReviewGame(g, uid)}
                        className="btn-tactile rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-semibold hover:bg-emerald-600 hover:text-white"
                      >
                        Review
                      </button>
                      {isOwnProfile && uid && (
                        <button
                          type="button"
                          aria-label={g.starred ? "Unstar game" : "Star game"}
                          onClick={() => void toggleStar(g)}
                          className="btn-tactile rounded-lg p-1 hover:bg-[var(--surface-subtle)]"
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${
                              g.starred ? "fill-rose-500 text-rose-500" : "text-slate-400"
                            }`}
                          />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );

  return (
    <div className="anim-panel-reveal mx-auto w-full max-w-5xl flex-1 space-y-4 px-3 py-4 sm:px-5 lg:py-6">
      {/* Back to Board */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="btn-tactile flex items-center gap-1.5 rounded-xl bg-[var(--surface-panel)] px-3 py-1.5 text-xs font-semibold ring-1 ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Board
        </button>
      </div>

      {/* Profile Header Card */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5 shadow-sm">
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
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-emerald-600/20 text-3xl font-bold text-emerald-600 ring-1 ring-emerald-500/30 dark:text-emerald-300">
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
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {profile ? profile.displayName : "Guest Player"}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {profile?.bio || (isOwnProfile ? "Add a status bio in Edit Profile" : "Playing on Vyuha")}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span>Joined {joinedLabel}</span>
                <span>{isOwnProfile ? `${friends.length} Friends` : `${allGames.length} Games`}</span>
                <span className={onlineNow ? "text-emerald-600 dark:text-emerald-400" : ""}>
                  {onlineNow ? "● Online now" : "Offline"}
                </span>
              </div>
            </div>
          </div>

          {/* Header Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {!profile ? (
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="btn-tactile rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
              >
                Sign in with Google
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
                {!isFriend && onAddFriend && (
                  <button
                    type="button"
                    onClick={() => onAddFriend(profile.uid)}
                    className="btn-tactile flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add Friend
                  </button>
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
        </div>

        {/* Profile Sub-Tabs */}
        <div className="mt-5 flex flex-wrap gap-1 border-t border-[var(--border-hairline)] pt-3 text-xs font-semibold">
          {(["overview", "games", "stats", "friends", "awards"] as ProfileTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`btn-tactile rounded-lg px-3.5 py-1.5 capitalize transition-colors ${
                tab === t
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "text-slate-500 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Overview Tab — 2-column Zero-Ad Dashboard */}
      {tab === "overview" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_270px]">
          <div className="space-y-4">
            {/* Rating Progression Card */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4">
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

            {/* Recent Games Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold tracking-tight">Game History ({allGames.length})</h2>
                {allGames.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setTab("games")}
                    className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    See all →
                  </button>
                )}
              </div>
              {renderGamesTable(allGames.slice(0, 6))}
            </div>
          </div>

          {/* Right Companion Column (Zero Ads — Real Utility!) */}
          <div className="space-y-4">
            {/* Your Theme Card */}
            <button
              type="button"
              onClick={onOpenCustomize}
              className="btn-tactile block w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 text-left hover:border-emerald-500/40"
            >
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span>Your theme</span>
                <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                  {theme.label}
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
                      <ChessPiece code={code} pieceSet={prefs.pieceSet} className="relative z-20 h-[85%] w-[85%]" />
                    </div>
                  );
                })}
              </div>
            </button>

            {/* Bot Mastery Card */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Bot Mastery</span>
                <span className="flex items-center gap-1 font-mono text-[11px] text-amber-500 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400" />
                  {totalStars} / 48
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                <div
                  className="h-full origin-left rounded-full bg-amber-400 transition-transform"
                  style={{ transform: `scaleX(${Math.max(0.02, totalStars / 48)})` }}
                />
              </div>
            </div>

            {/* Friends Preview Card */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5">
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

            {/* Awards Preview */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5">
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span>Awards ({awards.filter((a) => a.unlocked).length}/{awards.length})</span>
                <button
                  type="button"
                  onClick={() => setTab("awards")}
                  className="text-[10.5px] text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  View
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {awards.slice(0, 6).map((a) => (
                  <span
                    key={a.id}
                    title={`${a.title}: ${a.description}`}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                      a.unlocked ? "text-white shadow-sm" : "bg-[var(--surface-subtle)] opacity-35"
                    }`}
                    style={a.unlocked ? { backgroundColor: a.accent } : undefined}
                  >
                    <Award className="h-4 w-4" />
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Games Tab */}
      {tab === "games" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
            {(["all", "online", "friend", "bot", "coach", "starred"] as GameFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`btn-tactile rounded-lg px-3 py-1.5 capitalize ${
                  filter === f
                    ? "bg-emerald-600 text-white"
                    : "bg-[var(--surface-panel)] ring-1 ring-[var(--border-hairline)]"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          {renderGamesTable(filteredGames)}
        </div>
      )}

      {/* Stats Tab */}
      {tab === "stats" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 text-xs">
            <h3 className="mb-3 text-sm font-bold">Lifetime Summary</h3>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-emerald-500/10 p-3">
                <div className="font-mono text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                  {profile?.stats.wins ?? 0}
                </div>
                <div className="text-[11px] font-medium opacity-75">Wins</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] p-3">
                <div className="font-mono text-2xl font-bold tabular-nums">{profile?.stats.draws ?? 0}</div>
                <div className="text-[11px] font-medium opacity-75">Draws</div>
              </div>
              <div className="rounded-xl bg-red-500/10 p-3">
                <div className="font-mono text-2xl font-bold text-red-600 tabular-nums dark:text-red-400">
                  {profile?.stats.losses ?? 0}
                </div>
                <div className="text-[11px] font-medium opacity-75">Losses</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--surface-subtle)]/60 px-3 py-2">
              <span className="font-medium">Average reviewed accuracy</span>
              <span className="font-mono font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                {avgAccuracy !== null ? `${avgAccuracy}%` : "—"}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 text-xs">
            <h3 className="mb-3 text-sm font-bold">Top Openings</h3>
            {openingStats.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">Play more games to see your opening repertoire.</p>
            ) : (
              <div className="space-y-2">
                {openingStats.map((o) => (
                  <div key={o.name} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-subtle)]/50 px-2.5 py-2">
                    <span className="truncate font-semibold">{o.name}</span>
                    <span className="shrink-0 font-mono text-[10.5px] text-slate-500 tabular-nums">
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
          {friends.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-[var(--border-hairline)] p-8 text-center text-xs text-slate-500">
              No friends added yet. Use the Friends icon at the bottom of the left rail to search and send requests!
            </div>
          ) : (
            friends.map((f) => (
              <div
                key={f.uid}
                className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3"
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
                    <p className="truncate font-mono text-[10px] text-slate-500">@{f.handle}</p>
                  </div>
                </button>
                {onChallengeFriend && (
                  <button
                    type="button"
                    aria-label={`Challenge ${f.displayName}`}
                    onClick={() => onChallengeFriend(f.uid)}
                    className="btn-tactile rounded-lg bg-emerald-500/15 p-2 text-emerald-600 hover:bg-emerald-600 hover:text-white dark:text-emerald-400"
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
      {tab === "awards" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {awards.map((a) => (
            <div
              key={a.id}
              className={`rounded-2xl border p-4 text-xs ${
                a.unlocked
                  ? "border-emerald-500/30 bg-[var(--surface-panel)]"
                  : "border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 opacity-55"
              }`}
            >
              <span
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm"
                style={{ backgroundColor: a.unlocked ? a.accent : "#475569" }}
              >
                {a.unlocked ? <Sparkles className="h-5 w-5" /> : <Award className="h-5 w-5" />}
              </span>
              <h4 className="mt-2.5 font-bold">{a.title}</h4>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                {a.description}
              </p>
            </div>
          ))}
        </div>
      )}

      {profile && isOwnProfile && (
        <EditProfileModal
          open={editOpen}
          profile={profile}
          onSaved={onProfileUpdated}
          onClose={() => setEditOpen(false)}
        />
      )}
    </div>
  );
}
