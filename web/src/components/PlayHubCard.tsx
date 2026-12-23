"use client";

import React from "react";
import {
  Bot,
  ChevronRight,
  GraduationCap,
  History,
  Sparkles,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import { TOTAL_BOT_COUNT } from "./PlayBotsPanel";

interface PlayHubCardProps {
  activeBotName: string;
  activeBotElo: number;
  onlineCount: number;
  coachName?: string;
  onPlayOnline: () => void;
  onPlayBots: () => void;
  onPlayCoach: () => void;
  onPlayAdaptive: () => void;
  onPlayFriend: () => void;
  onOpenHistory: () => void;
  onOpenLeaderboard: () => void;
}

export function PlayHubCard({
  activeBotName,
  activeBotElo,
  onlineCount,
  coachName = "Acharya",
  onPlayOnline,
  onPlayBots,
  onPlayCoach,
  onPlayAdaptive,
  onPlayFriend,
  onOpenHistory,
  onOpenLeaderboard,
}: PlayHubCardProps) {
  const secondaryActions = [
    {
      title: "Play Bots",
      sub: `${TOTAL_BOT_COUNT} bots & legends · ${activeBotName} (${activeBotElo})`,
      Icon: Bot,
      onClick: onPlayBots,
    },
    {
      title: "Play Coach",
      sub: `Guided voiceover lesson · ${coachName}`,
      Icon: GraduationCap,
      onClick: onPlayCoach,
    },
    {
      title: "Adaptive Match",
      sub: "Strength tracks your play + Why? hints",
      Icon: Sparkles,
      onClick: onPlayAdaptive,
    },
    {
      title: "Play a Friend",
      sub: "6-character invite link · live clock",
      Icon: Users,
      onClick: onPlayFriend,
    },
  ];

  return (
    <div className="anim-panel-reveal flex flex-1 flex-col justify-between gap-3">
      <div className="space-y-3">
        {/* Single primary Jade CTA per DESIGN.md 80/15/5 budget */}
        <button
          type="button"
          onClick={onPlayOnline}
          className="instrument-cta group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/16 text-white">
            <Swords className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-bold tracking-[-0.015em]">
              Play Online
            </span>
            <span className="block truncate font-mono text-[10.5px] text-white/85 tabular-nums">
              {onlineCount > 0 ? `${onlineCount} online · rated match` : "Rated live match"}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-white/80 transition-transform duration-150 group-hover:translate-x-0.5" />
        </button>

        {/* Flattened Scorebook Command Ledger — hairline dividers, monochrome icon wells */}
        <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)]">
          {secondaryActions.map(({ title, sub, Icon, onClick }) => (
            <button
              key={title}
              type="button"
              onClick={onClick}
              className="instrument-row group flex w-full items-center gap-3 px-3 py-2.5 text-left"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-slate-700 transition-colors group-hover:text-emerald-700 dark:text-slate-300 dark:group-hover:text-emerald-400">
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold tracking-[-0.01em] text-slate-900 dark:text-slate-100">
                  {title}
                </span>
                <span className="block truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {sub}
                </span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-50 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-emerald-600 group-hover:opacity-100 dark:text-slate-500 dark:group-hover:text-emerald-400" />
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center gap-5 border-t border-[var(--border-hairline)] pt-2.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
        <button
          type="button"
          onClick={onOpenHistory}
          className="btn-tactile flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:hover:text-white"
        >
          <History className="h-3.5 w-3.5" />
          Game History
        </button>
        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="btn-tactile flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:hover:text-white"
        >
          <Trophy className="h-3.5 w-3.5" />
          Leaderboard
        </button>
      </div>
    </div>
  );
}
