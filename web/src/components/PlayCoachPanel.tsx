"use client";

import React from "react";
import {
  ArrowLeft,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { CharacterAvatar } from "./CharacterAvatar";
import { ChessPiece } from "./pieces";
import {
  COACH_LEVELS,
  CoachLevel,
  CoachProfile,
  CoachVerbosity,
  VoiceEngineMode,
} from "@/data/coaches";
import { PieceSetId } from "@/lib/preferences";

interface PlayCoachPanelProps {
  coach: CoachProfile;
  level: CoachLevel;
  color: "w" | "b" | "random";
  voiceEnabled: boolean;
  voiceEngine: VoiceEngineMode;
  verbosity: CoachVerbosity;
  pauseOnBlunder: boolean;
  speaking: boolean;
  active: boolean;
  message: string;
  pieceSet: PieceSetId;
  canRetry: boolean;
  onBack: () => void;
  onOpenPicker: () => void;
  onLevel: (lvl: CoachLevel) => void;
  onColor: (c: "w" | "b" | "random") => void;
  onToggleVoice: () => void;
  onVoiceEngine: (mode: VoiceEngineMode) => void;
  onVerbosity: (v: CoachVerbosity) => void;
  onPauseOnBlunder: (v: boolean) => void;
  onReplayVoice: () => void;
  onStart: () => void;
  onHint: () => void;
  onRetry: () => void;
  onExplain: () => void;
}

export function PlayCoachPanel({
  coach,
  level,
  color,
  voiceEnabled,
  voiceEngine,
  verbosity,
  pauseOnBlunder,
  speaking,
  active,
  message,
  pieceSet,
  canRetry,
  onBack,
  onOpenPicker,
  onLevel,
  onColor,
  onToggleVoice,
  onVoiceEngine,
  onVerbosity,
  onPauseOnBlunder,
  onReplayVoice,
  onStart,
  onHint,
  onRetry,
  onExplain,
}: PlayCoachPanelProps) {
  return (
    <div className="anim-panel-reveal -mx-0.5 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-0.5 py-0.5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="btn-tactile -ml-1.5 flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-semibold text-slate-500 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <span className="text-xs font-bold">Play Coach</span>
        <button
          type="button"
          onClick={onToggleVoice}
          aria-label={voiceEnabled ? "Mute voiceover" : "Enable voiceover"}
          title={voiceEnabled ? "Voiceover On" : "Voiceover Muted"}
          className="btn-tactile -mr-1.5 rounded-lg p-1.5 hover:bg-[var(--surface-subtle)]"
        >
          {voiceEnabled ? (
            <Volume2
              className={`h-4 w-4 ${
                speaking
                  ? "animate-pulse text-emerald-500"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            />
          ) : (
            <VolumeX className="h-4 w-4 text-slate-400" />
          )}
        </button>
      </div>

      {/* Selected Legend Coach Card */}
      <div className="space-y-2 rounded-2xl bg-[var(--surface-subtle)]/75 p-3 ring-1 ring-inset ring-[var(--border-hairline)]">
        <div className="flex items-start gap-2.5">
          <button
            type="button"
            onClick={onOpenPicker}
            title="Change coach"
            className="shrink-0 transition-transform hover:scale-105"
          >
            <CharacterAvatar
              seed={coach.id}
              accent={coach.accent}
              skin={coach.skin}
              hair={coach.hair}
              outfit={coach.outfit}
              glasses={coach.glasses}
              beard={coach.beard}
              size="lg"
              className={speaking ? "ring-2 ring-emerald-400" : ""}
            />
            <span className="mt-1 block text-center text-[9.5px] font-bold text-emerald-700 dark:text-emerald-400">
              Switch
            </span>
          </button>

          <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm bg-[var(--surface-elevated)] px-3 py-2 text-xs leading-relaxed shadow-sm ring-1 ring-[var(--border-hairline)]">
            <div className="mb-0.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-[11.5px] font-bold">{coach.name}</span>
                <span className="truncate text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  {coach.styleTag}
                </span>
              </div>
              <button
                type="button"
                onClick={onReplayVoice}
                title="Replay voiceover"
                className="shrink-0 font-mono text-[10px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Replay
              </button>
            </div>
            <p className="text-[11.5px] text-slate-700 dark:text-slate-200">{message}</p>
          </div>
        </div>

        {/* Repertoire Tags */}
        <div className="flex flex-wrap gap-1">
          {coach.repertoireTags.map((op) => (
            <span
              key={op}
              className="rounded-md bg-[var(--surface-panel)] px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 ring-1 ring-[var(--border-hairline)] dark:text-slate-300"
            >
              {op}
            </span>
          ))}
        </div>
      </div>

      {!active ? (
        <>
          {/* Color Picker */}
          <div className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)]/55 px-3 py-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Play As
            </span>
            <div className="flex gap-1">
              {(["w", "random", "b"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onColor(c)}
                  aria-label={c === "w" ? "White" : c === "b" ? "Black" : "Random"}
                  className={`btn-tactile flex h-8 w-8 items-center justify-center rounded-lg ${
                    color === c
                      ? "bg-[var(--surface-elevated)] ring-2 ring-inset ring-emerald-500"
                      : "opacity-70 hover:opacity-100"
                  }`}
                >
                  {c === "w" && <ChessPiece code="wk" pieceSet={pieceSet} className="h-5 w-5" />}
                  {c === "b" && (
                    <ChessPiece code="bk" pieceSet={pieceSet} onDark className="h-5 w-5" />
                  )}
                  {c === "random" && (
                    <span
                      className="h-4 w-4 rounded-full ring-1 ring-black/25"
                      style={{ background: "linear-gradient(135deg, #fbf7ee 50%, #1c2836 50%)" }}
                    />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty Cards */}
          <div className="space-y-1.5">
            {COACH_LEVELS.map((lvl) => {
              const sel = level === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => onLevel(lvl.id)}
                  className={`btn-tactile block w-full rounded-xl p-2.5 text-left ring-inset transition-colors ${
                    sel
                      ? "bg-emerald-500/12 ring-2 ring-emerald-500"
                      : "bg-[var(--surface-subtle)]/55 ring-1 ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">{lvl.label}</span>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                      ~{lvl.elo}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10.5px] text-slate-500 dark:text-slate-400">
                    {lvl.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Coaching & Voiceover Preferences */}
          <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 p-2.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Feedback
              </span>
              <div className="flex rounded-lg bg-[var(--surface-panel)] p-0.5 ring-1 ring-[var(--border-hairline)]">
                {(
                  [
                    { id: "every", label: "Every move" },
                    { id: "key", label: "Key moments" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onVerbosity(opt.id)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      verbosity === opt.id
                        ? "bg-emerald-600 text-white"
                        : "text-slate-500 dark:text-slate-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Voice
              </span>
              <div className="flex rounded-lg bg-[var(--surface-panel)] p-0.5 ring-1 ring-[var(--border-hairline)]">
                {(
                  [
                    { id: "auto", label: "Auto" },
                    { id: "neural", label: "HD" },
                    { id: "system", label: "System" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onVoiceEngine(opt.id)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      voiceEngine === opt.id
                        ? "bg-emerald-600 text-white"
                        : "text-slate-500 dark:text-slate-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Pause on blunders (offer Take Back)
              </span>
              <button
                type="button"
                role="switch"
                aria-label="Pause on blunders"
                aria-checked={pauseOnBlunder}
                onClick={() => onPauseOnBlunder(!pauseOnBlunder)}
                className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full transition-colors ${
                  pauseOnBlunder ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                    pauseOnBlunder ? "translate-x-[18px]" : "translate-x-[2px]"
                  }`}
                />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onStart}
            className="btn-tactile mt-auto w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-[0_1px_2px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.18)] hover:bg-emerald-500"
          >
            Start with {coach.name}
          </button>
        </>
      ) : (
        /* Live Coach Controls */
        <div className="mt-auto grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onHint}
            className="btn-tactile flex flex-col items-center gap-1 rounded-xl bg-[var(--surface-subtle)] py-2.5 text-[10.5px] font-semibold hover:bg-slate-200 dark:hover:bg-white/10"
          >
            <Lightbulb className="h-4 w-4 text-amber-500" />
            Hint
          </button>
          <button
            type="button"
            disabled={!canRetry}
            onClick={onRetry}
            className="btn-tactile flex flex-col items-center gap-1 rounded-xl bg-[var(--surface-subtle)] py-2.5 text-[10.5px] font-semibold hover:bg-slate-200 disabled:opacity-40 dark:hover:bg-white/10"
          >
            <RotateCcw className="h-4 w-4 text-sky-500" />
            Retry
          </button>
          <button
            type="button"
            onClick={onExplain}
            className="btn-tactile flex flex-col items-center gap-1 rounded-xl bg-emerald-500/12 py-2.5 text-[10.5px] font-semibold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
          >
            <Sparkles className="h-4 w-4" />
            Why?
          </button>
        </div>
      )}
    </div>
  );
}
