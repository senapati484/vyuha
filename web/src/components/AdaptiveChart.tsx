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
    <div className="anim-panel-reveal rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
      <div className="flex items-center justify-between text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
        <span>Adaptive strength</span>
        <span className="font-mono font-bold tabular-nums">{latest} Elo</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-1 h-10 w-full" aria-label="Adaptive strength chart">
        <polyline
          key={history.length}
          pathLength={1}
          className="anim-chart-draw"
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
