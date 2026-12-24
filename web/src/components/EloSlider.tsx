"use client";

import React from "react";

interface EloSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  onChange: (next: number) => void;
}

const TICKS = [100, 1000, 2000, 3000];

/**
 * Cross-browser tactile Elo slider rendered with explicit DOM track, fill, and
 * circular thumb layered over an accessible native `<input type="range">`.
 * Immune to browser UA range defaults and partial stylesheet caching.
 */
export function EloSlider({
  value,
  min = 100,
  max = 3000,
  step = 50,
  label = "Vyuha bot Elo rating",
  onChange,
}: EloSliderProps) {
  const clamped = Math.max(min, Math.min(max, value));
  const pct = ((clamped - min) / Math.max(1, max - min)) * 100;

  return (
    <div className="space-y-1.5">
      <div className="group relative flex h-6 w-full items-center">
        {/* Recessed track */}
        <div
          aria-hidden="true"
          className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/12 dark:bg-white/14"
        >
          <div
            className="h-full rounded-full bg-[var(--accent-jade-solid)] transition-[width] duration-75 dark:bg-[var(--accent-jade)]"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Machined thumb */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-4.5 w-4.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--accent-jade-solid)] bg-white shadow-[0_1px_3px_rgba(9,12,20,0.28),0_2px_6px_-2px_rgba(9,12,20,0.3)] transition-transform duration-100 group-hover:scale-110 group-active:scale-95 group-has-[:focus-visible]:ring-2 group-has-[:focus-visible]:ring-[var(--accent-jade)] group-has-[:focus-visible]:ring-offset-2 group-has-[:focus-visible]:ring-offset-[var(--surface-panel)] dark:border-[var(--accent-jade)] dark:bg-[#f4f5f7] dark:shadow-[0_2px_8px_rgba(0,0,0,0.55)]"
          style={{ left: `${pct}%` }}
        />

        {/* Accessible native range overlay */}
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={clamped}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none opacity-0"
        />
      </div>

      <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
        {TICKS.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}
