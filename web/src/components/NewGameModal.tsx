"use client";

import React, { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { ChessPiece } from "./pieces";
import { EloSlider } from "./EloSlider";
import { TactileToggle } from "./TactileToggle";
import {
  CUSTOM_VYUHA_BOT_ID,
  StrengthConfig,
  createCustomVyuhaBot,
  tierLabelForElo,
} from "@/engine/protocol";
import { CharacterAvatar } from "./CharacterAvatar";
import { ALL_PLAYABLE_BOTS, TOTAL_BOT_COUNT } from "./PlayBotsPanel";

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

type BotTier = "all" | "beginner" | "club" | "master";

const TIERS: Array<{ id: BotTier; label: string; match: (elo: number) => boolean }> = [
  { id: "all", label: "All", match: () => true },
  { id: "beginner", label: "Beginner", match: (e) => e < 1000 },
  { id: "club", label: "Club", match: (e) => e >= 1000 && e < 1800 },
  { id: "master", label: "Master", match: (e) => e >= 1800 },
];

function tierDotColor(elo: number): string {
  if (elo < 1000) return "bg-emerald-500";
  if (elo < 1800) return "bg-sky-500";
  return "bg-violet-400";
}

interface NewGameModalProps {
  open: boolean;
  color: "w" | "b" | "random";
  bot: StrengthConfig;
  customVyuhaElo: number;
  tc: TimeControl;
  adaptive: boolean;
  onColor: (c: "w" | "b" | "random") => void;
  onBot: (b: StrengthConfig) => void;
  onCustomVyuhaElo: (elo: number) => void;
  onTc: (tc: TimeControl) => void;
  onAdaptive: (v: boolean) => void;
  onClose: () => void;
  onStart: () => void;
}

export function NewGameModal({
  open,
  color,
  bot,
  customVyuhaElo,
  tc,
  adaptive,
  onColor,
  onBot,
  onCustomVyuhaElo,
  onTc,
  onAdaptive,
  onClose,
  onStart,
}: NewGameModalProps) {
  const [tier, setTier] = useState<BotTier>("all");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const filteredBots = useMemo(() => {
    const def = TIERS.find((t) => t.id === tier) ?? TIERS[0];
    return ALL_PLAYABLE_BOTS.filter((b) => def.match(b.elo));
  }, [tier]);

  if (!open) return null;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 backdrop-blur-[3px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Start new game"
    >
      <div className="anim-modal-in flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[540px] flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.7)] sm:max-h-[88dvh] sm:p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-xl font-bold tracking-[-0.02em]">New Game</h2>
            <span className="font-mono text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
              {TOTAL_BOT_COUNT} bots
            </span>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="btn-tactile rounded-lg p-1.5 text-slate-500 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Play as — unified recessed segmented control with piece icons */}
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Play as</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1">
            {(
              [
                { id: "w", label: "White" },
                { id: "random", label: "Random" },
                { id: "b", label: "Black" },
              ] as const
            ).map((opt) => {
              const active = color === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onColor(opt.id)}
                  className={`btn-tactile flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[var(--surface-elevated)] text-slate-900 shadow-sm ring-1 ring-black/5 dark:text-white dark:ring-white/10"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {opt.id === "w" && <ChessPiece code="wk" className="h-4 w-4" />}
                  {opt.id === "b" && <ChessPiece code="bk" onDark className="h-4 w-4" />}
                  {opt.id === "random" && (
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20 dark:ring-white/25"
                      style={{
                        background: "linear-gradient(135deg, #fbf7ee 50%, #1c2836 50%)",
                      }}
                    />
                  )}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Time control — matching segmented control */}
        <div className="mt-3.5">
          <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Time control</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 sm:grid-cols-6">
            {TIME_CONTROLS.map((preset) => {
              const active = tc.label === preset.label;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onTc(preset)}
                  className={`btn-tactile rounded-lg py-1.5 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                    active
                      ? "bg-[var(--surface-elevated)] text-slate-900 shadow-sm ring-1 ring-black/5 dark:text-white dark:ring-white/10"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Opponent selector with tier filter pills */}
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Opponent</p>
            <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-0.5 text-[11px] font-semibold">
              {TIERS.map((t) => {
                const active = tier === t.id;
                const count = ALL_PLAYABLE_BOTS.filter((b) => t.match(b.elo)).length;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTier(t.id)}
                    className={`btn-tactile rounded-md px-2 py-0.5 transition-colors ${
                      active
                        ? "bg-[var(--surface-elevated)] text-slate-900 shadow-sm dark:text-white"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    {t.label}
                    {active && <span className="ml-1 font-mono text-[10px] opacity-60">{count}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative mt-2 min-h-0 flex-1">
            <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto p-1 pb-5 pr-1.5 sm:grid-cols-2">
              {filteredBots.map((b) => {
                const selected = bot.id === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onBot(b)}
                    className={`btn-tactile flex items-start gap-2.5 rounded-xl p-2.5 text-left text-xs transition-colors ${
                      selected
                        ? "bg-emerald-500/10 ring-2 ring-inset ring-emerald-500"
                        : "bg-[var(--surface-subtle)]/65 ring-1 ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold tracking-tight text-white shadow-sm ring-1 ring-inset ring-white/15"
                      style={{ backgroundColor: b.accent }}
                    >
                      {b.avatar}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-[13px] font-bold tracking-[-0.01em]">{b.name}</span>
                        <span className="flex shrink-0 items-center gap-1 rounded-md bg-black/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums dark:bg-white/10">
                          <span className={`h-1.5 w-1.5 rounded-full ${tierDotColor(b.elo)}`} />
                          {b.elo}
                        </span>
                      </span>
                      <span className="block text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {b.style}
                      </span>
                      <span className="mt-0.5 block line-clamp-2 text-[10.5px] leading-snug text-slate-600 dark:text-slate-400">
                        {b.description}
                      </span>
                    </span>
                  </button>
                );
              })}
              {/* Adjustable Vyuha Engine Bot (100–3000 Elo slider) */}
              <div
                className={`col-span-1 rounded-xl p-2.5 text-xs transition-colors sm:col-span-2 ${
                  bot.id === CUSTOM_VYUHA_BOT_ID
                    ? "bg-emerald-500/[0.06] ring-2 ring-inset ring-[var(--accent-jade)]"
                    : "bg-[var(--surface-subtle)]/65 ring-1 ring-inset ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onBot(createCustomVyuhaBot(customVyuhaElo))}
                  className="flex w-full items-center gap-2.5 text-left"
                >
                  <CharacterAvatar seed={CUSTOM_VYUHA_BOT_ID} accent="#0a7459" size="sm" label={`Vyuha (${customVyuhaElo})`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold tracking-[-0.01em]">Vyuha</span>
                      <span className="rounded-md bg-[var(--accent-jade-solid)] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-white tabular-nums">
                        {customVyuhaElo}
                      </span>
                    </div>
                    <span className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-400">
                      {tierLabelForElo(customVyuhaElo)} · Slide Elo 100–3000
                    </span>
                  </div>
                </button>
                <div className="mt-2">
                  <EloSlider
                    value={customVyuhaElo}
                    onChange={(next) => {
                      onCustomVyuhaElo(next);
                      onBot(createCustomVyuhaBot(next));
                    }}
                  />
                </div>
              </div>
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[var(--surface-panel)] to-transparent"
            />
          </div>
        </div>

        {/* Adaptive strength switch */}
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 px-3 py-2.5 text-xs">
          <div className="min-w-0">
            <p className="font-semibold">Adaptive strength</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Tunes Elo up to ±50/move within ±300 of {bot.elo}
            </p>
          </div>
          <TactileToggle
            label="Adaptive strength"
            checked={adaptive}
            onToggle={() => onAdaptive(!adaptive)}
          />
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile flex-1 rounded-xl bg-[var(--surface-subtle)] py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-200 dark:text-slate-200 dark:hover:bg-white/10"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onStart}
            className="instrument-cta flex-[1.35] rounded-xl py-2.5 text-sm font-bold tracking-[-0.01em]"
          >
            Play {bot.name} · {bot.elo}
          </button>
        </div>
      </div>
    </div>
  );
}
