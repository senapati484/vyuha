// Board themes, material finishes, piece sets, animation speed, overlays, and UI preferences.

export type BoardThemeId =
  | "jade"
  | "walnut"
  | "slate"
  | "sandstone"
  | "dusk"
  | "espresso"
  | "manuscript"
  | "obsidian"
  | "tournament"
  | "ocean"
  | "coral"
  | "birch"
  | "emerald"
  | "mahogany"
  | "indigo"
  | "charcoal";

export type BoardFinish =
  | "clean"
  | "wood"
  | "marble"
  | "glass"
  | "linen"
  | "carbon"
  | "stone"
  | "parchment";

export type PieceSetId =
  | "chaturanga"
  | "ivory"
  | "gilded"
  | "chessnut"
  | "meridian"
  | "fantasy"
  | "spatial"
  | "celtic"
  | "livius"
  | "rhosgfx";

export type CoordMode = "inside" | "outside" | "off";
export type AnimMode = "normal" | "snappy" | "off";
export type BlindfoldMode = "off" | "discs" | "full";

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
  manuscript: {
    id: "manuscript",
    label: "Manuscript",
    light: "#f2e6cf",
    dark: "#a45a46",
    lastLight: "#efd27a",
    lastDark: "#c58f48",
    select: "rgba(234, 88, 12, 0.36)",
  },
  obsidian: {
    id: "obsidian",
    label: "Obsidian",
    light: "#c7d2df",
    dark: "#2d3b4d",
    lastLight: "#b4cd89",
    lastDark: "#4e7a6d",
    select: "rgba(16, 185, 129, 0.42)",
  },
  tournament: {
    id: "tournament",
    label: "Club",
    light: "#f0f0e4",
    dark: "#4e7c44",
    lastLight: "#f4ec84",
    lastDark: "#a8be4c",
    select: "rgba(250, 204, 21, 0.42)",
  },
  ocean: {
    id: "ocean",
    label: "Ocean",
    light: "#e1eef2",
    dark: "#3c6e84",
    lastLight: "#bfe3d6",
    lastDark: "#539a93",
    select: "rgba(14, 165, 233, 0.38)",
  },
  coral: {
    id: "coral",
    label: "Coral",
    light: "#f7e8e3",
    dark: "#b6645e",
    lastLight: "#f2d68a",
    lastDark: "#c99b56",
    select: "rgba(244, 63, 94, 0.36)",
  },
  birch: {
    id: "birch",
    label: "Birch",
    light: "#f3ebdc",
    dark: "#9c8469",
    lastLight: "#ead388",
    lastDark: "#b59d58",
    select: "rgba(217, 119, 6, 0.34)",
  },
  emerald: {
    id: "emerald",
    label: "Emerald",
    light: "#e8f1eb",
    dark: "#286452",
    lastLight: "#d8df7e",
    lastDark: "#6a9e52",
    select: "rgba(16, 185, 129, 0.44)",
  },
  mahogany: {
    id: "mahogany",
    label: "Mahogany",
    light: "#efd8be",
    dark: "#722f2c",
    lastLight: "#eccb7a",
    lastDark: "#a86b38",
    select: "rgba(234, 88, 12, 0.38)",
  },
  indigo: {
    id: "indigo",
    label: "Indigo",
    light: "#e2e7f4",
    dark: "#3e4b7a",
    lastLight: "#c8d78e",
    lastDark: "#657da0",
    select: "rgba(99, 102, 241, 0.42)",
  },
  charcoal: {
    id: "charcoal",
    label: "Graphite",
    light: "#dcdad5",
    dark: "#4a4e54",
    lastLight: "#d8d182",
    lastDark: "#7b8058",
    select: "rgba(16, 185, 129, 0.4)",
  },
};

export interface BoardFinishMeta {
  id: BoardFinish;
  label: string;
  tagline: string;
}

export const BOARD_FINISHES: BoardFinishMeta[] = [
  { id: "clean", label: "Clean", tagline: "Matte flat" },
  { id: "wood", label: "Wood", tagline: "Walnut grain" },
  { id: "marble", label: "Marble", tagline: "Veined stone" },
  { id: "glass", label: "Glass", tagline: "Frosted tiles" },
  { id: "linen", label: "Linen", tagline: "Woven cloth" },
  { id: "carbon", label: "Carbon", tagline: "Twill weave" },
  { id: "stone", label: "Granite", tagline: "Speckled rock" },
  { id: "parchment", label: "Parchment", tagline: "Inked paper" },
];

export interface PieceSetMeta {
  id: PieceSetId;
  label: string;
  tagline: string;
  license: string;
}

export const PIECE_SETS: PieceSetMeta[] = [
  { id: "chaturanga", label: "Vyuha", tagline: "Sculpted & shaded original", license: "MIT" },
  { id: "ivory", label: "Studio", tagline: "Crisp flat vector original", license: "MIT" },
  { id: "gilded", label: "Bronze", tagline: "Warm metallic sheen original", license: "MIT" },
  { id: "chessnut", label: "Chessnut", tagline: "Balanced tournament classic", license: "Apache 2.0" },
  { id: "meridian", label: "Meridian 1952", tagline: "Shaded vintage print style", license: "CC0" },
  { id: "fantasy", label: "Fantasy", tagline: "Expressive sculpted vector", license: "MIT" },
  { id: "spatial", label: "Spatial", tagline: "Bold 3D-shaded modern", license: "MIT" },
  { id: "celtic", label: "Celtic", tagline: "Ornate heirloom silhouette", license: "MIT" },
  { id: "livius", label: "Livius", tagline: "Clean minimalist sculpted", license: "CC0" },
  { id: "rhosgfx", label: "Rhos", tagline: "Crisp outlined graphic vector", license: "CC0" },
];

export const ANIM_DURATION_MS: Record<AnimMode, number> = {
  normal: 340,
  snappy: 165,
  off: 0,
};

export interface UiPreferences {
  boardTheme: BoardThemeId;
  boardFinish: BoardFinish;
  pieceSet: PieceSetId;
  coordMode: CoordMode;
  highlightLastMove: boolean;
  animMode: AnimMode;
  blindfoldMode: BlindfoldMode;
  showHeatmap: boolean;
  showHoverThreats: boolean;
  showCoords: boolean; // kept synced with coordMode !== "off" for backwards compat
  soundOn: boolean;
  botBanter: boolean;
  premoves: boolean;
  dark: boolean;
}

export const DEFAULT_PREFS: UiPreferences = {
  boardTheme: "jade",
  boardFinish: "clean",
  pieceSet: "chaturanga",
  coordMode: "inside",
  highlightLastMove: true,
  animMode: "normal",
  blindfoldMode: "off",
  showHeatmap: false,
  showHoverThreats: false,
  showCoords: true,
  soundOn: true,
  botBanter: true,
  premoves: true,
  dark: true,
};

const STORAGE_KEY = "vyuha_ui_prefs_v1";

const VALID_PIECE_SETS = new Set<PieceSetId>([
  "chaturanga",
  "ivory",
  "gilded",
  "chessnut",
  "meridian",
  "fantasy",
  "spatial",
  "celtic",
  "livius",
  "rhosgfx",
]);

const VALID_FINISHES = new Set<BoardFinish>([
  "clean",
  "wood",
  "marble",
  "glass",
  "linen",
  "carbon",
  "stone",
  "parchment",
]);
const VALID_BLINDFOLD = new Set<BlindfoldMode>(["off", "discs", "full"]);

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
      parsed.pieceSet && VALID_PIECE_SETS.has(parsed.pieceSet)
        ? parsed.pieceSet
        : DEFAULT_PREFS.pieceSet;
    const boardFinish: BoardFinish =
      parsed.boardFinish && VALID_FINISHES.has(parsed.boardFinish)
        ? parsed.boardFinish
        : DEFAULT_PREFS.boardFinish;
    const blindfoldMode: BlindfoldMode =
      parsed.blindfoldMode && VALID_BLINDFOLD.has(parsed.blindfoldMode)
        ? parsed.blindfoldMode
        : DEFAULT_PREFS.blindfoldMode;
    return {
      boardTheme:
        parsed.boardTheme && parsed.boardTheme in BOARD_THEMES
          ? parsed.boardTheme
          : DEFAULT_PREFS.boardTheme,
      boardFinish,
      pieceSet,
      coordMode,
      highlightLastMove:
        typeof parsed.highlightLastMove === "boolean"
          ? parsed.highlightLastMove
          : DEFAULT_PREFS.highlightLastMove,
      animMode:
        parsed.animMode === "snappy" || parsed.animMode === "off" || parsed.animMode === "normal"
          ? parsed.animMode
          : DEFAULT_PREFS.animMode,
      blindfoldMode,
      showHeatmap: typeof parsed.showHeatmap === "boolean" ? parsed.showHeatmap : false,
      showHoverThreats:
        typeof parsed.showHoverThreats === "boolean" ? parsed.showHoverThreats : false,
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
