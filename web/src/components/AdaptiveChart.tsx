"use client";

import React from "react";

interface AdaptiveChartProps {
  history: number[];
  minElo: number;
  maxElo: number;
}

export function AdaptiveChart({ history, minElo, maxElo }: AdaptiveChartProps) {
  if (history.length < 2) return null;
  const w = 280;
  const h = 44;
  const pad = 4;
  const span = Math.max(100, maxElo - minElo);
  const points = history
    .map((elo, idx) => {
      const x = pad + (idx / (history.length - 1)) * (w - pad * 2);
      const y = h - pad - ((elo - minElo) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const latest = history[history.length - 1];

  return (
    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-2.5 py-1.5">
      <div className="flex items-center justify-between text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
        <span>Adaptive Bot Strength</span>
        <span className="font-mono font-bold">{latest} Elo</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-1 h-10 w-full" aria-label="Adaptive strength chart">
        <polyline
          fill="none"
          stroke="#10b981"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points}
        />
      </svg>
    </div>
  );
}
