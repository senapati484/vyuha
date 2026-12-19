"use client";

import React, { useEffect } from "react";
import { Trash2, X } from "lucide-react";
import { SavedGame } from "@/lib/storage";

interface SavedGamesModalProps {
  open: boolean;
  games: SavedGame[];
  onClose: () => void;
  onLoad: (game: SavedGame) => void;
  onDelete: (id: string) => void;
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
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Saved games"
    >
      <div className="anim-modal-in flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#121826]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight">Saved Games</h2>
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
            games.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs transition hover:border-emerald-500/40 dark:border-white/10"
              >
                <button
                  type="button"
                  onClick={() => onLoad(g)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate font-semibold">
                    vs {g.opponentName} ({g.opponentElo}) · {g.result}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {g.opening ? `${g.opening} · ` : ""}
                    {new Date(g.dateIso).toLocaleString()}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label="Delete saved game"
                  onClick={() => onDelete(g.id)}
                  className="btn-tactile ml-2 rounded-lg p-1.5 text-red-500 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
