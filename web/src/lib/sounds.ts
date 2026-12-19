// Original Web Audio API synthesized sound effects — zero external audio files, CC0/MIT clean.

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AudioCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    ctx = new AudioCtor();
  }
  if (ctx.state === "suspended") {
    void ctx.resume();
  }
  return ctx;
}

function playTone(freq: number, endFreq: number, duration: number, type: OscillatorType, gainPeak: number, delay = 0) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export type SoundKind = "move" | "capture" | "castle" | "check" | "promote" | "gameover";

export function playSound(kind: SoundKind, enabled: boolean) {
  if (!enabled) return;
  switch (kind) {
    case "move":
      playTone(210, 95, 0.065, "triangle", 0.16);
      break;
    case "capture":
      playTone(170, 58, 0.095, "sawtooth", 0.11);
      playTone(340, 140, 0.05, "triangle", 0.09);
      break;
    case "castle":
      playTone(200, 95, 0.06, "triangle", 0.14);
      playTone(240, 110, 0.065, "triangle", 0.14, 0.08);
      break;
    case "check":
      playTone(580, 520, 0.14, "sine", 0.11);
      playTone(870, 780, 0.12, "sine", 0.06, 0.02);
      break;
    case "promote":
      playTone(392, 523, 0.09, "triangle", 0.11);
      playTone(523, 659, 0.13, "triangle", 0.11, 0.07);
      break;
    case "gameover":
      playTone(330, 330, 0.18, "sine", 0.09);
      playTone(261.6, 261.6, 0.28, "sine", 0.09, 0.14);
      break;
  }
}
