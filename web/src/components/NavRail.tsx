"use client";

import React from "react";
import {
  Bot,
  History,
  Maximize2,
  Minimize2,
  Moon,
  Palette,
  Play,
  Sun,
  Swords,
  User as UserIcon,
} from "lucide-react";
import { UserProfile } from "@/lib/onlineTypes";

interface NavRailProps {
  engineReady: boolean;
  engineLoadMs: number | null;
  engineError: string | null;
  zenMode: boolean;
  dark: boolean;
  profile: UserProfile | null;
  onlineCount: number;
  onPlayHub: () => void;
  onOnline: () => void;
  onBots: () => void;
  onHistory: () => void;
  onProfile: () => void;
  onCustomize: () => void;
  onToggleZen: () => void;
  onToggleDark: () => void;
}

export function NavRail({
  engineReady,
  engineLoadMs,
  engineError,
  zenMode,
  dark,
  profile,
  onlineCount,
  onPlayHub,
  onOnline,
  onBots,
  onHistory,
  onProfile,
  onCustomize,
  onToggleZen,
  onToggleDark,
}: NavRailProps) {
  const items = [
    { label: "Play", Icon: Play, onClick: onPlayHub, badge: null as string | null },
    {
      label: "Online",
      Icon: Swords,
      onClick: onOnline,
      badge: onlineCount > 0 ? String(onlineCount) : null,
    },
    { label: "Bots", Icon: Bot, onClick: onBots, badge: "16" },
    { label: "History", Icon: History, onClick: onHistory, badge: null },
    { label: "Profile", Icon: UserIcon, onClick: onProfile, badge: null },
    { label: "Customize", Icon: Palette, onClick: onCustomize, badge: null },
  ];

  return (
    <aside
      aria-label="Primary navigation"
      className="sticky top-0 hidden h-screen w-[176px] shrink-0 flex-col justify-between border-r border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-3 py-4 backdrop-blur-md lg:flex"
    >
      <div className="space-y-5">
        {/* Brand Emblem */}
        <button
          type="button"
          onClick={onPlayHub}
          className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-opacity hover:opacity-85"
        >
          <span
            className="font-mark text-[30px] leading-none text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          >
            व्यूह
          </span>
          <div className="min-w-0">
            <div className="text-base font-bold leading-none tracking-[-0.025em]">Vyuha</div>
            <div className="mt-1 truncate font-mono text-[9.5px] font-medium text-slate-500 dark:text-slate-400">
              {engineError ? "error" : engineReady ? `${engineLoadMs}ms` : "loading"}
            </div>
          </div>
        </button>

        {/* Nav Links */}
        <nav className="space-y-1">
          {items.map(({ label, Icon, onClick, badge }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              className="btn-tactile flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-[var(--surface-subtle)] hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>{label}</span>
              </span>
              {badge && (
                <span className="rounded-md bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Bottom Controls */}
      <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
        <div className="flex gap-1.5">
          <button
            type="button"
            title={zenMode ? "Exit focus (Z)" : "Focus mode (Z)"}
            onClick={onToggleZen}
            className="btn-tactile flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--surface-subtle)] py-1.5 text-[11px] font-semibold text-slate-600 hover:opacity-90 dark:text-slate-300"
          >
            {zenMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            Focus
          </button>
          <button
            type="button"
            aria-label="Toggle dark mode"
            onClick={onToggleDark}
            className="btn-tactile flex items-center justify-center rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-slate-600 hover:opacity-90 dark:text-slate-300"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>

        <button
          type="button"
          onClick={onProfile}
          className="btn-tactile flex w-full items-center gap-2 rounded-xl bg-[var(--surface-subtle)]/75 px-2 py-2 text-left hover:bg-[var(--surface-subtle)]"
        >
          {profile?.photoURL ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.photoURL}
              alt=""
              className="h-7 w-7 shrink-0 rounded-lg object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-[11px] font-bold text-white">
              {profile ? profile.displayName.slice(0, 1).toUpperCase() : "G"}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11.5px] font-bold leading-tight">
              {profile ? profile.displayName.split(" ")[0] : "Sign in"}
            </div>
            <div className="truncate font-mono text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
              {profile ? `Rapid ${profile.ratings.rapid}` : "Google sync"}
            </div>
          </div>
        </button>
      </div>
    </aside>
  );
}
