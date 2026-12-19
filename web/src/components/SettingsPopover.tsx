"use client";

import React, { useEffect, useRef } from "react";
import { Moon, Sun, Volume2, VolumeX } from "lucide-react";
import { AnimMode, BOARD_THEMES, BoardThemeId, UiPreferences } from "@/lib/preferences";

interface SettingsPopoverProps {
  open: boolean;
  prefs: UiPreferences;
  onChange: (patch: Partial<UiPreferences>) => void;
  onClose: () => void;
}

export function SettingsPopover({ open, prefs, onChange, onClose }: SettingsPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.("[data-settings-toggle='true']")) return;
      if (ref.current && !ref.current.contains(target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Board and interface settings"
      className="anim-modal-in fixed right-3 top-14 z-50 w-64 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-[0_22px_50px_-16px_rgba(0,0,0,0.65)]"
    >
      <div className="space-y-3.5 text-xs">
        {/* Board Theme */}
        <div>
          <p className="mb-1.5 font-semibold text-slate-700 dark:text-slate-200">Board theme</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
              const t = BOARD_THEMES[id];
              const active = prefs.boardTheme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChange({ boardTheme: id })}
                  className={`btn-tactile flex flex-col items-center gap-1 rounded-lg p-1.5 ring-1 ${
                    active
                      ? "bg-emerald-500/10 ring-emerald-600 dark:ring-emerald-400"
                      : "ring-slate-200 hover:bg-slate-50 dark:ring-white/10 dark:hover:bg-white/5"
                  }`}
                >
                  <span className="grid h-6 w-6 grid-cols-2 grid-rows-2 overflow-hidden rounded-sm ring-1 ring-black/15">
                    <span style={{ backgroundColor: t.light }} />
                    <span style={{ backgroundColor: t.dark }} />
                    <span style={{ backgroundColor: t.dark }} />
                    <span style={{ backgroundColor: t.light }} />
                  </span>
                  <span className="font-medium">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Piece Animation Speed */}
        <div>
          <p className="mb-1.5 font-semibold text-slate-700 dark:text-slate-200">Move animation</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1">
            {(
              [
                ["normal", "Normal"],
                ["snappy", "Snappy"],
                ["off", "Off"],
              ] as Array<[AnimMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChange({ animMode: mode })}
                className={`btn-tactile rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                  prefs.animMode === mode
                    ? "bg-[var(--surface-elevated)] text-slate-900 shadow-sm ring-1 ring-black/5 dark:text-white dark:ring-white/10"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick toggles */}
        <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-white/10">
          <button
            type="button"
            onClick={() => onChange({ soundOn: !prefs.soundOn })}
            className="btn-tactile flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <span className="flex items-center gap-2 font-medium">
              {prefs.soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 opacity-60" />}
              Sound effects
            </span>
            <span className="font-mono text-[11px] opacity-70">{prefs.soundOn ? "On" : "Off"}</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ showCoords: !prefs.showCoords })}
            className="btn-tactile flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <span className="font-medium">Coordinates</span>
            <span className="font-mono text-[11px] opacity-70">{prefs.showCoords ? "Shown" : "Hidden"}</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ premoves: !prefs.premoves })}
            className="btn-tactile flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <span className="font-medium">Premoves</span>
            <span className="font-mono text-[11px] opacity-70">{prefs.premoves ? "On" : "Off"}</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ botBanter: !prefs.botBanter })}
            className="btn-tactile flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <span className="font-medium">Bot banter</span>
            <span className="font-mono text-[11px] opacity-70">{prefs.botBanter ? "On" : "Off"}</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ dark: !prefs.dark })}
            className="btn-tactile flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <span className="flex items-center gap-2 font-medium">
              {prefs.dark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              Appearance
            </span>
            <span className="font-mono text-[11px] opacity-70">{prefs.dark ? "Dark" : "Light"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
