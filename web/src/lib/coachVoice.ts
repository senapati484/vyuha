// Upgraded Vyuha Coach Voiceover Engine.
// Two-tier architecture:
//   1. Enhanced Web Speech API (instant, zero download) — ranks Apple Siri / Premium /
//      Enhanced and Google/Microsoft Neural voices above legacy robotic system voices.
//   2. Optional on-device Kokoro-82M Neural HD (Apache 2.0, runs in isolated Web Worker
//      with WebGPU/WASM + in-memory WAV cache for instant Replay).
// Plus a full Chess English normalizer so SAN/UCI notation is spoken naturally.

import type { CoachProfile, VoiceEngineMode } from "@/data/coaches";

export type NeuralStatus = "idle" | "loading" | "ready" | "error";

export interface NeuralState {
  status: NeuralStatus;
  progress: number;
  detail?: string;
  device?: string;
  error?: string;
}

const NOVELTY_BLOCKLIST = [
  "fred",
  "albert",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "deranged",
  "good news",
  "hysterical",
  "jester",
  "junior",
  "kathy",
  "organ",
  "princess",
  "ralph",
  "superstar",
  "trinoids",
  "whisper",
  "wobble",
  "zarvox",
  "eloquence",
  "espeak",
];

const PIECE_SPEECH: Record<string, string> = {
  K: "king",
  Q: "queen",
  R: "rook",
  B: "bishop",
  N: "knight",
};

/** Converts SAN, UCI, and chess punctuation into crisp spoken English. */
export function cleanForSpeech(raw: string): string {
  let text = raw
    .replaceAll("O-O-O", "castles queenside")
    .replaceAll("O-O", "castles kingside")
    .replaceAll("0-0-0", "castles queenside")
    .replaceAll("0-0", "castles kingside")
    .replaceAll("→", " to ")
    .replaceAll("½-½", "a draw")
    .replaceAll("·", ", ")
    .replaceAll("—", ", ")
    .replace(/\(cp\)[:\s]*/gi, "")
    .replace(/\bcp\b/gi, "points")
    .replace(/\b([a-h][1-8])([a-h][1-8])([qrbn])?\b/gi, (_m, _from, to, promo) => {
      const p = promo ? ` promotes to ${PIECE_SPEECH[promo.toUpperCase()] ?? "queen"}` : "";
      return `${to}${p}`;
    });

  // Expand SAN piece moves like Nf3, Bxe6+, Qxd4#, Rad1, e8=Q+
  text = text.replace(
    /\b([KQRBN])([a-h]?[1-8]?)(x?)([a-h][1-8])(?:=([QRBN]))?([+#])?/g,
    (_m, piece, disamb, cap, dest, promo, check) => {
      const pWord = PIECE_SPEECH[piece] ?? piece;
      const d = disamb ? ` ${disamb}` : "";
      const take = cap ? " takes" : "";
      const pr = promo ? ` promotes to ${PIECE_SPEECH[promo] ?? "queen"}` : "";
      const chk = check === "#" ? ", checkmate" : check === "+" ? ", check" : "";
      return `${pWord}${d}${take} ${dest}${pr}${chk}`;
    }
  );

  // Pawn captures/promotions like exd5, e8=Q+
  text = text.replace(
    /\b([a-h])x([a-h][1-8])(?:=([QRBN]))?([+#])?/g,
    (_m, file, dest, promo, check) => {
      const pr = promo ? ` promotes to ${PIECE_SPEECH[promo] ?? "queen"}` : "";
      const chk = check === "#" ? ", checkmate" : check === "+" ? ", check" : "";
      return `${file} takes ${dest}${pr}${chk}`;
    }
  );

  text = text
    .replace(/\b([a-h][1-8])=([QRBN])([+#])?/g, (_m, dest, promo, check) => {
      const chk = check === "#" ? ", checkmate" : check === "+" ? ", check" : "";
      return `${dest} promotes to ${PIECE_SPEECH[promo] ?? "queen"}${chk}`;
    })
    .replaceAll("×", " takes ")
    .replace(/\+/g, ", check")
    .replace(/#/g, ", checkmate")
    .replace(/,\s*,/g, ",")
    .replace(/\s+/g, " ")
    .trim();

  return text;
}

function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return window.speechSynthesis.getVoices();
}

function scoreSystemVoice(voice: SpeechSynthesisVoice, coach: CoachProfile): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  const targetLang = coach.voiceLang.toLowerCase();

  if (!lang.startsWith("en")) return -100;
  if (NOVELTY_BLOCKLIST.some((bad) => name.includes(bad))) return -200;

  let score = 0;

  // Quality tier
  if (name.includes("siri")) score += 120;
  else if (name.includes("neural") || name.includes("natural")) score += 110;
  else if (name.includes("premium")) score += 100;
  else if (name.includes("enhanced")) score += 90;
  else if (name.includes("google uk english") || name.includes("google us english")) score += 78;
  else if (
    ["daniel", "rishi", "samantha", "ava", "zoe", "karen", "moira", "serena", "oliver", "tessa", "nathan", "aaron", "evan", "tom", "arthur", "allison", "kate", "martha", "veena"].some(
      (n) => name.includes(n)
    )
  ) {
    score += 55;
  } else if (voice.default) {
    score += 20;
  }

  // Coach preference match
  const prefIdx = coach.preferredSystemVoices.findIndex((p) =>
    name.includes(p.toLowerCase())
  );
  if (prefIdx !== -1) score += 35 - prefIdx * 5;

  // Accent match
  if (lang === targetLang) score += 28;
  else if (lang.startsWith("en-")) score += 8;

  // Prefer crisp local neural voices when available
  if (voice.localService && (name.includes("premium") || name.includes("enhanced") || name.includes("siri"))) {
    score += 10;
  }

  return score;
}

export function listBestEnglishVoices(): SpeechSynthesisVoice[] {
  const bestByName = new Map<string, SpeechSynthesisVoice>();
  const rank = (v: SpeechSynthesisVoice) => {
    const n = v.name.toLowerCase();
    const u = (v.voiceURI ?? "").toLowerCase();
    let s = 0;
    if (n.includes("siri") || u.includes("siri")) s += 40;
    if (n.includes("neural") || n.includes("natural")) s += 30;
    if (n.includes("premium") || u.includes("premium")) s += 20;
    if (n.includes("enhanced") || u.includes("enhanced")) s += 15;
    if (v.localService) s += 5;
    if (v.default) s += 2;
    return s;
  };
  for (const v of getAvailableVoices()) {
    if (!v.lang.toLowerCase().startsWith("en")) continue;
    if (NOVELTY_BLOCKLIST.some((bad) => v.name.toLowerCase().includes(bad))) continue;
    const key = v.name.trim().toLowerCase();
    const prev = bestByName.get(key);
    if (!prev || rank(v) > rank(prev)) {
      bestByName.set(key, v);
    }
  }
  return Array.from(bestByName.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function pickBestSystemVoice(
  coach: CoachProfile,
  overrideName?: string | null
): SpeechSynthesisVoice | null {
  const voices = getAvailableVoices();
  if (!voices.length) return null;
  if (overrideName) {
    const manual = voices.find((v) => v.name === overrideName);
    if (manual) return manual;
  }
  const ranked = [...voices].sort(
    (a, b) => scoreSystemVoice(b, coach) - scoreSystemVoice(a, coach)
  );
  return ranked[0] ?? null;
}

class CoachVoiceManager {
  private worker: Worker | null = null;
  private neuralState: NeuralState = { status: "idle", progress: 0 };
  private statusListeners = new Set<(s: NeuralState) => void>();
  private cache = new Map<string, string>(); // cacheKey -> objectURL
  private activeAudio: HTMLAudioElement | null = null;
  private activeOnEnd: (() => void) | null = null;
  private activeReqId = 0;
  private pendingCallbacks = new Map<
    number,
    {
      onStart?: () => void;
      onEnd?: () => void;
      text: string;
      coach: CoachProfile;
      rateMultiplier: number;
      overrideVoiceName?: string | null;
    }
  >();

  isSupported() {
    return typeof window !== "undefined" && ("speechSynthesis" in window || typeof Worker !== "undefined");
  }

  getNeuralState(): NeuralState {
    return this.neuralState;
  }

  subscribeNeuralState(fn: (s: NeuralState) => void): () => void {
    this.statusListeners.add(fn);
    fn(this.neuralState);
    return () => {
      this.statusListeners.delete(fn);
    };
  }

  private emitStatus(next: NeuralState) {
    this.neuralState = next;
    for (const fn of this.statusListeners) fn(next);
  }

  private ensureWorker(): Worker | null {
    if (typeof window === "undefined" || typeof Worker === "undefined") return null;
    if (this.worker) return this.worker;

    const w = new Worker("/workers/tts-worker.js", { type: "module" });
    w.onmessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || typeof msg.type !== "string") return;

      if (msg.type === "status") {
        this.emitStatus({
          status: msg.status,
          progress: msg.progress ?? 0,
          detail: msg.detail,
          device: msg.device,
          error: msg.error,
        });
      } else if (msg.type === "audio") {
        const blob = new Blob([msg.buffer], { type: msg.mimeType || "audio/wav" });
        const url = URL.createObjectURL(blob);
        const existingUrl = this.cache.get(msg.cacheKey);
        if (existingUrl) {
          URL.revokeObjectURL(existingUrl);
          this.cache.delete(msg.cacheKey);
        } else if (this.cache.size >= 48) {
          const firstKey = this.cache.keys().next().value;
          if (firstKey) {
            URL.revokeObjectURL(this.cache.get(firstKey)!);
            this.cache.delete(firstKey);
          }
        }
        this.cache.set(msg.cacheKey, url);
        const cb = this.pendingCallbacks.get(msg.reqId);
        this.pendingCallbacks.delete(msg.reqId);
        if (cb && msg.reqId === this.activeReqId) {
          this.playBlobUrl(url, cb.onStart, cb.onEnd);
        }
      } else if (msg.type === "error") {
        const cb = this.pendingCallbacks.get(msg.reqId);
        this.pendingCallbacks.delete(msg.reqId);
        if (cb && msg.reqId === this.activeReqId) {
          this.speakSystem(cb.text, cb.coach, {
            rateMultiplier: cb.rateMultiplier,
            overrideVoiceName: cb.overrideVoiceName,
            onStart: cb.onStart,
            onEnd: cb.onEnd,
          });
        }
      }
    };
    w.onerror = () => {
      const pending = Array.from(this.pendingCallbacks.values());
      this.pendingCallbacks.clear();
      for (const cb of pending) cb.onEnd?.();
      this.emitStatus({ status: "error", progress: 0, error: "Neural voice worker failed to load." });
    };
    this.worker = w;
    return w;
  }

  warmupNeural() {
    const w = this.ensureWorker();
    if (!w || this.neuralState.status === "ready" || this.neuralState.status === "loading") return;
    this.emitStatus({ status: "loading", progress: 2, detail: "Starting neural voice engine…" });
    w.postMessage({ type: "warmup", device: "auto" });
  }

  private playBlobUrl(url: string, onStart?: () => void, onEnd?: () => void) {
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio = null;
    }
    const audio = new Audio(url);
    this.activeAudio = audio;
    this.activeOnEnd = onEnd ?? null;
    audio.onplay = () => onStart?.();
    audio.onended = () => {
      if (this.activeAudio === audio) {
        this.activeAudio = null;
        this.activeOnEnd = null;
      }
      onEnd?.();
    };
    audio.onerror = () => {
      if (this.activeAudio === audio) {
        this.activeAudio = null;
        this.activeOnEnd = null;
      }
      onEnd?.();
    };
    void audio.play().catch(() => {
      onEnd?.();
    });
  }

  private speakSystem(
    text: string,
    coach: CoachProfile,
    opts?: {
      rateMultiplier?: number;
      overrideVoiceName?: string | null;
      onStart?: () => void;
      onEnd?: () => void;
    }
  ) {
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
      const voice = pickBestSystemVoice(coach, opts?.overrideVoiceName);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = coach.voiceLang;
      }
      // Subtle pitch variation keeps voices natural rather than robotic.
      utter.pitch = Math.max(0.9, Math.min(1.12, coach.voicePitch));
      const mult = opts?.rateMultiplier ?? 1;
      utter.rate = Math.max(0.78, Math.min(1.32, coach.voiceRate * mult));
      utter.onstart = () => {
        this.activeOnEnd = opts?.onEnd ?? null;
        opts?.onStart?.();
      };
      utter.onend = () => {
        if (this.activeOnEnd === opts?.onEnd) this.activeOnEnd = null;
        opts?.onEnd?.();
      };
      utter.onerror = () => {
        if (this.activeOnEnd === opts?.onEnd) this.activeOnEnd = null;
        opts?.onEnd?.();
      };
      window.speechSynthesis.speak(utter);
    } catch {
      opts?.onEnd?.();
    }
  }

  speak(
    text: string,
    coach: CoachProfile,
    opts?: {
      engine?: VoiceEngineMode;
      rateMultiplier?: number;
      overrideVoiceName?: string | null;
      onStart?: () => void;
      onEnd?: () => void;
    }
  ) {
    this.stop();
    const spoken = cleanForSpeech(text);
    if (!spoken) {
      opts?.onEnd?.();
      return;
    }

    const mode: VoiceEngineMode = opts?.engine ?? "auto";
    const rateMultiplier = opts?.rateMultiplier ?? 1;
    const useNeural =
      mode === "neural" || (mode === "auto" && this.neuralState.status === "ready");

    if (useNeural) {
      const speed = Math.max(0.78, Math.min(1.35, coach.voiceRate * rateMultiplier));
      const cacheKey = `${coach.kokoroVoice}|${speed.toFixed(2)}|${spoken}`;
      const cachedUrl = this.cache.get(cacheKey);
      if (cachedUrl) {
        this.playBlobUrl(cachedUrl, opts?.onStart, opts?.onEnd);
        return;
      }
      const w = this.ensureWorker();
      if (w) {
        const reqId = ++this.activeReqId;
        this.pendingCallbacks.set(reqId, {
          onStart: opts?.onStart,
          onEnd: opts?.onEnd,
          text,
          coach,
          rateMultiplier,
          overrideVoiceName: opts?.overrideVoiceName,
        });
        if (this.neuralState.status === "idle") {
          // Speak immediately with system voice while model warms up in background for next move!
          this.warmupNeural();
          this.speakSystem(text, coach, opts);
          this.pendingCallbacks.delete(reqId);
          return;
        }
        if (this.neuralState.status === "loading") {
          this.speakSystem(text, coach, opts);
          this.pendingCallbacks.delete(reqId);
          return;
        }
        w.postMessage({
          type: "speak",
          reqId,
          cacheKey,
          text: spoken,
          voice: coach.kokoroVoice,
          speed,
          device: "auto",
        });
        return;
      }
    }

    this.speakSystem(text, coach, opts);
  }

  stop() {
    const prevReq = this.activeReqId;
    this.activeReqId += 1;
    this.worker?.postMessage({ type: "cancel", reqId: prevReq });
    const pending = Array.from(this.pendingCallbacks.values());
    this.pendingCallbacks.clear();
    const endCb = this.activeOnEnd;
    this.activeOnEnd = null;
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech errors.
      }
    }
    endCb?.();
    for (const cb of pending) cb.onEnd?.();
  }
}

export const coachVoiceEngine = new CoachVoiceManager();

/** Backwards-compatible wrapper used by existing callers. */
export const webSpeechProvider = {
  isSupported: () => coachVoiceEngine.isSupported(),
  speak: (
    text: string,
    coach: CoachProfile,
    opts?: {
      engine?: VoiceEngineMode;
      rateMultiplier?: number;
      overrideVoiceName?: string | null;
      onStart?: () => void;
      onEnd?: () => void;
    }
  ) => coachVoiceEngine.speak(text, coach, opts),
  stop: () => coachVoiceEngine.stop(),
};
