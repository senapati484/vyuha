"use client";

import React from "react";
import { cpToWinPct, PlyReview } from "@/lib/review";

interface EvalChartProps {
  plies: PlyReview[];
  viewPly: number;
  onSelectPly: (ply: number) => void;
}

const DOT_COLOR: Record<string, string> = {
  inaccuracy: "#f59e0b",
  mistake: "#f97316",
  blunder: "#ef4444",
};

export function EvalChart({ plies, viewPly, onSelectPly }: EvalChartProps) {
  if (plies.length === 0) return null;

  const w = 320;
  const h = 76;
  const padX = 6;
  const padY = 8;
  const total = plies.length;

  const series: number[] = [50];
  for (const p of plies) {
    if (p.evalAfterWhiteCp >= 90000) series.push(100);
    else if (p.evalAfterWhiteCp <= -90000) series.push(0);
    else series.push(cpToWinPct(p.evalAfterWhiteCp, p.mateWhite));
  }

  const xAt = (idx: number) => padX + (idx / Math.max(1, total)) * (w - padX * 2);
  const yAt = (wp: number) => padY + ((100 - wp) / 100) * (h - padY * 2);

  const linePts = series.map((wp, i) => `${xAt(i).toFixed(1)},${yAt(wp).toFixed(1)}`).join(" ");
  const areaPts = `${xAt(0).toFixed(1)},${(h - padY).toFixed(1)} ${linePts} ${xAt(total).toFixed(1)},${(h - padY).toFixed(1)}`;
  const activeIdx = Math.max(0, Math.min(total, viewPly));
  const activeX = xAt(activeIdx);
  const activeY = yAt(series[activeIdx]);

  const scrubAtClientX = (el: SVGSVGElement, clientX: number) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSelectPly(Math.round(relX * total));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubAtClientX(e.currentTarget, e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    scrubAtClientX(e.currentTarget, e.clientX);
  };

  const handleKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      onSelectPly(Math.max(0, activeIdx - 1));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      onSelectPly(Math.min(total, activeIdx + 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      onSelectPly(0);
    } else if (e.key === "End") {
      e.preventDefault();
      onSelectPly(total);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 py-2">
      <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-slate-500 dark:text-slate-400">
        <span>Advantage flow</span>
        <span className="font-mono tabular-nums">Ply {activeIdx}/{total}</span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="slider"
        aria-label="Game evaluation scrubber"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={activeIdx}
        aria-valuetext={`Ply ${activeIdx} of ${total}`}
        className="h-[68px] w-full cursor-pointer touch-none select-none overflow-visible rounded"
      >
        {/* Background black side & midline */}
        <rect
          x={padX}
          y={padY}
          width={w - padX * 2}
          height={h - padY * 2}
          rx="4"
          fill="#1e293b"
          opacity="0.88"
        />
        <polygon points={areaPts} fill="#f4f0e6" opacity="0.92" />
        <line
          x1={padX}
          y1={yAt(50)}
          x2={w - padX}
          y2={yAt(50)}
          stroke="#64748b"
          strokeWidth="0.9"
          strokeDasharray="3 3"
          opacity="0.7"
        />
        <polyline
          fill="none"
          stroke="#10b981"
          strokeWidth="1.8"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={linePts}
        />

        {/* Notable error markers */}
        {plies.map((p) => {
          const fill = DOT_COLOR[p.classification];
          if (!fill) return null;
          return (
            <circle
              key={p.ply}
              cx={xAt(p.ply)}
              cy={yAt(series[p.ply])}
              r={p.classification === "blunder" ? 3.2 : 2.3}
              fill={fill}
              stroke="#0f172a"
              strokeWidth="0.8"
            />
          );
        })}

        {/* Active ply indicator */}
        <line
          x1={activeX}
          y1={padY}
          x2={activeX}
          y2={h - padY}
          stroke="#10b981"
          strokeWidth="1.2"
          opacity="0.9"
        />
        <circle cx={activeX} cy={activeY} r="3.4" fill="#10b981" stroke="#ffffff" strokeWidth="1.2" />
      </svg>
    </div>
  );
}
