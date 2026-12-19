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
    minElo: Math.max(250, baseElo - band),
    maxElo: Math.min(2800, baseElo + band),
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
 * Synthesizes human-scaled search knobs for any effective Elo (used by Adaptive Mode).
 */
export function knobsForAdaptiveElo(elo: number) {
  if (elo < 600) return { maxDepth: 1, maxNodes: 0, noiseCp: 240, multipv: 9, tempCp: 210, thinkMs: 250 };
  if (elo < 950) return { maxDepth: 2, maxNodes: 0, noiseCp: 130, multipv: 6, tempCp: 110, thinkMs: 300 };
  if (elo < 1300) return { maxDepth: 2, maxNodes: 0, noiseCp: 55, multipv: 4, tempCp: 50, thinkMs: 400 };
  if (elo < 1550) return { maxDepth: 3, maxNodes: 0, noiseCp: 85, multipv: 4, tempCp: 70, thinkMs: 500 };
  if (elo < 1750) return { maxDepth: 3, maxNodes: 0, noiseCp: 45, multipv: 3, tempCp: 38, thinkMs: 550 };
  if (elo < 1950) return { maxDepth: 5, maxNodes: 14000, noiseCp: 0, multipv: 1, tempCp: 0, thinkMs: 650 };
  if (elo < 2250) return { maxDepth: 7, maxNodes: 60000, noiseCp: 0, multipv: 1, tempCp: 0, thinkMs: 800 };
  return { maxDepth: 9, maxNodes: 220000, noiseCp: 0, multipv: 1, tempCp: 0, thinkMs: 1000 };
}
