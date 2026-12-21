"use client";

import React, { useEffect, useState } from "react";
import { Check, Moon, Sun, Volume2, VolumeX, X } from "lucide-react";
import { ChessPiece, PieceCode } from "./pieces";
import {
  AnimMode,
  BOARD_FINISHES,
  BOARD_THEMES,
  BlindfoldMode,
  BoardThemeId,
  CoordMode,
  PIECE_SETS,
  UiPreferences,
} from "@/lib/preferences";

type CustomTab = "boards" | "pieces" | "gameplay";

interface CustomizeModalProps {
  open: boolean;
  prefs: UiPreferences;
  onChange: (patch: Partial<UiPreferences>) => void;
  onClose: () => void;
}

const PREVIEW_PIECES: Array<PieceCode | null> = [
  "bb", "bq", "bp",
  null, null, null,
  "wn", "wk", "wr",
];
const PREVIEW_RANKS = ["8", "7", "6"];
const PREVIEW_FILES = ["a", "b", "c"];

function ToggleRow({
  label,
  hint,
  checked,
  onToggle,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-subtle)]/55 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-xs font-semibold">{label}</p>
        <p className="text-[10.5px] text-slate-500 dark:text-slate-400">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 ${
          checked ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
            checked ? "translate-x-[18px]" : "translate-x-[3px]"
          }`}
        />
      </button>
    </div>
  );
}

export function CustomizeModal({ open, prefs, onChange, onClose }: CustomizeModalProps) {
  const [tab, setTab] = useState<CustomTab>("boards");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const theme = BOARD_THEMES[prefs.boardTheme];

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 backdrop-blur-[3px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Board and pieces customizer"
    >
      <div className="anim-modal-in flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[720px] flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.72)] sm:max-h-[88dvh] sm:p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-[-0.02em]">Board &amp; Pieces</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tailor your board palette, sculpted pieces, and feel. Changes apply instantly.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="btn-tactile rounded-lg p-1.5 text-slate-500 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div
          role="tablist"
          aria-label="Customize sections"
          className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 text-xs font-semibold"
        >
          {(
            [
              ["boards", "Boards"],
              ["pieces", "Pieces"],
              ["gameplay", "Gameplay"],
            ] as Array<[CustomTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`btn-tactile rounded-lg py-1.5 transition-colors ${
                tab === id
                  ? "bg-[var(--surface-elevated)] text-slate-900 shadow-sm dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Main Split: Controls + Live 3x3 Preview */}
        <div className="-mx-1 mt-3 grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto px-1 py-1.5 sm:grid-cols-[1fr_224px]">
          <div className="space-y-3">
            {tab === "boards" && (
              <div className="space-y-3.5">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Themes ({Object.keys(BOARD_THEMES).length})
                  </p>
                  <div className="-mx-0.5 grid max-h-[208px] grid-cols-2 gap-2 overflow-y-auto px-0.5 py-0.5 sm:grid-cols-4">
                    {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                      const t = BOARD_THEMES[id];
                      const active = prefs.boardTheme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onChange({ boardTheme: id })}
                          className={`btn-tactile relative flex flex-col items-center gap-1 rounded-xl p-2 ring-inset transition-colors ${
                            active
                              ? "bg-emerald-500/10 ring-2 ring-emerald-500"
                              : "bg-[var(--surface-subtle)]/40 ring-1 ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
                          }`}
                        >
                          <span className="relative grid h-11 w-11 grid-cols-2 grid-rows-2 overflow-hidden rounded-lg shadow-sm ring-1 ring-black/15">
                            {prefs.boardFinish !== "clean" && (
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute inset-0 board-finish-${prefs.boardFinish}`}
                              />
                            )}
                            <span style={{ backgroundColor: t.light }} />
                            <span style={{ backgroundColor: t.dark }} />
                            <span style={{ backgroundColor: t.dark }} />
                            <span style={{ backgroundColor: t.light }} />
                          </span>
                          <span className="text-[10.5px] font-semibold">{t.label}</span>
                          {active && (
                            <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm">
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Surface texture ({BOARD_FINISHES.length})
                  </p>
                  <div className="-mx-0.5 grid max-h-[168px] grid-cols-2 gap-1.5 overflow-y-auto px-0.5 py-0.5 sm:grid-cols-2 md:grid-cols-4">
                    {BOARD_FINISHES.map((fin) => {
                      const active = prefs.boardFinish === fin.id;
                      return (
                        <button
                          key={fin.id}
                          type="button"
                          onClick={() => onChange({ boardFinish: fin.id })}
                          className={`btn-tactile flex items-center gap-2 rounded-xl p-1.5 text-left ring-inset transition-colors ${
                            active
                              ? "bg-emerald-500/10 ring-2 ring-emerald-500"
                              : "bg-[var(--surface-subtle)]/45 ring-1 ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
                          }`}
                        >
                          <span className="relative grid h-8 w-8 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden rounded-md ring-1 ring-black/15">
                            {fin.id !== "clean" && (
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute inset-0 board-finish-${fin.id}`}
                              />
                            )}
                            <span style={{ backgroundColor: theme.light }} />
                            <span style={{ backgroundColor: theme.dark }} />
                            <span style={{ backgroundColor: theme.dark }} />
                            <span style={{ backgroundColor: theme.light }} />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[11px] font-bold leading-tight">
                              {fin.label}
                            </span>
                            <span className="block truncate text-[9.5px] text-slate-500 dark:text-slate-400">
                              {fin.tagline}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {tab === "pieces" && (
              <div className="-mx-0.5 max-h-[348px] space-y-2 overflow-y-auto px-0.5 py-0.5">
                {PIECE_SETS.map((set) => {
                  const active = prefs.pieceSet === set.id;
                  return (
                    <button
                      key={set.id}
                      type="button"
                      onClick={() => onChange({ pieceSet: set.id })}
                      className={`btn-tactile flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left ring-inset transition-colors ${
                        active
                          ? "bg-emerald-500/10 ring-2 ring-emerald-500"
                          : "bg-[var(--surface-subtle)]/40 ring-1 ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-bold">{set.label}</p>
                          <span className="rounded bg-black/5 px-1 py-0.5 font-mono text-[8.5px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                            {set.license}
                          </span>
                        </div>
                        <p className="truncate text-[10.5px] text-slate-500 dark:text-slate-400">
                          {set.tagline}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-[var(--surface-elevated)] px-2 py-1 ring-1 ring-[var(--border-hairline)]">
                        <ChessPiece code="wk" pieceSet={set.id} className="h-7 w-7" />
                        <ChessPiece code="wq" pieceSet={set.id} className="h-7 w-7" />
                        <ChessPiece code="bn" pieceSet={set.id} onDark={prefs.dark} className="h-7 w-7" />
                        <ChessPiece code="bp" pieceSet={set.id} onDark={prefs.dark} className="h-7 w-7" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {tab === "gameplay" && (
              <div className="space-y-2.5">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Coordinates
                  </p>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 text-xs font-semibold">
                    {(
                      [
                        ["inside", "Inside"],
                        ["outside", "Outside"],
                        ["off", "Hidden"],
                      ] as Array<[CoordMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChange({ coordMode: mode })}
                        className={`btn-tactile rounded-lg py-1.5 ${
                          prefs.coordMode === mode
                            ? "bg-[var(--surface-elevated)] shadow-sm"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Move animation
                  </p>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 text-xs font-semibold">
                    {(
                      [
                        ["normal", "Normal"],
                        ["snappy", "Snappy"],
                        ["off", "Off"],
                      ] as Array<[AnimMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChange({ animMode: mode })}
                        className={`btn-tactile rounded-lg py-1.5 ${
                          prefs.animMode === mode
                            ? "bg-[var(--surface-elevated)] shadow-sm"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Blindfold training
                  </p>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 text-xs font-semibold">
                    {(
                      [
                        ["off", "Off"],
                        ["discs", "Discs"],
                        ["full", "Full"],
                      ] as Array<[BlindfoldMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChange({ blindfoldMode: mode })}
                        className={`btn-tactile rounded-lg py-1.5 ${
                          prefs.blindfoldMode === mode
                            ? "bg-[var(--surface-elevated)] shadow-sm"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <ToggleRow
                  label="Square control heatmap (M)"
                  hint="Blue/red attack balance overlay (off in live matches)"
                  checked={prefs.showHeatmap}
                  onToggle={() => onChange({ showHeatmap: !prefs.showHeatmap })}
                />
                <ToggleRow
                  label="Hover threat arrows"
                  hint="Always show attack/defense lines on hover (or hold Shift)"
                  checked={prefs.showHoverThreats}
                  onToggle={() => onChange({ showHoverThreats: !prefs.showHoverThreats })}
                />
                <ToggleRow
                  label="Highlight last move"
                  hint="Tint origin and destination squares"
                  checked={prefs.highlightLastMove}
                  onToggle={() => onChange({ highlightLastMove: !prefs.highlightLastMove })}
                />
                <ToggleRow
                  label="Premoves"
                  hint="Queue your reply while the opponent thinks"
                  checked={prefs.premoves}
                  onToggle={() => onChange({ premoves: !prefs.premoves })}
                />
                <ToggleRow
                  label="Bot banter"
                  hint="Show contextual bot reactions"
                  checked={prefs.botBanter}
                  onToggle={() => onChange({ botBanter: !prefs.botBanter })}
                />

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onChange({ soundOn: !prefs.soundOn })}
                    className="btn-tactile flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] py-2 text-xs font-semibold"
                  >
                    {prefs.soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 opacity-60" />}
                    SFX: {prefs.soundOn ? "On" : "Off"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ dark: !prefs.dark })}
                    className="btn-tactile flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] py-2 text-xs font-semibold"
                  >
                    {prefs.dark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                    {prefs.dark ? "Dark" : "Light"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Live 3x3 Preview Board */}
          <div className="flex flex-col items-center justify-start gap-2.5">
            <div className="w-full max-w-[220px] rounded-2xl bg-[var(--surface-subtle)] p-2.5 ring-1 ring-[var(--border-hairline)]">
              <div className="flex items-stretch gap-1">
                {prefs.coordMode === "outside" && (
                  <div className="grid w-3 grid-rows-3 text-center font-mono text-[9.5px] font-semibold text-slate-500 dark:text-slate-400">
                    {PREVIEW_RANKS.map((r) => (
                      <span key={r} className="flex items-center justify-center">
                        {r}
                      </span>
                    ))}
                  </div>
                )}
                <div className="relative grid aspect-square flex-1 grid-cols-3 grid-rows-3 overflow-hidden rounded-lg ring-1 ring-black/15">
                  {prefs.boardFinish !== "clean" && (
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 z-10 board-finish-${prefs.boardFinish}`}
                    />
                  )}
                  {PREVIEW_PIECES.map((code, idx) => {
                    const r = Math.floor(idx / 3);
                    const c = idx % 3;
                    const isLight = (r + c) % 2 === 0;
                    const isLastSample = prefs.highlightLastMove && (idx === 4 || idx === 6);
                    const bg = isLastSample
                      ? isLight
                        ? theme.lastLight
                        : theme.lastDark
                      : isLight
                      ? theme.light
                      : theme.dark;
                    const labelColor = isLight ? theme.dark : theme.light;
                    return (
                      <div
                        key={idx}
                        className="relative flex items-center justify-center"
                        style={{ backgroundColor: bg }}
                      >
                        {prefs.coordMode === "inside" && c === 0 && (
                          <span
                            className="absolute left-0.5 top-0.5 font-mono text-[9px] font-bold leading-none opacity-80"
                            style={{ color: labelColor }}
                          >
                            {PREVIEW_RANKS[r]}
                          </span>
                        )}
                        {prefs.coordMode === "inside" && r === 2 && (
                          <span
                            className="absolute bottom-0.5 right-0.5 font-mono text-[9px] font-bold leading-none opacity-80"
                            style={{ color: labelColor }}
                          >
                            {PREVIEW_FILES[c]}
                          </span>
                        )}
                        {code && prefs.blindfoldMode === "discs" && (
                          <span
                            aria-hidden="true"
                            className={`h-[56%] w-[56%] rounded-full shadow-sm ring-2 ${
                              code[0] === "w"
                                ? "bg-gradient-to-br from-[#fcfaf4] to-[#cfc4ac] ring-[#1e293b]/70"
                                : "bg-gradient-to-br from-[#3b4a5e] to-[#0f172a] ring-white/45"
                            }`}
                          />
                        )}
                        {code && prefs.blindfoldMode === "off" && (
                          <ChessPiece
                            code={code}
                            pieceSet={prefs.pieceSet}
                            className={`relative z-20 drop-shadow-[0_2px_2px_rgba(0,0,0,0.2)] ${
                              prefs.coordMode === "inside"
                                ? "h-[78%] w-[78%] translate-y-[4%]"
                                : "h-[86%] w-[86%]"
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              {prefs.coordMode === "outside" && (
                <div className="mt-0.5 flex items-center gap-1">
                  <span className="w-3" />
                  <div className="grid flex-1 grid-cols-3 text-center font-mono text-[9.5px] font-semibold text-slate-500 dark:text-slate-400">
                    {PREVIEW_FILES.map((f) => (
                      <span key={f}>{f}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <p className="text-center font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
              {theme.label} · {prefs.boardFinish} ·{" "}
              {PIECE_SETS.find((s) => s.id === prefs.pieceSet)?.label}
            </p>
          </div>
        </div>

        <div className="mt-4 flex justify-end border-t border-[var(--border-hairline)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
