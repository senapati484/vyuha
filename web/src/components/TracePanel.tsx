"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import { ReasoningTrace } from "@/engine/protocol";

interface TracePanelProps {
  trace: ReasoningTrace | null;
  loading: boolean;
  onExplainLatest?: () => void;
  canExplain: boolean;
}

const THREAT_STYLE: Record<string, string> = {
  mate: "bg-red-500/15 text-red-700 dark:text-red-300",
  back_rank: "bg-red-500/15 text-red-700 dark:text-red-300",
  discovered_check: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  fork: "bg-purple-500/15 text-purple-700 dark:text-purple-300",
  pin: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  hanging: "bg-orange-500/15 text-orange-800 dark:text-orange-300",
  check: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

function fmtCp(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 29000) {
    const plies = Math.max(0, 30000 - abs);
    const moves = plies === 0 ? 0 : Math.ceil(plies / 2);
    return v > 0 ? (moves === 0 ? "#" : `M${moves}`) : moves === 0 ? "-#" : `-M${moves}`;
  }
  return v > 0 ? `+${v}` : `${v}`;
}

function humanizeTraceSummary(summary: string): string {
  return summary
    .replace(/\b([a-h][1-8])([a-h][1-8])([qrbn])?\b/gi, (_m, f, t, p) =>
      p ? `${f}→${t}=${String(p).toUpperCase()}` : `${f}→${t}`
    )
    .replace(/Key positional shifts \(cp\):\s*/gi, "Key positional shifts: ")
    .trim();
}

export function TracePanel({ trace, loading, onExplainLatest, canExplain }: TracePanelProps) {
  const deltaChips = trace
    ? [
        { label: "Material", val: trace.evalDelta.material },
        { label: "King safety", val: trace.evalDelta.kingSafety },
        { label: "Passed pawns", val: trace.evalDelta.passedPawns },
        { label: "Mobility", val: trace.evalDelta.mobility },
        { label: "Rook files", val: trace.evalDelta.rookFiles },
        { label: "Structure", val: trace.evalDelta.pawnStructure },
      ].filter((c) => Math.abs(c.val) >= 6)
    : [];

  return (
    <div className="anim-panel-reveal space-y-3.5 text-xs">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-tight text-slate-800 dark:text-slate-100">
          <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Move reasoning
        </span>
        {trace && (
          <span className="font-mono text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
            {trace.planLabel}
          </span>
        )}
      </div>

      {loading && (
        <div className="space-y-2 py-2" aria-busy="true">
          <div className="h-3 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
          <div className="h-3 w-3/5 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
          <div className="flex gap-1.5 pt-1">
            <div className="h-4 w-16 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
            <div className="h-4 w-20 animate-pulse rounded bg-slate-200 dark:bg-white/10" />
          </div>
        </div>
      )}

      {!loading && !trace && (
        <div className="space-y-3 py-6 text-center">
          <p className="mx-auto max-w-[230px] leading-relaxed text-slate-600 dark:text-slate-400">
            Play a move to inspect tactical threats, candidate lines, and positional shifts.
          </p>
          {canExplain && onExplainLatest && (
            <button
              type="button"
              onClick={onExplainLatest}
              className="btn-tactile rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.16),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-emerald-500"
            >
              Explain latest move
            </button>
          )}
        </div>
      )}

      {!loading && trace && (
        <div key={trace.bestMove + trace.score} className="anim-panel-reveal space-y-4">
          {/* Editorial annotation line — zero nested card box */}
          <p className="border-l-2 border-emerald-600/80 pl-3 text-[13px] leading-relaxed text-slate-800 dark:border-emerald-500/75 dark:text-slate-100">
            {humanizeTraceSummary(trace.summary)}
          </p>

          {trace.threats.length > 0 && (
            <div>
              <p className="mb-1 border-b border-[var(--border-hairline)] pb-1 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                Detected threats
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1.5">
                {trace.threats.map((t, i) => (
                  <span
                    key={`${t.kind}-${t.square}-${i}`}
                    className={`rounded px-2 py-0.5 text-[10.5px] font-medium ${THREAT_STYLE[t.kind] ?? "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-200"}`}
                  >
                    {t.kind.replaceAll("_", " ")} · <span className="font-mono">{t.square}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {deltaChips.length > 0 && (
            <div>
              <p className="mb-1 border-b border-[var(--border-hairline)] pb-1 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                Position shifts (cp)
              </p>
              <div className="divide-y divide-[var(--border-hairline)] font-mono text-[11px] tabular-nums">
                {deltaChips.map((c) => (
                  <div key={c.label} className="flex items-center justify-between py-1.5">
                    <span className="font-sans text-[11px] text-slate-600 dark:text-slate-300">
                      {c.label}
                    </span>
                    <span
                      className={`font-semibold ${
                        c.val > 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400"
                      }`}
                    >
                      {fmtCp(c.val)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {trace.topLines.length > 0 && (
            <div>
              <p className="mb-1 border-b border-[var(--border-hairline)] pb-1 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                Top alternatives
              </p>
              <div className="divide-y divide-[var(--border-hairline)] font-mono text-[11px] tabular-nums">
                {trace.topLines.map((l) => (
                  <div
                    key={l.move}
                    className="flex items-center justify-between py-1.5 text-slate-800 dark:text-slate-100"
                  >
                    <span className="font-semibold">{l.move}</span>
                    <span className="text-slate-500 dark:text-slate-400">{fmtCp(l.score)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
