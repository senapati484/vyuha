// Original Web Audio API synthesized acoustic chess SFX (filtered wood knock + body).
// Zero external audio files, GPL-3.0-or-later.

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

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

function getNoiseBuffer(c: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;
  const len = Math.floor(c.sampleRate * 0.08);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.012));
  }
  noiseBuffer = buf;
  return buf;
}

function playWoodKnock(freq: number, gainPeak: number, delay = 0) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;

  // Filtered noise transient simulating wooden piece hitting board
  const src = c.createBufferSource();
  src.buffer = getNoiseBuffer(c);
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(freq * 4.2, now);
  bp.Q.setValueAtTime(2.4, now);
  const nGain = c.createGain();
  nGain.gain.setValueAtTime(gainPeak * 0.85, now);
  nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
  src.connect(bp);
  bp.connect(nGain);
  nGain.connect(c.destination);
  src.start(now);

  // Warm woody body resonance
  const osc = c.createOscillator();
  const oGain = c.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(45, freq * 0.42), now + 0.055);
  oGain.gain.setValueAtTime(0.0001, now);
  oGain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.004);
  oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);
  osc.connect(oGain);
  oGain.connect(c.destination);
  osc.start(now);
  osc.stop(now + 0.08);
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
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export type SoundKind = "move" | "capture" | "castle" | "check" | "promote" | "gameover" | "premove";

export function playSound(kind: SoundKind, enabled: boolean) {
  if (!enabled) return;
  switch (kind) {
    case "move":
      playWoodKnock(220, 0.24);
      break;
    case "capture":
      playWoodKnock(165, 0.34);
      playWoodKnock(390, 0.14, 0.014);
      break;
    case "castle":
      playWoodKnock(210, 0.22);
      playWoodKnock(260, 0.24, 0.095);
      break;
    case "check":
      playWoodKnock(240, 0.22);
      playTone(620, 560, 0.13, "sine", 0.085, 0.02);
      playTone(930, 840, 0.11, "sine", 0.045, 0.035);
      break;
    case "promote":
      playWoodKnock(240, 0.2);
      playTone(440, 554.37, 0.09, "triangle", 0.09, 0.02);
      playTone(554.37, 659.25, 0.14, "triangle", 0.095, 0.085);
      break;
    case "premove":
      playTone(320, 260, 0.04, "sine", 0.055);
      break;
    case "gameover":
      playTone(330, 330, 0.19, "sine", 0.085);
      playTone(261.6, 261.6, 0.32, "sine", 0.09, 0.14);
      break;
  }
}
