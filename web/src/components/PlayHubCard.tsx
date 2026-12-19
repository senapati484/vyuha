"use client";

import React from "react";
import { Bot, GraduationCap, History, Sparkles, Swords, Trophy, Users } from "lucide-react";
import { LADDER_BOTS } from "@/engine/protocol";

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
  const actions = [
    {
      title: "Play Online",
      sub: onlineCount > 0 ? `${onlineCount} online · rated match` : "Match against a human player",
      Icon: Swords,
      accent: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
      onClick: onPlayOnline,
    },
    {
      title: "Play Bots",
      sub: `${LADDER_BOTS.length} calibrated bots · now vs ${activeBotName} (${activeBotElo})`,
      Icon: Bot,
      accent: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
      onClick: onPlayBots,
    },
    {
      title: "Play Coach",
      sub: `Guided voiceover lesson with ${coachName}`,
      Icon: GraduationCap,
      accent: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
      onClick: onPlayCoach,
    },
    {
      title: "Adaptive Match",
      sub: "Bot adjusts strength as you play + Why? hints",
      Icon: Sparkles,
      accent: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
      onClick: onPlayAdaptive,
    },
    {
      title: "Play a Friend",
      sub: "Share a 6-character link to battle live",
      Icon: Users,
      accent: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
      onClick: onPlayFriend,
    },
  ];

  return (
    <div className="anim-panel-reveal flex flex-1 flex-col justify-between gap-2.5">
      <div className="space-y-2">
        {actions.map(({ title, sub, Icon, accent, onClick }) => (
          <button
            key={title}
            type="button"
            onClick={onClick}
            className="btn-tactile flex w-full items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/55 px-3 py-2.5 text-left transition-colors hover:border-emerald-500/40 hover:bg-[var(--surface-subtle)]"
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accent}`}>
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-bold tracking-[-0.01em]">{title}</span>
              <span className="block truncate text-[10.5px] text-slate-500 dark:text-slate-400">
                {sub}
              </span>
            </span>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-center gap-4 pt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        <button
          type="button"
          onClick={onOpenHistory}
          className="flex items-center gap-1 hover:text-emerald-600 dark:hover:text-emerald-400"
        >
          <History className="h-3.5 w-3.5" />
          Game History
        </button>
        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="flex items-center gap-1 hover:text-emerald-600 dark:hover:text-emerald-400"
        >
          <Trophy className="h-3.5 w-3.5" />
          Leaderboard
        </button>
      </div>
    </div>
  );
}
