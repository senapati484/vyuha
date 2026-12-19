"use client";

import React, { useEffect } from "react";
import { Flame, LogOut, Sparkles, Timer, Trophy, X, Zap } from "lucide-react";
import { SavedGameListItem } from "./SavedGamesModal";
import { UserProfile } from "@/lib/onlineTypes";

interface ProfileModalProps {
  open: boolean;
  profile: UserProfile | null;
  games: SavedGameListItem[];
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onReviewGame: (game: SavedGameListItem) => void;
}

function outcomeChip(result: string, playerColor: "w" | "b"): { sym: string; cls: string } {
  const lower = result.toLowerCase();
  if (
    lower === "1/2-1/2" ||
    lower.includes("draw") ||
    lower.includes("stalemate") ||
    lower.includes("insufficient") ||
    lower.includes("repetition") ||
    lower.includes("50-move")
  ) {
    return { sym: "½", cls: "bg-slate-500/20 text-slate-700 dark:text-slate-300" };
  }
  const whiteWon = lower === "1-0" || lower.includes("white wins");
  const won = (whiteWon && playerColor === "w") || (!whiteWon && playerColor === "b");
  return won
    ? { sym: "W", cls: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300" }
    : { sym: "L", cls: "bg-red-500/20 text-red-700 dark:text-red-300" };
}

export function ProfileModal({
  open,
  profile,
  games,
  onClose,
  onSignIn,
  onSignOut,
  onReviewGame,
}: ProfileModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalOnline = profile
    ? profile.stats.wins + profile.stats.losses + profile.stats.draws
    : 0;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Player profile and stats"
    >
      <div className="anim-modal-in flex max-h-[88vh] w-full max-w-[680px] flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.72)]">
        {/* Profile Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            {profile?.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.photoURL}
                alt=""
                className="h-14 w-14 shrink-0 rounded-2xl object-cover ring-2 ring-emerald-500/40"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-600/20 text-xl font-bold text-emerald-600 ring-1 ring-emerald-500/35 dark:text-emerald-300">
                {profile ? profile.displayName.slice(0, 1).toUpperCase() : "G"}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-xl font-bold tracking-[-0.02em]">
                  {profile ? profile.displayName : "Guest Player"}
                </h2>
                {profile && (
                  <span className="flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Online
                  </span>
                )}
              </div>
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {profile
                  ? `@${profile.handle} · ${totalOnline} ranked games`
                  : "Sign in with Google to sync ratings & game history"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {profile ? (
              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  onClose();
                }}
                className="btn-tactile flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-white/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="btn-tactile rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
              >
                Sign in
              </button>
            )}
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="btn-tactile rounded-lg p-1.5 text-slate-500 hover:bg-[var(--surface-subtle)] dark:text-slate-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Rating Cards */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {(
            [
              { label: "Bullet", rating: profile?.ratings.bullet ?? 1200, Icon: Zap, tone: "text-amber-500" },
              { label: "Blitz", rating: profile?.ratings.blitz ?? 1200, Icon: Flame, tone: "text-orange-500" },
              { label: "Rapid", rating: profile?.ratings.rapid ?? 1200, Icon: Timer, tone: "text-emerald-500" },
            ] as const
          ).map(({ label, rating, Icon, tone }) => (
            <div
              key={label}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/55 p-3"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Icon className={`h-3.5 w-3.5 ${tone}`} />
                {label}
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">{rating}</div>
            </div>
          ))}
        </div>

        {/* Stats Strip */}
        {profile && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-[var(--surface-subtle)]/40 px-3.5 py-2 text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
              <Trophy className="h-3.5 w-3.5" />
              {profile.stats.wins} Wins
            </span>
            <span className="font-semibold text-slate-500 dark:text-slate-400">
              {profile.stats.draws} Draws
            </span>
            <span className="font-semibold text-red-600 dark:text-red-400">
              {profile.stats.losses} Losses
            </span>
            <span className="ml-auto font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              Streak: {profile.stats.streak > 0 ? `+${profile.stats.streak}` : profile.stats.streak}
            </span>
          </div>
        )}

        {/* Recent Game History Table */}
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold tracking-tight text-slate-700 dark:text-slate-200">
              Game History ({games.length})
            </h3>
            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
              Cloud + local saved games
            </span>
          </div>

          <div className="flex-1 overflow-y-auto rounded-xl border border-[var(--border-hairline)]">
            {games.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Finish a bot or online match to see it logged here with one-click WASM review.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[var(--surface-subtle)] text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Players</th>
                    <th className="px-2 py-2 text-center">Res</th>
                    <th className="hidden px-2 py-2 text-center sm:table-cell">Plies</th>
                    <th className="hidden px-2 py-2 sm:table-cell">Date</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {games.map((g) => {
                    const out = outcomeChip(g.result, g.playerColor);
                    return (
                      <tr key={g.id} className="hover:bg-[var(--surface-subtle)]/40">
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-3 w-3 shrink-0 rounded-[3px] ring-1 ring-black/25 ${
                                g.playerColor === "w" ? "bg-[#f4f0e6]" : "bg-[#1e293b]"
                              }`}
                              title={`You played ${g.playerColor === "w" ? "White" : "Black"}`}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-semibold">
                                <span className="truncate">vs {g.opponentName}</span>
                                <span className="font-mono text-[10.5px] font-normal opacity-65">
                                  ({g.opponentElo})
                                </span>
                                {g.kind === "online" && (
                                  <span className="rounded bg-sky-500/15 px-1 py-0.5 text-[9px] font-bold uppercase text-sky-600 dark:text-sky-400">
                                    Live
                                  </span>
                                )}
                              </div>
                              {g.opening && (
                                <div className="truncate text-[10.5px] text-slate-500 dark:text-slate-400">
                                  {g.opening}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          <div className="inline-flex items-center gap-1">
                            <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${out.cls}`}>
                              {out.sym}
                            </span>
                            {typeof g.ratingDelta === "number" && (
                              <span
                                className={`font-mono text-[10px] font-bold tabular-nums ${
                                  g.ratingDelta >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"
                                }`}
                              >
                                {g.ratingDelta >= 0 ? `+${g.ratingDelta}` : g.ratingDelta}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="hidden px-2 py-2.5 text-center font-mono text-[11px] text-slate-500 tabular-nums sm:table-cell">
                          {g.sanMoves.length}
                        </td>
                        <td className="hidden px-2 py-2.5 text-[11px] text-slate-500 sm:table-cell dark:text-slate-400">
                          {new Date(g.dateIso).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => onReviewGame(g)}
                            className="btn-tactile inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-semibold hover:bg-emerald-600 hover:text-white"
                          >
                            <Sparkles className="h-3 w-3" />
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
