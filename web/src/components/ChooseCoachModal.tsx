"use client";

import React, { useEffect, useState } from "react";
import { Volume2, VolumeX, X } from "lucide-react";
import { CharacterAvatar } from "./CharacterAvatar";
import { CoachProfile, VYUHA_COACHES } from "@/data/coaches";
import { webSpeechProvider } from "@/lib/coachVoice";

interface ChooseCoachModalProps {
  open: boolean;
  selectedId: string;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onSelect: (coach: CoachProfile) => void;
  onClose: () => void;
}

export function ChooseCoachModal({
  open,
  selectedId,
  voiceEnabled,
  onToggleVoice,
  onSelect,
  onClose,
}: ChooseCoachModalProps) {
  const [previewId, setPreviewId] = useState(selectedId);
  const [speaking, setSpeaking] = useState(false);

  const previewCoach = VYUHA_COACHES.find((c) => c.id === previewId) ?? VYUHA_COACHES[0];

  useEffect(() => {
    if (!open) {
      webSpeechProvider.stop();
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      webSpeechProvider.stop();
    };
  }, [open, onClose]);

  if (!open) return null;

  const handlePreviewClick = (coach: CoachProfile) => {
    setPreviewId(coach.id);
    if (voiceEnabled) {
      webSpeechProvider.speak(coach.intro, coach, {
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false),
      });
    }
  };

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Choose your coach"
    >
      <div className="anim-modal-in flex max-h-[88vh] w-full max-w-[460px] flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.72)]">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={voiceEnabled ? "Mute coach voice" : "Enable coach voice"}
            className="btn-tactile rounded-lg p-1.5 text-slate-600 hover:bg-[var(--surface-subtle)] dark:text-slate-300"
          >
            {voiceEnabled ? <Volume2 className="h-4 w-4 text-emerald-500" /> : <VolumeX className="h-4 w-4 opacity-60" />}
          </button>
          <h2 className="text-lg font-bold tracking-[-0.02em]">Choose Your Coach</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="btn-tactile rounded-lg p-1.5 text-slate-500 hover:bg-[var(--surface-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Coach Speech Preview */}
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-[var(--surface-subtle)]/70 p-3">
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
          <div className="min-w-0 flex-1 rounded-xl rounded-bl-sm bg-[var(--surface-elevated)] px-3 py-2 text-xs leading-relaxed shadow-sm ring-1 ring-[var(--border-hairline)]">
            <p className="font-medium text-slate-800 dark:text-slate-100">{previewCoach.intro}</p>
            <p className="mt-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
              {previewCoach.focus}
            </p>
          </div>
        </div>

        {/* 3x2 Coach Grid */}
        <div className="mt-4 grid grid-cols-3 gap-2">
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
                <div>
                  <div className={`text-xs font-bold leading-tight ${active ? "text-emerald-700 dark:text-emerald-300" : ""}`}>
                    {coach.name}
                  </div>
                  <div className="text-[9.5px] text-slate-500 dark:text-slate-400">{coach.title}</div>
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onSelect(previewCoach);
            onClose();
          }}
          className="btn-tactile mt-4 w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-[0_8px_20px_-8px_rgba(16,185,129,0.75)] hover:bg-emerald-500"
        >
          Choose {previewCoach.name}
        </button>
      </div>
    </div>
  );
}
