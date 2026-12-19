"use client";

import React from "react";
import { cpToWinPct } from "@/lib/review";

interface EvalBarProps {
  whiteCp: number;
  mateWhite: number | null;
  orientation: "w" | "b";
}

export function EvalBar({ whiteCp, mateWhite, orientation }: EvalBarProps) {
  const whitePct = cpToWinPct(whiteCp, mateWhite);
  const clampedPct = Math.max(4, Math.min(96, whitePct));
  const label =
    mateWhite !== null
      ? `${mateWhite > 0 ? "" : "-"}M${Math.abs(mateWhite)}`
      : `${whiteCp >= 0 ? "+" : ""}${(whiteCp / 100).toFixed(1)}`;

  const topIsWhite = orientation === "b";
  // White fills from bottom when White is at bottom, or from top when flipped.
  const scaleOrigin = topIsWhite ? "top" : "bottom";

  return (
    <div
      className="relative flex w-3 shrink-0 overflow-hidden rounded-md bg-[#1e293b] shadow-inner ring-1 ring-black/15 sm:w-5 dark:ring-white/10"
      aria-label={`Evaluation ${label}`}
      title={`Evaluation: ${label}`}
    >
      <div
        className="eval-bar-glide absolute inset-0 bg-[#f4f0e6]"
        style={{
          transformOrigin: scaleOrigin,
          transform: `scaleY(${clampedPct / 100})`,
          transition: "transform 380ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
      <span
        className={`pointer-events-none absolute inset-x-0 hidden text-center font-mono text-[9px] font-bold leading-none tabular-nums sm:block ${
          whitePct >= 50
            ? topIsWhite
              ? "top-1.5 text-slate-900"
              : "bottom-1.5 text-slate-900"
            : topIsWhite
            ? "bottom-1.5 text-slate-100"
            : "top-1.5 text-slate-100"
        }`}
      >
        {label}
      </span>
    </div>
  );
}
