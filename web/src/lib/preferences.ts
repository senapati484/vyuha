// Board themes, piece sets, animation speed, and UI preferences persisted in localStorage.

export type BoardThemeId = "jade" | "walnut" | "slate" | "sandstone" | "dusk" | "espresso";
export type PieceSetId = "chaturanga" | "ivory" | "gilded";
export type CoordMode = "inside" | "outside" | "off";
export type AnimMode = "normal" | "snappy" | "off";

export interface BoardTheme {
  id: BoardThemeId;
  label: string;
  light: string;
  dark: string;
  lastLight: string;
  lastDark: string;
  select: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  jade: {
    id: "jade",
    label: "Jade",
    light: "#efe8d8",
    dark: "#4a7363",
    lastLight: "#e7cf78",
    lastDark: "#9ba351",
    select: "rgba(16, 185, 129, 0.42)",
  },
  walnut: {
    id: "walnut",
    label: "Walnut",
    light: "#efe0c6",
    dark: "#946545",
    lastLight: "#ebd27f",
    lastDark: "#b5964f",
    select: "rgba(217, 119, 6, 0.38)",
  },
  slate: {
    id: "slate",
    label: "Slate",
    light: "#e4e9f0",
    dark: "#566b80",
    lastLight: "#c8d98b",
    lastDark: "#6a916f",
    select: "rgba(56, 189, 248, 0.38)",
  },
  sandstone: {
    id: "sandstone",
    label: "Sandstone",
    light: "#f4ead5",
    dark: "#b88a5d",
    lastLight: "#f0d27a",
    lastDark: "#c9a44b",
    select: "rgba(245, 158, 11, 0.38)",
  },
  dusk: {
    id: "dusk",
    label: "Dusk",
    light: "#e6e3f0",
    dark: "#5f5b82",
    lastLight: "#d8cb8a",
    lastDark: "#8c876f",
    select: "rgba(139, 92, 246, 0.36)",
  },
  espresso: {
    id: "espresso",
    label: "Espresso",
    light: "#e5d5bf",
    dark: "#634636",
    lastLight: "#dfc26e",
    lastDark: "#998042",
    select: "rgba(16, 185, 129, 0.38)",
  },
};

export interface PieceSetMeta {
  id: PieceSetId;
  label: string;
  tagline: string;
}

export const PIECE_SETS: PieceSetMeta[] = [
  { id: "chaturanga", label: "Vyuha", tagline: "Sculpted & shaded" },
  { id: "ivory", label: "Studio", tagline: "Crisp flat vector" },
  { id: "gilded", label: "Bronze", tagline: "Warm metallic sheen" },
];

export const ANIM_DURATION_MS: Record<AnimMode, number> = {
  normal: 260,
  snappy: 130,
  off: 0,
};

export interface UiPreferences {
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  coordMode: CoordMode;
  highlightLastMove: boolean;
  animMode: AnimMode;
  showCoords: boolean; // kept synced with coordMode !== "off" for backwards compat
  soundOn: boolean;
  botBanter: boolean;
  premoves: boolean;
  dark: boolean;
}

export const DEFAULT_PREFS: UiPreferences = {
  boardTheme: "jade",
  pieceSet: "chaturanga",
  coordMode: "inside",
  highlightLastMove: true,
  animMode: "normal",
  showCoords: true,
  soundOn: true,
  botBanter: true,
  premoves: true,
  dark: true,
};

const STORAGE_KEY = "vyuha_ui_prefs_v1";

export function loadPreferences(): UiPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    const legacyShow = typeof parsed.showCoords === "boolean" ? parsed.showCoords : true;
    const coordMode: CoordMode =
      parsed.coordMode === "inside" || parsed.coordMode === "outside" || parsed.coordMode === "off"
        ? parsed.coordMode
        : legacyShow
        ? "inside"
        : "off";
    const pieceSet: PieceSetId =
      parsed.pieceSet === "chaturanga" || parsed.pieceSet === "ivory" || parsed.pieceSet === "gilded"
        ? parsed.pieceSet
        : DEFAULT_PREFS.pieceSet;
    return {
      boardTheme: parsed.boardTheme && parsed.boardTheme in BOARD_THEMES ? parsed.boardTheme : DEFAULT_PREFS.boardTheme,
      pieceSet,
      coordMode,
      highlightLastMove:
        typeof parsed.highlightLastMove === "boolean" ? parsed.highlightLastMove : DEFAULT_PREFS.highlightLastMove,
      animMode:
        parsed.animMode === "snappy" || parsed.animMode === "off" || parsed.animMode === "normal"
          ? parsed.animMode
          : DEFAULT_PREFS.animMode,
      showCoords: coordMode !== "off",
      soundOn: typeof parsed.soundOn === "boolean" ? parsed.soundOn : DEFAULT_PREFS.soundOn,
      botBanter: typeof parsed.botBanter === "boolean" ? parsed.botBanter : DEFAULT_PREFS.botBanter,
      premoves: typeof parsed.premoves === "boolean" ? parsed.premoves : DEFAULT_PREFS.premoves,
      dark: typeof parsed.dark === "boolean" ? parsed.dark : DEFAULT_PREFS.dark,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: UiPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private-browsing errors.
  }
}

let cachedRaw: string | null = null;
let cachedSnapshot: UiPreferences = DEFAULT_PREFS;
const prefListeners = new Set<() => void>();

export function getPreferencesSnapshot(): UiPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    cachedSnapshot = loadPreferences();
    return cachedSnapshot;
  } catch {
    return cachedSnapshot;
  }
}

export function getServerPreferencesSnapshot(): UiPreferences {
  return DEFAULT_PREFS;
}

export function subscribePreferences(cb: () => void): () => void {
  prefListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      cachedRaw = null;
      cb();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    prefListeners.delete(cb);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function patchPreferences(patch: Partial<UiPreferences>): void {
  const merged = { ...getPreferencesSnapshot(), ...patch };
  if (patch.coordMode !== undefined) {
    merged.showCoords = patch.coordMode !== "off";
  } else if (patch.showCoords !== undefined) {
    merged.coordMode = patch.showCoords ? "inside" : "off";
  }
  cachedRaw = JSON.stringify(merged);
  cachedSnapshot = merged;
  savePreferences(merged);
  for (const listener of prefListeners) listener();
}
