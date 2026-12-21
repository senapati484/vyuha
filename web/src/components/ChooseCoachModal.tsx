"use client";

import React, { useEffect, useState } from "react";
import { Cpu, Play, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { CharacterAvatar } from "./CharacterAvatar";
import { CoachProfile, VoiceEngineMode, VYUHA_COACHES } from "@/data/coaches";
import {
  coachVoiceEngine,
  listBestEnglishVoices,
  NeuralState,
} from "@/lib/coachVoice";

interface ChooseCoachModalProps {
  open: boolean;
  selectedId: string;
  voiceEnabled: boolean;
  voiceEngine: VoiceEngineMode;
  speechRate: number;
  systemVoiceName: string | null;
  onToggleVoice: () => void;
  onVoiceEngine: (mode: VoiceEngineMode) => void;
  onSpeechRate: (rate: number) => void;
  onSystemVoiceName: (name: string | null) => void;
  onSelect: (coach: CoachProfile) => void;
  onClose: () => void;
}

const SPEED_OPTIONS = [
  { label: "0.9×", value: 0.9 },
  { label: "1.0×", value: 1.0 },
  { label: "1.1×", value: 1.1 },
  { label: "1.2×", value: 1.2 },
];

export function ChooseCoachModal({
  open,
  selectedId,
  voiceEnabled,
  voiceEngine,
  speechRate,
  systemVoiceName,
  onToggleVoice,
  onVoiceEngine,
  onSpeechRate,
  onSystemVoiceName,
  onSelect,
  onClose,
}: ChooseCoachModalProps) {
  const [previewId, setPreviewId] = useState(selectedId);
  const [speaking, setSpeaking] = useState(false);
  const [neuralState, setNeuralState] = useState<NeuralState>(() =>
    coachVoiceEngine.getNeuralState()
  );
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);

  const previewCoach =
    VYUHA_COACHES.find((c) => c.id === previewId) ?? VYUHA_COACHES[0];

  useEffect(() => {
    const unsub = coachVoiceEngine.subscribeNeuralState(setNeuralState);
    return unsub;
  }, []);

  useEffect(() => {
    if (!open) {
      coachVoiceEngine.stop();
      queueMicrotask(() => setSpeaking(false));
      return;
    }
    queueMicrotask(() => setPreviewId(selectedId));
    const refreshVoices = () => setSystemVoices(listBestEnglishVoices());
    refreshVoices();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.removeEventListener?.("voiceschanged", refreshVoices);
      }
      coachVoiceEngine.stop();
    };
  }, [open, selectedId, onClose]);

  if (!open) return null;

  const speakPreview = (coach: CoachProfile) => {
    coachVoiceEngine.speak(coach.intro, coach, {
      engine: voiceEngine,
      rateMultiplier: speechRate,
      overrideVoiceName: systemVoiceName,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
    });
  };

  const handlePreviewClick = (coach: CoachProfile) => {
    setPreviewId(coach.id);
    if (voiceEnabled) speakPreview(coach);
  };

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 backdrop-blur-[3px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Choose your coach"
    >
      <div className="anim-modal-in flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.72)] sm:max-h-[90dvh] sm:p-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={voiceEnabled ? "Mute coach voice" : "Enable coach voice"}
            className="btn-tactile rounded-lg p-1.5 text-slate-600 hover:bg-[var(--surface-subtle)] dark:text-slate-300"
          >
            {voiceEnabled ? (
              <Volume2 className="h-4 w-4 text-emerald-500" />
            ) : (
              <VolumeX className="h-4 w-4 opacity-60" />
            )}
          </button>
          <div className="text-center">
            <h2 className="text-base font-bold tracking-[-0.02em]">
              Choose Your Coach
            </h2>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
              8 World Champions &amp; legends · authentic styles, openings &amp; voices
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="btn-tactile rounded-lg p-1.5 text-slate-500 hover:bg-[var(--surface-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="-mx-0.5 mt-3.5 flex-1 space-y-3.5 overflow-y-auto px-0.5 py-0.5">
          {/* Live Coach Preview */}
          <div className="flex items-start gap-3 rounded-xl bg-[var(--surface-subtle)]/75 p-3 ring-1 ring-inset ring-[var(--border-hairline)]">
            <CharacterAvatar
              seed={previewCoach.id}
              accent={previewCoach.accent}
              skin={previewCoach.skin}
              hair={previewCoach.hair}
              outfit={previewCoach.outfit}
              glasses={previewCoach.glasses}
              beard={previewCoach.beard}
              size="xl"
              className={speaking ? "ring-2 ring-emerald-400" : ""}
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="text-sm font-bold">{previewCoach.name}</span>
                    <span className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums dark:bg-white/10">
                      {previewCoach.botElo}
                    </span>
                    <span className="hidden font-mono text-[9.5px] text-slate-500 sm:inline dark:text-slate-400">
                      {previewCoach.era}
                    </span>
                  </div>
                <button
                  type="button"
                  onClick={() => speakPreview(previewCoach)}
                  className="btn-tactile flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/12 px-2 py-1 text-[10.5px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white dark:text-emerald-200"
                >
                  <Play className="h-2.5 w-2.5 fill-current" />
                  Test Voice
                </button>
              </div>
              <p className="rounded-xl rounded-tl-sm bg-[var(--surface-elevated)] px-3 py-2 text-xs leading-relaxed text-slate-800 shadow-sm ring-1 ring-[var(--border-hairline)] dark:text-slate-100">
                “{previewCoach.intro}”
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <span className="rounded-md bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                  {previewCoach.styleTag}
                </span>
                {previewCoach.repertoireTags.slice(0, 3).map((op) => (
                  <span
                    key={op}
                    className="rounded-md bg-black/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300"
                  >
                    {op}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 4x2 Legend Coach Grid */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {VYUHA_COACHES.map((coach) => {
              const active = previewId === coach.id;
              return (
                <button
                  key={coach.id}
                  type="button"
                  onClick={() => handlePreviewClick(coach)}
                  className={`btn-tactile flex flex-col items-center gap-1.5 rounded-xl p-2.5 text-center ring-inset transition-colors ${
                    active
                      ? "bg-emerald-500/12 ring-2 ring-emerald-500"
                      : "bg-[var(--surface-subtle)]/50 ring-1 ring-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
                  }`}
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
                  />
                  <div className="w-full">
                    <div
                      className={`truncate text-xs font-bold leading-tight ${
                        active ? "text-emerald-800 dark:text-emerald-300" : ""
                      }`}
                    >
                      {coach.name}
                    </div>
                    <div className="truncate text-[9.5px] font-medium text-slate-500 dark:text-slate-400">
                      {coach.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[9px] text-slate-500 tabular-nums dark:text-slate-400">
                      {coach.botElo} Elo
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Natural Voice Engine Settings */}
          <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/45 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold">
                <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                Voice Engine
              </span>
              <div className="flex rounded-lg bg-[var(--surface-panel)] p-0.5 ring-1 ring-[var(--border-hairline)]">
                {(
                  [
                    { id: "auto", label: "Auto" },
                    { id: "neural", label: "Neural HD" },
                    { id: "system", label: "System" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onVoiceEngine(opt.id);
                      if (opt.id === "neural") coachVoiceEngine.warmupNeural();
                    }}
                    className={`rounded-md px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                      voiceEngine === opt.id
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {voiceEngine === "neural" && (
              <div className="rounded-lg bg-[var(--surface-panel)] px-2.5 py-2 text-[10.5px] ring-1 ring-[var(--border-hairline)]">
                {neuralState.status === "ready" ? (
                  <span className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                    <Cpu className="h-3.5 w-3.5" />
                    Kokoro-82M Neural HD ready ({neuralState.device ?? "wasm"}) — local &amp; cached
                  </span>
                ) : neuralState.status === "loading" ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-medium text-slate-600 dark:text-slate-300">
                      <span className="truncate">{neuralState.detail ?? "Loading model…"}</span>
                      <span className="font-mono tabular-nums">{neuralState.progress}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${neuralState.progress}%` }}
                      />
                    </div>
                  </div>
                ) : neuralState.status === "error" ? (
                  <div className="flex items-center justify-between gap-2 text-amber-700 dark:text-amber-300">
                    <span>Neural model unavailable — using Enhanced System voice.</span>
                    <button
                      type="button"
                      onClick={() => coachVoiceEngine.warmupNeural()}
                      className="shrink-0 font-semibold underline"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                    <span>Free on-device neural voices (~86 MB, cached once in browser).</span>
                    <button
                      type="button"
                      onClick={() => coachVoiceEngine.warmupNeural()}
                      className="shrink-0 rounded-md bg-emerald-600 px-2 py-0.5 font-semibold text-white hover:bg-emerald-500"
                    >
                      Load
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Pace
                </span>
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp.label}
                    type="button"
                    onClick={() => onSpeechRate(sp.value)}
                    className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                      Math.abs(speechRate - sp.value) < 0.02
                        ? "bg-[var(--surface-elevated)] ring-1 ring-inset ring-emerald-500"
                        : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>

              {systemVoices.length > 0 && voiceEngine !== "neural" && (
                <select
                  aria-label="System voice override"
                  value={systemVoiceName ?? ""}
                  onChange={(e) => onSystemVoiceName(e.target.value || null)}
                  className="max-w-[185px] rounded-md border border-[var(--border-hairline)] bg-[var(--surface-panel)] px-2 py-1 text-[10.5px] font-medium"
                >
                  <option value="">Best natural voice (Auto)</option>
                  {systemVoices.map((v, idx) => (
                    <option
                      key={`${v.voiceURI || v.name}-${v.lang}-${idx}`}
                      value={v.name}
                    >
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onSelect(previewCoach);
            onClose();
          }}
          className="btn-tactile mt-4 w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-[0_1px_2px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.18)] hover:bg-emerald-500"
        >
          Choose {previewCoach.name} · {previewCoach.title}
        </button>
      </div>
    </div>
  );
}
