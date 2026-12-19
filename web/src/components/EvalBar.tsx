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
  const label =
    mateWhite !== null
      ? `${mateWhite > 0 ? "" : "-"}M${Math.abs(mateWhite)}`
      : `${whiteCp >= 0 ? "+" : ""}${(whiteCp / 100).toFixed(1)}`;

  const topIsWhite = orientation === "b";
  const topPct = topIsWhite ? whitePct : 100 - whitePct;

  return (
    <div
      className="relative hidden w-6 shrink-0 flex-col overflow-hidden rounded-md ring-1 ring-slate-300 sm:flex dark:ring-slate-700"
      aria-label={`Evaluation ${label}`}
      title={`Evaluation: ${label}`}
    >
      <div
        className={`w-full transition-all duration-300 ${topIsWhite ? "bg-[#f4f1ea]" : "bg-[#1e293b]"}`}
        style={{ height: `${Math.max(4, Math.min(96, topPct))}%` }}
      />
      <div
        className={`w-full flex-1 transition-all duration-300 ${topIsWhite ? "bg-[#1e293b]" : "bg-[#f4f1ea]"}`}
      />
      <span
        className={`pointer-events-none absolute inset-x-0 text-center font-mono text-[9px] font-bold leading-none ${
          whitePct >= 50
            ? topIsWhite
              ? "top-1.5 text-slate-900"
              : "bottom-1.5 text-slate-900"
            : topIsWhite
            ? "bottom-1.5 text-white"
            : "top-1.5 text-white"
        }`}
      >
        {label}
      </span>
    </div>
  );
}
