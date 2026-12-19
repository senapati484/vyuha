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
  discovered_check: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  fork: "bg-purple-500/15 text-purple-700 dark:text-purple-300",
  pin: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  hanging: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
  check: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};

function fmtCp(v: number): string {
  return v > 0 ? `+${v}` : `${v}`;
}

export function TracePanel({ trace, loading, onExplainLatest, canExplain }: TracePanelProps) {
  const deltaChips = trace
    ? [
        { label: "Mat", val: trace.evalDelta.material },
        { label: "King", val: trace.evalDelta.kingSafety },
        { label: "Pass", val: trace.evalDelta.passedPawns },
        { label: "Mob", val: trace.evalDelta.mobility },
        { label: "Rook", val: trace.evalDelta.rookFiles },
        { label: "Struc", val: trace.evalDelta.pawnStructure },
      ].filter((c) => Math.abs(c.val) >= 6)
    : [];

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
          <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Why this move?
        </span>
        {trace && (
          <span className="rounded bg-emerald-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
            {trace.planLabel}
          </span>
        )}
      </div>

      {loading && (
        <p className="mt-1.5 text-[11px] opacity-60">Analyzing threats and eval terms…</p>
      )}

      {!loading && !trace && (
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="text-[11px] opacity-60">
            After a move, see verified threats, plan, and HCE term shifts.
          </p>
          {canExplain && onExplainLatest && (
            <button
              type="button"
              onClick={onExplainLatest}
              className="shrink-0 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
            >
              Explain
            </button>
          )}
        </div>
      )}

      {!loading && trace && (
        <div className="mt-1.5 space-y-2">
          <p className="leading-relaxed text-slate-700 dark:text-slate-200">
            {trace.summary}
          </p>

          {trace.threats.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {trace.threats.map((t, i) => (
                <span
                  key={`${t.kind}-${t.square}-${i}`}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${THREAT_STYLE[t.kind] ?? "bg-slate-200 text-slate-700"}`}
                >
                  {t.kind.replace("_", " ")} · {t.square}
                </span>
              ))}
            </div>
          )}

          {deltaChips.length > 0 && (
            <div className="flex flex-wrap gap-1 font-mono text-[10px]">
              {deltaChips.map((c) => (
                <span
                  key={c.label}
                  className={`rounded px-1.5 py-0.5 ${
                    c.val > 0
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-red-500/15 text-red-700 dark:text-red-300"
                  }`}
                >
                  {c.label} {fmtCp(c.val)}
                </span>
              ))}
            </div>
          )}

          {trace.topLines.length > 0 && (
            <div className="flex gap-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
              <span>Top:</span>
              {trace.topLines.map((l) => (
                <span key={l.move}>
                  {l.move} ({fmtCp(l.score)})
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
