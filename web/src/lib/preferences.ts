// Board themes, animation speed, and UI preferences persisted in localStorage.

export type BoardThemeId = "jade" | "walnut" | "slate";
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
};

export const ANIM_DURATION_MS: Record<AnimMode, number> = {
  normal: 260,
  snappy: 130,
  off: 0,
};

export interface UiPreferences {
  boardTheme: BoardThemeId;
  animMode: AnimMode;
  showCoords: boolean;
  soundOn: boolean;
  botBanter: boolean;
  premoves: boolean;
  dark: boolean;
}

export const DEFAULT_PREFS: UiPreferences = {
  boardTheme: "jade",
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
    return {
      boardTheme: parsed.boardTheme && parsed.boardTheme in BOARD_THEMES ? parsed.boardTheme : DEFAULT_PREFS.boardTheme,
      animMode: parsed.animMode === "snappy" || parsed.animMode === "off" || parsed.animMode === "normal" ? parsed.animMode : DEFAULT_PREFS.animMode,
      showCoords: typeof parsed.showCoords === "boolean" ? parsed.showCoords : DEFAULT_PREFS.showCoords,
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
  const next = { ...getPreferencesSnapshot(), ...patch };
  cachedRaw = JSON.stringify(next);
  cachedSnapshot = next;
  savePreferences(next);
  for (const listener of prefListeners) listener();
}
