// Pluggable Coach Voiceover Engine (default: zero-cost offline Web Speech API).
// Designed so a neural TTS / cached MP3 provider can swap in later without touching UI code.

import type { CoachProfile } from "@/data/coaches";

export interface CoachVoiceProvider {
  isSupported: () => boolean;
  speak: (
    text: string,
    coach: CoachProfile,
    opts?: { rateMultiplier?: number; onStart?: () => void; onEnd?: () => void }
  ) => void;
  stop: () => void;
}

function pickVoice(langPref: string): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((v) => v.lang.toLowerCase() === langPref.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(langPref.slice(0, 2).toLowerCase())) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("en")) ??
    voices[0]
  );
}

/** Strips chess markup symbols so spoken sentences sound natural. */
function cleanForSpeech(raw: string): string {
  return raw
    .replaceAll("→", " to ")
    .replaceAll("½-½", "a draw")
    .replaceAll("×", " takes ")
    .replaceAll("+", " check")
    .replaceAll("#", " checkmate")
    .replaceAll("O-O-O", "castles queenside")
    .replaceAll("O-O", "castles kingside")
    .replaceAll("·", ", ")
    .replace(/\s+/g, " ")
    .trim();
}

export const webSpeechProvider: CoachVoiceProvider = {
  isSupported: () => typeof window !== "undefined" && "speechSynthesis" in window,

  speak: (text, coach, opts) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      opts?.onEnd?.();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const spoken = cleanForSpeech(text);
      if (!spoken) {
        opts?.onEnd?.();
        return;
      }
      const utter = new SpeechSynthesisUtterance(spoken);
      const voice = pickVoice(coach.voiceLang);
      if (voice) utter.voice = voice;
      utter.lang = coach.voiceLang;
      utter.pitch = coach.voicePitch;
      const mult = opts?.rateMultiplier ?? 1;
      utter.rate = Math.max(0.7, Math.min(1.45, coach.voiceRate * mult));
      utter.onstart = () => opts?.onStart?.();
      utter.onend = () => opts?.onEnd?.();
      utter.onerror = () => opts?.onEnd?.();
      window.speechSynthesis.speak(utter);
    } catch {
      opts?.onEnd?.();
    }
  },

  stop: () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech errors.
      }
    }
  },
};
