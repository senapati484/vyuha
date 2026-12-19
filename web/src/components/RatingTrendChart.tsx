"use client";

import React from "react";
import { RatingHistoryPoint } from "@/lib/onlineTypes";

interface RatingTrendChartProps {
  points: RatingHistoryPoint[];
  currentRating: number;
}

export function RatingTrendChart({ points, currentRating }: RatingTrendChartProps) {
  const series = points.length >= 2
    ? points.map((p) => p.rating)
    : [currentRating, currentRating];

  const minVal = Math.min(...series) - 25;
  const maxVal = Math.max(...series) + 25;
  const span = Math.max(40, maxVal - minVal);
  const w = 460;
  const h = 84;
  const padX = 8;
  const padY = 8;

  const xAt = (i: number) => padX + (i / Math.max(1, series.length - 1)) * (w - padX * 2);
  const yAt = (v: number) => padY + (1 - (v - minVal) / span) * (h - padY * 2);

  const linePts = series.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");
  const areaPts = `${xAt(0).toFixed(1)},${(h - padY).toFixed(1)} ${linePts} ${xAt(series.length - 1).toFixed(1)},${(h - padY).toFixed(1)}`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-20 w-full select-none overflow-visible"
      role="img"
      aria-label="Rating progression chart"
    >
      <defs>
        <linearGradient id="rating-area-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPts} fill="url(#rating-area-grad)" />
      <polyline
        fill="none"
        stroke="#10b981"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={linePts}
      />
      <circle
        cx={xAt(series.length - 1)}
        cy={yAt(series[series.length - 1])}
        r="3.5"
        fill="#10b981"
        stroke="#0f172a"
        strokeWidth="1.2"
      />
    </svg>
  );
}
