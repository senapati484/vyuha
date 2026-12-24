"use client";

import React, { useState } from "react";
import { ArrowLeft, ChevronDown, GraduationCap, Star } from "lucide-react";
import { CharacterAvatar } from "./CharacterAvatar";
import { EloSlider } from "./EloSlider";
import { TIME_CONTROLS, TimeControl } from "./NewGameModal";
import { ChessPiece } from "./pieces";
import { TactileToggle } from "./TactileToggle";
import { CoachProfile, VYUHA_COACHES } from "@/data/coaches";
import {
  CUSTOM_VYUHA_BOT_ID,
  LADDER_BOTS,
  StrengthConfig,
  createCustomVyuhaBot,
  tierLabelForElo,
} from "@/engine/protocol";
import { BotProgressEntry } from "@/lib/onlineTypes";
import { PieceSetId } from "@/lib/preferences";

export function coachAsBotStrength(coach: CoachProfile): StrengthConfig {
  return {
    id: `legend_${coach.id}`,
    name: coach.name,
    elo: coach.botElo,
    measuredElo: coach.botElo,
    calibrationSource: "interpolated_anchor",
    style: `${coach.title} · ${coach.styleTag}`,
    description: `${coach.focus}. Repertoire: ${coach.repertoireTags.join(", ")}.`,
    avatar: coach.name.slice(0, 1).toUpperCase(),
    accent: coach.accent,
    maxDepth: 11,
    maxNodes: 0,
    thinkMs: 900,
    noiseCp: 0,
    multipv: 1,
    tempCp: 0,
    bookPly: 10,
  };
}

export const LEGEND_BOTS: StrengthConfig[] = VYUHA_COACHES.map(coachAsBotStrength);
export const ALL_PLAYABLE_BOTS: StrengthConfig[] = [...LEGEND_BOTS, ...LADDER_BOTS];
export const TOTAL_BOT_COUNT = ALL_PLAYABLE_BOTS.length;

interface PlayBotsPanelProps {
  selectedBot: StrengthConfig;
  customVyuhaElo: number;
  color: "w" | "b" | "random";
  tc: TimeControl;
  adaptive: boolean;
  pieceSet: PieceSetId;
  botProgress: Record<string, BotProgressEntry>;
  onBack: () => void;
  onSelectBot: (b: StrengthConfig) => void;
  onCustomVyuhaElo: (elo: number) => void;
  onColor: (c: "w" | "b" | "random") => void;
  onTc: (tc: TimeControl) => void;
  onAdaptive: (v: boolean) => void;
  onStart: () => void;
}

const BOT_TIERS = [
  { id: "new", label: "New to Chess", match: (e: number) => e <= 550 },
  { id: "beginner", label: "Beginner", match: (e: number) => e > 550 && e <= 1000 },
  { id: "intermediate", label: "Intermediate", match: (e: number) => e > 1000 && e <= 1650 },
  { id: "advanced", label: "Advanced", match: (e: number) => e > 1650 && e <= 2200 },
  { id: "master", label: "Master", match: (e: number) => e > 2200 },
];

export function PlayBotsPanel({
  selectedBot,
  customVyuhaElo,
  color,
  tc,
  adaptive,
  pieceSet,
  botProgress,
  onBack,
  onSelectBot,
  onCustomVyuhaElo,
  onColor,
  onTc,
  onAdaptive,
  onStart,
}: PlayBotsPanelProps) {
  const [openTiers, setOpenTiers] = useState<Set<string>>(() => new Set(["legends", "new", "beginner", "intermediate"]));
  const [showOptions, setShowOptions] = useState(false);

  const toggleTier = (id: string) => {
    setOpenTiers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isCustomVyuha = selectedBot.id === CUSTOM_VYUHA_BOT_ID;
  const earned = isCustomVyuha ? 0 : (botProgress[selectedBot.id]?.stars ?? 0);

  return (
    <div className="anim-panel-reveal flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="btn-tactile -ml-1.5 flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-semibold text-slate-500 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <span className="text-xs font-bold">Play Bots</span>
        <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
          {LADDER_BOTS.length + LEGEND_BOTS.length} bots
        </span>
      </div>

      {/* Selected Bot Hero Card */}
      <div className="flex items-center gap-3 rounded-xl bg-[var(--surface-subtle)]/75 p-3 ring-1 ring-inset ring-[var(--border-hairline)]">
        <CharacterAvatar
          seed={selectedBot.id}
          accent={selectedBot.accent}
          size="lg"
          label={`${selectedBot.name} (${selectedBot.elo})`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 truncate">
              <span className="truncate text-sm font-bold tracking-[-0.01em]">{selectedBot.name}</span>
              <span className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums dark:bg-white/10">
                {selectedBot.elo}
              </span>
            </div>
            {!isCustomVyuha && (
              <div className="flex shrink-0 items-center gap-0.5" aria-label={`${earned} of 3 stars`}>
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    className={`h-3 w-3 ${
                      n <= earned
                        ? "fill-amber-400 text-amber-400"
                        : "text-slate-300 dark:text-slate-600"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
          <p className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
            {selectedBot.style}
          </p>
          <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-slate-500 dark:text-slate-400">
            {selectedBot.description}
          </p>
        </div>
      </div>

      {/* Collapsible Legend Coaches + 5-Tier Bot Avatar Grids */}
      <div className="-mx-0.5 flex-1 space-y-2 overflow-y-auto px-0.5 py-0.5">
        {/* Legend Coaches Section (playable both as bots & in Coach Mode) */}
        <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/35">
          <button
            type="button"
            onClick={() => toggleTier("legends")}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold hover:bg-[var(--surface-subtle)]/60"
          >
            <span className="flex items-center gap-1.5">
              <GraduationCap className="h-3.5 w-3.5 text-[var(--accent-jade-solid)] dark:text-[var(--accent-jade)]" />
              World Champions &amp; Coaches
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              {LEGEND_BOTS.length} legends
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${openTiers.has("legends") ? "rotate-180" : ""}`} />
            </span>
          </button>

          {openTiers.has("legends") && (
            <div className="grid grid-cols-4 gap-1.5 px-2 pb-2.5 pt-1">
              {VYUHA_COACHES.map((coach) => {
                const lb = coachAsBotStrength(coach);
                const active = selectedBot.id === lb.id;
                const stars = botProgress[lb.id]?.stars ?? 0;
                return (
                  <button
                    key={lb.id}
                    type="button"
                    title={`${coach.name} (${coach.botElo}) — ${coach.styleTag}`}
                    onClick={() => onSelectBot(lb)}
                    className={`btn-tactile flex flex-col items-center gap-1 rounded-xl p-1.5 transition-colors ${
                      active
                        ? "bg-emerald-500/15 ring-2 ring-inset ring-emerald-500"
                        : "hover:bg-[var(--surface-subtle)]"
                    }`}
                  >
                    <CharacterAvatar seed={coach.id} accent={coach.accent} size="md" />
                    <span className="max-w-full truncate text-[10px] font-bold leading-none">
                      {coach.name}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {stars > 0 ? (
                        [1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className={`h-2 w-2 ${
                              n <= stars ? "fill-amber-400 text-amber-400" : "text-slate-400/40"
                            }`}
                          />
                        ))
                      ) : (
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                          {coach.botElo}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {BOT_TIERS.map((tier) => {
          const bots = LADDER_BOTS.filter((b) => tier.match(b.elo));
          const isOpen = openTiers.has(tier.id);
          return (
            <div
              key={tier.id}
              className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/35"
            >
              <button
                type="button"
                onClick={() => toggleTier(tier.id)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold hover:bg-[var(--surface-subtle)]/60"
              >
                <span>{tier.label}</span>
                <span className="flex items-center gap-1.5 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                  {bots.length} bots
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </span>
              </button>

              {isOpen && (
                <div className="grid grid-cols-4 gap-1.5 px-2 pb-2.5 pt-1 sm:grid-cols-4">
                  {bots.map((b) => {
                    const active = selectedBot.id === b.id;
                    const stars = botProgress[b.id]?.stars ?? 0;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        title={`${b.name} (${b.elo}) — ${b.style}`}
                        onClick={() => onSelectBot(b)}
                        className={`btn-tactile flex flex-col items-center gap-1 rounded-xl p-1.5 transition-colors ${
                          active
                            ? "bg-emerald-500/15 ring-2 ring-inset ring-emerald-500"
                            : "hover:bg-[var(--surface-subtle)]"
                        }`}
                      >
                        <CharacterAvatar seed={b.id} accent={b.accent} size="md" />
                        <span className="max-w-full truncate text-[10px] font-bold leading-none">
                          {b.name}
                        </span>
                        <div className="flex items-center gap-0.5">
                          {stars > 0 ? (
                            [1, 2, 3].map((n) => (
                              <Star
                                key={n}
                                className={`h-2 w-2 ${
                                  n <= stars ? "fill-amber-400 text-amber-400" : "text-slate-400/40"
                                }`}
                              />
                            ))
                          ) : (
                            <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                              {b.elo}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Adjustable Vyuha Engine Bot (100–3000 Elo slider) */}
        <div
          className={`rounded-xl p-3 transition-colors ${
            isCustomVyuha
              ? "bg-emerald-500/[0.06] ring-2 ring-inset ring-[var(--accent-jade)]"
              : "bg-[var(--surface-subtle)]/55 ring-1 ring-inset ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]/80"
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectBot(createCustomVyuhaBot(customVyuhaElo))}
            className="flex w-full items-center gap-2.5 text-left"
          >
            <CharacterAvatar
              seed={CUSTOM_VYUHA_BOT_ID}
              accent="#0a7459"
              size="md"
              label={`Vyuha (${customVyuhaElo})`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold tracking-[-0.01em]">Vyuha</span>
                <span className="rounded-md bg-[var(--accent-jade-solid)] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-white tabular-nums">
                  {customVyuhaElo}
                </span>
              </div>
              <p className="text-[10.5px] font-medium text-slate-600 dark:text-slate-400">
                {tierLabelForElo(customVyuhaElo)} · Adjustable
              </p>
            </div>
          </button>

          <div className="mt-2.5">
            <EloSlider
              value={customVyuhaElo}
              onChange={(next) => {
                onCustomVyuhaElo(next);
                onSelectBot(createCustomVyuhaBot(next));
              }}
            />
          </div>
        </div>
      </div>

      {/* Expandable Match Options */}
      {showOptions && (
        <div className="anim-panel-reveal space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/55 p-2.5 text-[11px]">
          <div className="grid grid-cols-3 gap-1">
            {TIME_CONTROLS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onTc(preset)}
                className={`btn-tactile rounded-md py-1 font-mono text-[10px] font-semibold ${
                  tc.label === preset.label
                    ? "bg-[var(--surface-elevated)] shadow-sm ring-1 ring-emerald-500/40"
                    : "opacity-70 hover:opacity-100"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between pt-0.5">
            <span className="font-semibold">Adaptive strength (±300)</span>
            <TactileToggle
              label="Adaptive strength"
              checked={adaptive}
              onToggle={() => onAdaptive(!adaptive)}
            />
          </div>
        </div>
      )}

      {/* Pinned Bottom Play Bar */}
      <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowOptions((s) => !s)}
            className="btn-tactile flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[11px] font-semibold"
          >
            Options ({tc.label})
            <ChevronDown className={`h-3 w-3 transition-transform ${showOptions ? "rotate-180" : ""}`} />
          </button>
          <div className="flex gap-1">
            {(["w", "random", "b"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onColor(c)}
                aria-label={c === "w" ? "White" : c === "b" ? "Black" : "Random"}
                className={`btn-tactile flex h-7 w-7 items-center justify-center rounded-lg ${
                  color === c
                    ? "bg-[var(--surface-elevated)] ring-2 ring-inset ring-emerald-500"
                    : "opacity-65 hover:opacity-100"
                }`}
              >
                {c === "w" && <ChessPiece code="wk" pieceSet={pieceSet} className="h-4.5 w-4.5" />}
                {c === "b" && <ChessPiece code="bk" pieceSet={pieceSet} onDark className="h-4.5 w-4.5" />}
                {c === "random" && (
                  <span
                    className="h-3.5 w-3.5 rounded-full ring-1 ring-black/25"
                    style={{ background: "linear-gradient(135deg, #fbf7ee 50%, #1c2836 50%)" }}
                  />
                )}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={onStart}
          className="instrument-cta w-full rounded-xl py-2.5 text-sm font-bold"
        >
          Play {isCustomVyuha ? `Vyuha · ${selectedBot.elo}` : selectedBot.name}
        </button>
      </div>
    </div>
  );
}
