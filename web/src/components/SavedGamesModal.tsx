"use client";

import React, { useEffect } from "react";
import { Trash2, X } from "lucide-react";
import { SavedGame } from "@/lib/storage";

export interface SavedGameListItem extends SavedGame {
  source?: "local" | "cloud";
  kind?: "bot" | "online" | "friend" | "coach";
  ratingDelta?: number;
  plyCount?: number;
}

interface SavedGamesModalProps {
  open: boolean;
  games: SavedGameListItem[];
  onClose: () => void;
  onLoad: (game: SavedGameListItem) => void;
  onDelete: (id: string) => void;
}

function resultBadge(result: string, playerColor: "w" | "b"): { label: string; tone: string } {
  const lower = result.toLowerCase();
  if (
    lower === "1/2-1/2" ||
    lower.includes("draw") ||
    lower.includes("stalemate") ||
    lower.includes("insufficient") ||
    lower.includes("repetition") ||
    lower.includes("50-move")
  ) {
    return { label: "½-½", tone: "bg-slate-500/15 text-slate-700 dark:text-slate-300" };
  }
  const whiteWon = lower === "1-0" || lower.includes("white wins");
  const playerWon = (whiteWon && playerColor === "w") || (!whiteWon && playerColor === "b");
  return {
    label: whiteWon ? "1-0" : "0-1",
    tone: playerWon
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
      : "bg-red-500/15 text-red-700 dark:text-red-300",
  };
}

export function SavedGamesModal({ open, games, onClose, onLoad, onDelete }: SavedGamesModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2.5 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Saved games"
    >
      <div className="anim-modal-in flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.7)] sm:max-h-[80dvh] sm:p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <h2 className="text-xl font-bold tracking-[-0.02em]">Saved Games</h2>
            {games.length > 0 && (
              <span className="font-mono text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {games.length}
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="btn-tactile rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
          {games.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
              Completed games are automatically saved here in your browser for replay and review.
            </div>
          ) : (
            games.map((g) => {
              const badge = resultBadge(g.result, g.playerColor);
              return (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs transition hover:border-emerald-500/40 hover:bg-slate-50/70 dark:border-white/10 dark:hover:bg-white/[0.03]"
                >
                  <button
                    type="button"
                    onClick={() => onLoad(g)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className={`shrink-0 rounded-md px-1.5 py-1 font-mono text-[10px] font-bold tabular-nums ${badge.tone}`}>
                      {badge.label}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate font-semibold">
                        <span className="truncate">
                          vs {g.opponentName} <span className="font-mono text-[11px] font-medium opacity-70">({g.opponentElo})</span>
                        </span>
                        {(g.kind === "online" || g.kind === "friend" || g.kind === "coach") && (
                          <span className="shrink-0 rounded bg-sky-500/15 px-1 py-0.5 text-[9px] font-bold uppercase text-sky-600 dark:text-sky-400">
                            {g.kind}
                          </span>
                        )}
                        {typeof g.ratingDelta === "number" && (
                          <span
                            className={`shrink-0 font-mono text-[10px] font-bold tabular-nums ${
                              g.ratingDelta >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"
                            }`}
                          >
                            {g.ratingDelta >= 0 ? `+${g.ratingDelta}` : g.ratingDelta}
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {g.opening ? `${g.opening} · ` : ""}
                        {new Date(g.dateIso).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {g.sanMoves.length || g.plyCount || 0} plies
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Delete saved game"
                    onClick={() => onDelete(g.id)}
                    className="btn-tactile shrink-0 rounded-lg p-1.5 text-red-500/75 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400/80 dark:hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
