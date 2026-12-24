// Adaptive Mode controller (EMA of eval swing over the last ~4 moves).
// Smoothly adjusts effective bot Elo by up to ±50 per move within the player's chosen band.

export interface AdaptiveState {
  enabled: boolean;
  baseElo: number;
  currentElo: number;
  minElo: number;
  maxElo: number;
  emaPlayerEdgeCp: number;
  history: number[]; // effective Elo after each bot turn
}

export function createAdaptiveState(enabled: boolean, baseElo: number, band = 300): AdaptiveState {
  return {
    enabled,
    baseElo,
    currentElo: baseElo,
    minElo: Math.max(100, baseElo - band),
    maxElo: Math.min(3000, baseElo + band),
    emaPlayerEdgeCp: 0,
    history: [baseElo],
  };
}

/**
 * Updates effective bot Elo given the latest engine eval from the *player's* perspective (cp).
 */
export function stepAdaptiveElo(state: AdaptiveState, playerEdgeCp: number): AdaptiveState {
  if (!state.enabled) return state;
  const clamped = Math.max(-800, Math.min(800, playerEdgeCp));
  const alpha = 0.4; // ~4-move EMA
  const ema = alpha * clamped + (1 - alpha) * state.emaPlayerEdgeCp;

  // Map EMA advantage smoothly to a bounded ±50 Elo adjustment per turn.
  const rawDelta = Math.round(Math.max(-50, Math.min(50, ema / 6)));
  const nextElo = Math.max(state.minElo, Math.min(state.maxElo, state.currentElo + rawDelta));

  return {
    ...state,
    currentElo: nextElo,
    emaPlayerEdgeCp: ema,
    history: [...state.history, nextElo],
  };
}

/**
 * Mirrors Rust's calibrated `StrengthKnobs::from_elo` curve (100..=3000) for UI think budgets & legacy fallback.
 */
export function knobsForAdaptiveElo(elo: number) {
  const e = Math.max(100, Math.min(3000, Math.round(elo)));
  if (e < 800) return { maxDepth: 1, maxNodes: 0, noiseCp: 0, multipv: 14, tempCp: 115, thinkMs: 260 };
  if (e < 1100) return { maxDepth: 1, maxNodes: 0, noiseCp: 0, multipv: 10, tempCp: 38, thinkMs: 320 };
  if (e < 1600) return { maxDepth: 2, maxNodes: 0, noiseCp: 0, multipv: 8, tempCp: 26, thinkMs: 420 };
  if (e < 1900) return { maxDepth: 3, maxNodes: 0, noiseCp: 0, multipv: 4, tempCp: 10, thinkMs: 560 };
  if (e < 2200) return { maxDepth: 4, maxNodes: 7500, noiseCp: 0, multipv: 1, tempCp: 0, thinkMs: 700 };
  if (e < 2550) return { maxDepth: 7, maxNodes: 75000, noiseCp: 0, multipv: 1, tempCp: 0, thinkMs: 920 };
  if (e < 2950) return { maxDepth: 9, maxNodes: 300000, noiseCp: 0, multipv: 1, tempCp: 0, thinkMs: 1250 };
  return { maxDepth: 0, maxNodes: 0, noiseCp: 0, multipv: 1, tempCp: 0, thinkMs: 1500 };
}
