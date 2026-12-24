"use client";

import React from "react";
import { BookOpen, Star } from "lucide-react";
import { MoveClass } from "@/lib/review";

export interface BadgeMeta {
  label: string;
  symbol: string;
  bg: string;
  fg: string;
  tint: string;
  textClass: string;
}

export const MOVE_BADGE_META: Record<MoveClass, BadgeMeta> = {
  great: {
    label: "Great",
    symbol: "!",
    bg: "#0ea5e9",
    fg: "#ffffff",
    tint: "rgba(14, 165, 233, 0.34)",
    textClass: "text-sky-600 dark:text-sky-400",
  },
  best: {
    label: "Best",
    symbol: "★",
    bg: "#10b981",
    fg: "#ffffff",
    tint: "rgba(16, 185, 129, 0.30)",
    textClass: "text-emerald-700 dark:text-emerald-400",
  },
  excellent: {
    label: "Excellent",
    symbol: "✓",
    bg: "#14b8a6",
    fg: "#ffffff",
    tint: "rgba(20, 184, 166, 0.25)",
    textClass: "text-teal-700 dark:text-teal-400",
  },
  good: {
    label: "Good",
    symbol: "✓",
    bg: "#64748b",
    fg: "#ffffff",
    tint: "rgba(100, 116, 139, 0.22)",
    textClass: "text-slate-600 dark:text-slate-300",
  },
  book: {
    label: "Book",
    symbol: "B",
    bg: "#a16207",
    fg: "#ffffff",
    tint: "rgba(180, 120, 40, 0.28)",
    textClass: "text-amber-700 dark:text-amber-400",
  },
  forced: {
    label: "Forced",
    symbol: "□",
    bg: "#64748b",
    fg: "#ffffff",
    tint: "rgba(100, 116, 139, 0.20)",
    textClass: "text-slate-500 dark:text-slate-400",
  },
  inaccuracy: {
    label: "Inaccuracy",
    symbol: "?!",
    bg: "#eab308",
    fg: "#1e293b",
    tint: "rgba(234, 179, 8, 0.34)",
    textClass: "text-amber-700 dark:text-amber-400",
  },
  mistake: {
    label: "Mistake",
    symbol: "?",
    bg: "#f97316",
    fg: "#ffffff",
    tint: "rgba(249, 115, 22, 0.36)",
    textClass: "text-orange-700 dark:text-orange-400",
  },
  blunder: {
    label: "Blunder",
    symbol: "??",
    bg: "#dc2626",
    fg: "#ffffff",
    tint: "rgba(220, 38, 38, 0.40)",
    textClass: "text-red-700 dark:text-red-400",
  },
};

interface MoveBadgeProps {
  classification: MoveClass;
  size?: "sm" | "md" | "board";
  className?: string;
}

export function MoveBadge({ classification, size = "sm", className = "" }: MoveBadgeProps) {
  const m = MOVE_BADGE_META[classification];
  const dims =
    size === "board"
      ? "h-6 w-6 text-[10px] shadow-[0_3px_8px_rgba(0,0,0,0.45)] ring-2 ring-white/90"
      : size === "md"
      ? "h-6 w-6 text-[10px] ring-1 ring-white/25"
      : "h-[18px] w-[18px] text-[10px]";

  return (
    <span
      title={m.label}
      aria-label={m.label}
      style={{ backgroundColor: m.bg, color: m.fg }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-mono font-extrabold leading-none tracking-tight ${dims} ${className}`}
    >
      {classification === "best" ? (
        <Star className={size === "sm" ? "h-2.5 w-2.5 fill-current" : "h-3.5 w-3.5 fill-current"} />
      ) : classification === "book" ? (
        <BookOpen className={size === "sm" ? "h-2.5 w-2.5" : "h-3.5 w-3.5"} />
      ) : (
        m.symbol
      )}
    </span>
  );
}
