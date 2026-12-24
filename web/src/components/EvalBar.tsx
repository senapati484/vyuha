"use client";

import React from "react";
import { cpToWinPct } from "@/lib/review";

interface EvalBarProps {
  whiteCp: number;
  mateWhite: number | null;
  orientation: "w" | "b";
  terminalLabel?: string | null;
  neutral?: boolean;
}

function formatEvalLabel(
  whiteCp: number,
  mateWhite: number | null,
  terminalLabel?: string | null,
  neutral?: boolean
): string {
  if (terminalLabel) return terminalLabel;
  if (neutral) return "—";
  if (mateWhite !== null) {
    return `${mateWhite > 0 ? "" : "-"}M${Math.abs(mateWhite)}`;
  }
  if (whiteCp >= 90000) return "1-0";
  if (whiteCp <= -90000) return "0-1";
  const pawns = whiteCp / 100;
  const abs = Math.abs(pawns);
  const sign = pawns >= 0.05 ? "+" : pawns <= -0.05 ? "-" : "";
  if (abs >= 10) return `${sign}${Math.round(abs)}`;
  return `${sign}${abs.toFixed(1)}`;
}

export function EvalBar({
  whiteCp,
  mateWhite,
  orientation,
  terminalLabel,
  neutral,
}: EvalBarProps) {
  const whitePct =
    neutral
      ? 50
      : whiteCp >= 90000
      ? 100
      : whiteCp <= -90000
      ? 0
      : terminalLabel === "½-½"
      ? 50
      : cpToWinPct(whiteCp, mateWhite);
  const clampedPct =
    whitePct === 0 ? 0 : whitePct === 100 ? 100 : Math.max(4, Math.min(96, whitePct));
  const label = formatEvalLabel(whiteCp, mateWhite, terminalLabel, neutral);
  const winRounded = Math.round(whitePct);
  const titleText = terminalLabel
    ? terminalLabel === "Live"
      ? "Evaluation hidden during live online play"
      : `Result: ${terminalLabel}`
    : neutral
    ? "Waiting for engine evaluation"
    : `Eval ${label} · White ${winRounded}% / Black ${100 - winRounded}%`;

  const topIsWhite = orientation === "b";
  // White fills from bottom when White is at bottom, or from top when flipped.
  const scaleOrigin = topIsWhite ? "top" : "bottom";
  const whiteAdvantage = whitePct >= 50;

  return (
    <div
      role="meter"
      aria-label={`Evaluation ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clampedPct)}
      aria-valuetext={titleText}
      title={titleText}
      className="relative flex w-4 shrink-0 overflow-hidden rounded-md bg-[#1a2433] shadow-inner ring-1 ring-black/15 sm:w-9 dark:ring-white/10"
    >
      <div
        className="eval-bar-glide absolute inset-0 bg-[#f4f0e6]"
        style={{
          transformOrigin: scaleOrigin,
          transform: `scaleY(${clampedPct / 100})`,
          transition: "transform 360ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
      {/* Equilibrium midpoint tick (hidden when the boundary already marks 50/50) */}
      {Math.abs(whitePct - 50) > 1 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-slate-500/45"
        />
      )}
      <span
        className={`pointer-events-none absolute inset-x-0 hidden text-center font-mono text-[10px] font-bold leading-none tracking-tight tabular-nums sm:block ${
          whiteAdvantage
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
