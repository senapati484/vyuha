"use client";

import React from "react";
import { cpToWinPct } from "@/lib/review";

interface EvalBarProps {
  whiteCp: number;
  mateWhite: number | null;
  orientation: "w" | "b";
  terminalLabel?: string | null;
}

function formatEvalLabel(whiteCp: number, mateWhite: number | null, terminalLabel?: string | null): string {
  if (terminalLabel) return terminalLabel;
  if (mateWhite !== null) {
    return `${mateWhite > 0 ? "" : "-"}M${Math.abs(mateWhite)}`;
  }
  if (whiteCp >= 90000) return "1-0";
  if (whiteCp <= -90000) return "0-1";
  const pawns = whiteCp / 100;
  const abs = Math.abs(pawns);
  const sign = pawns > 0.04 ? "+" : pawns < -0.04 ? "-" : "";
  if (abs >= 10) return `${sign}${Math.round(abs)}`;
  return `${sign}${abs.toFixed(1)}`;
}

export function EvalBar({ whiteCp, mateWhite, orientation, terminalLabel }: EvalBarProps) {
  const whitePct =
    whiteCp >= 90000
      ? 100
      : whiteCp <= -90000
      ? 0
      : terminalLabel === "½-½"
      ? 50
      : cpToWinPct(whiteCp, mateWhite);
  const clampedPct = whitePct === 0 ? 0 : whitePct === 100 ? 100 : Math.max(4, Math.min(96, whitePct));
  const label = formatEvalLabel(whiteCp, mateWhite, terminalLabel);

  const topIsWhite = orientation === "b";
  // White fills from bottom when White is at bottom, or from top when flipped.
  const scaleOrigin = topIsWhite ? "top" : "bottom";

  return (
    <div
      role="meter"
      aria-label={`Evaluation ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clampedPct)}
      title={`Evaluation: ${label}`}
      className="relative flex w-3.5 shrink-0 overflow-hidden rounded-md bg-[#1e293b] shadow-inner ring-1 ring-black/15 sm:w-8 dark:ring-white/10"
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
        className={`pointer-events-none absolute inset-x-0 hidden text-center font-mono text-[9.5px] font-bold leading-none tracking-tight tabular-nums sm:block ${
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
