"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import { LADDER_BOTS, StrengthConfig } from "@/engine/protocol";

export interface TimeControl {
  label: string;
  baseSec: number;
  incSec: number;
}

export const TIME_CONTROLS: TimeControl[] = [
  { label: "Unlimited", baseSec: 0, incSec: 0 },
  { label: "1+0", baseSec: 60, incSec: 0 },
  { label: "3+2", baseSec: 180, incSec: 2 },
  { label: "5+0", baseSec: 300, incSec: 0 },
  { label: "10+0", baseSec: 600, incSec: 0 },
  { label: "15+10", baseSec: 900, incSec: 10 },
];

interface NewGameModalProps {
  open: boolean;
  color: "w" | "b" | "random";
  bot: StrengthConfig;
  tc: TimeControl;
  adaptive: boolean;
  onColor: (c: "w" | "b" | "random") => void;
  onBot: (b: StrengthConfig) => void;
  onTc: (tc: TimeControl) => void;
  onAdaptive: (v: boolean) => void;
  onClose: () => void;
  onStart: () => void;
}

export function NewGameModal({
  open,
  color,
  bot,
  tc,
  adaptive,
  onColor,
  onBot,
  onTc,
  onAdaptive,
  onClose,
  onStart,
}: NewGameModalProps) {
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
      aria-label="Start new game"
    >
      <div className="anim-modal-in flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#121826]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight">New Game</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="btn-tactile rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Play as</p>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {(["w", "random", "b"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onColor(c)}
                className={`btn-tactile rounded-lg py-2 text-sm font-medium ring-1 ${
                  color === c
                    ? "bg-emerald-600 text-white ring-emerald-600"
                    : "ring-slate-200 hover:bg-slate-50 dark:ring-white/10 dark:hover:bg-white/5"
                }`}
              >
                {c === "w" ? "White" : c === "b" ? "Black" : "Random"}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Time control</p>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {TIME_CONTROLS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onTc(preset)}
                className={`btn-tactile rounded-lg py-1.5 font-mono text-xs font-medium ring-1 tabular-nums ${
                  tc.label === preset.label
                    ? "bg-emerald-600 text-white ring-emerald-600"
                    : "ring-slate-200 hover:bg-slate-50 dark:ring-white/10 dark:hover:bg-white/5"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Opponent ({LADDER_BOTS.length} calibrated bots)
          </p>
          <div className="relative mt-1.5 min-h-0 flex-1">
            <div className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto p-0.5 pb-4 pr-1.5 sm:grid-cols-2">
              {LADDER_BOTS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onBot(b)}
                  className={`btn-tactile flex items-start gap-2.5 rounded-xl p-2 text-left text-xs ring-1 ${
                    bot.id === b.id
                      ? "bg-emerald-50 ring-2 ring-emerald-600 dark:bg-emerald-500/15 dark:ring-emerald-500"
                      : "ring-slate-200 hover:bg-slate-50 dark:ring-white/10 dark:hover:bg-white/5"
                  }`}
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white shadow-sm ring-1 ring-inset ring-black/15"
                    style={{ backgroundColor: b.accent }}
                  >
                    {b.avatar}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-1 font-semibold">
                      <span className="truncate">{b.name}</span>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] tabular-nums dark:bg-white/10">
                        {b.elo}
                      </span>
                    </span>
                    <span className="block text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                      {b.style}
                    </span>
                    <span className="mt-0.5 block line-clamp-2 text-[10px] text-slate-600 dark:text-slate-400">
                      {b.description}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-white to-transparent dark:from-[#121826]"
            />
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-xs dark:border-white/10">
          <div className="min-w-0">
            <p className="font-semibold">Adaptive strength</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Adjusts bot Elo up to ±50/move within ±300 of {bot.elo}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={adaptive}
            aria-label="Adaptive strength"
            onClick={() => onAdaptive(!adaptive)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 ${
              adaptive ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                adaptive ? "translate-x-[18px]" : "translate-x-[3px]"
              }`}
            />
          </button>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile flex-1 rounded-xl bg-slate-100 py-2.5 text-sm font-medium hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onStart}
            className="btn-tactile flex-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            Play {bot.name}
          </button>
        </div>
      </div>
    </div>
  );
}
