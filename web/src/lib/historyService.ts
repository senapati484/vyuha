"use client";

import {
  get,
  limitToLast,
  orderByChild,
  push,
  query,
  ref,
  remove,
  runTransaction,
  set,
  update,
} from "firebase/database";
import { getFirebaseClient } from "./firebase";
import {
  BotProgressEntry,
  CloudSavedGame,
  GameArchive,
  RatingCategory,
  RatingHistoryPoint,
} from "./onlineTypes";
import { GameReviewSummary } from "./review";

/**
 * Writes a split Game Summary (`userGames`) + full Replay Archive (`gameArchives`).
 * Keeps Profile game lists fast while preserving 100% full game replay & Review cache.
 */
export async function saveDetailedGame(
  uid: string,
  summary: CloudSavedGame,
  archive: GameArchive
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    const cleanSummary: Record<string, unknown> = { ...summary };
    for (const k of Object.keys(cleanSummary)) {
      if (cleanSummary[k] === undefined) delete cleanSummary[k];
    }
    // Strip heavy strings from summary row so `userGames` stays ultra-light.
    delete cleanSummary.sanMoves;
    delete cleanSummary.uciMoves;
    delete cleanSummary.startFen;

    const cleanArchive: Record<string, unknown> = { ...archive };
    for (const k of Object.keys(cleanArchive)) {
      if (cleanArchive[k] === undefined) delete cleanArchive[k];
    }

    await Promise.all([
      set(ref(fb.db, `userGames/${uid}/${summary.gameId}`), cleanSummary),
      set(ref(fb.db, `gameArchives/${uid}/${summary.gameId}`), cleanArchive),
    ]);
  } catch {
    // Graceful fallback: local IndexedDB retains the copy.
  }
}

export async function fetchUserGames(uid: string, limit = 80): Promise<CloudSavedGame[]> {
  const fb = getFirebaseClient();
  if (!fb) return [];
  try {
    const q = query(ref(fb.db, `userGames/${uid}`), orderByChild("dateMs"), limitToLast(limit));
    const snap = await get(q);
    if (!snap.exists()) return [];
    const rows: CloudSavedGame[] = [];
    snap.forEach((child) => {
      const val = child.val() as CloudSavedGame;
      if (val && val.gameId) rows.push(val);
    });
    rows.sort((a, b) => (b.dateMs ?? 0) - (a.dateMs ?? 0));
    return rows;
  } catch {
    // Fallback un-indexed read so bot, coach, friend, and online games ALWAYS appear.
    try {
      const snap = await get(ref(fb.db, `userGames/${uid}`));
      if (!snap.exists()) return [];
      const rows: CloudSavedGame[] = [];
      snap.forEach((child) => {
        const val = child.val() as CloudSavedGame;
        if (val && val.gameId) rows.push(val);
      });
      rows.sort((a, b) => (b.dateMs ?? 0) - (a.dateMs ?? 0));
      return rows.slice(0, limit);
    } catch {
      return [];
    }
  }
}

export async function fetchGameArchive(uid: string, gameId: string): Promise<GameArchive | null> {
  const fb = getFirebaseClient();
  if (!fb) return null;
  try {
    const snap = await get(ref(fb.db, `gameArchives/${uid}/${gameId}`));
    if (!snap.exists()) return null;
    return snap.val() as GameArchive;
  } catch {
    return null;
  }
}

export async function saveCachedReview(
  uid: string,
  gameId: string,
  review: GameReviewSummary
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    const summaryRef = ref(fb.db, `userGames/${uid}/${gameId}`);
    const exists = await get(summaryRef);
    if (!exists.exists()) return;
    await Promise.all([
      update(summaryRef, {
        whiteAccuracy: review.whiteAccuracy,
        blackAccuracy: review.blackAccuracy,
      }),
      update(ref(fb.db, `gameArchives/${uid}/${gameId}`), {
        review,
      }),
    ]);
  } catch {
    // Ignore transient network errors.
  }
}

export async function toggleStarredGame(
  uid: string,
  gameId: string,
  starred: boolean
): Promise<boolean> {
  const fb = getFirebaseClient();
  if (!fb) return false;
  try {
    const summaryRef = ref(fb.db, `userGames/${uid}/${gameId}`);
    const snap = await get(summaryRef);
    if (!snap.exists()) return false;
    await update(summaryRef, { starred });
    return true;
  } catch {
    return false;
  }
}

export async function deleteDetailedGame(uid: string, gameId: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await Promise.all([
    remove(ref(fb.db, `userGames/${uid}/${gameId}`)),
    remove(ref(fb.db, `gameArchives/${uid}/${gameId}`)).catch(() => {}),
  ]);
}

export async function recordRatingPoint(
  uid: string,
  category: RatingCategory,
  rating: number,
  delta: number,
  gameId: string
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    const ptRef = push(ref(fb.db, `ratingHistory/${uid}/${category}`));
    await set(ptRef, { rating, delta, gameId, ts: Date.now() });
  } catch {
    // Non-fatal.
  }
}

export async function fetchRatingHistory(
  uid: string,
  category: RatingCategory
): Promise<RatingHistoryPoint[]> {
  const fb = getFirebaseClient();
  if (!fb) return [];
  try {
    const q = query(ref(fb.db, `ratingHistory/${uid}/${category}`), orderByChild("ts"), limitToLast(60));
    const snap = await get(q);
    if (!snap.exists()) return [];
    const pts: RatingHistoryPoint[] = [];
    snap.forEach((child) => {
      pts.push({ id: child.key!, ...(child.val() as Omit<RatingHistoryPoint, "id">) });
    });
    pts.sort((a, b) => a.ts - b.ts);
    return pts;
  } catch {
    return [];
  }
}

export async function recordBotMastery(
  uid: string,
  botId: string,
  stars: 1 | 2 | 3,
  accuracy?: number
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    const entryRef = ref(fb.db, `users/${uid}/botProgress/${botId}`);
    await runTransaction(entryRef, (prev: BotProgressEntry | null) => {
      const bestAcc =
        typeof accuracy === "number"
          ? Math.max(prev?.bestAccuracy ?? 0, accuracy)
          : typeof prev?.bestAccuracy === "number"
          ? prev.bestAccuracy
          : undefined;
      const next: Record<string, unknown> = {
        beaten: true,
        stars: prev ? Math.max(prev.stars, stars) : stars,
        wins: (prev?.wins ?? 0) + 1,
        lastPlayedAt: Date.now(),
      };
      // Firebase RTDB throws if any property is `undefined`.
      if (bestAcc !== undefined) next.bestAccuracy = bestAcc;
      return next;
    });
  } catch {
    // Ignore offline errors.
  }
}

export function loadLocalBotProgress(): Record<string, BotProgressEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem("vyuha_bot_progress_v1");
    return raw ? (JSON.parse(raw) as Record<string, BotProgressEntry>) : {};
  } catch {
    return {};
  }
}

export function saveLocalBotProgress(
  botId: string,
  stars: 1 | 2 | 3,
  accuracy?: number
): Record<string, BotProgressEntry> {
  const cur = loadLocalBotProgress();
  const prev = cur[botId];
  cur[botId] = {
    beaten: true,
    stars: prev ? (Math.max(prev.stars, stars) as 1 | 2 | 3) : stars,
    bestAccuracy:
      typeof accuracy === "number" ? Math.max(prev?.bestAccuracy ?? 0, accuracy) : prev?.bestAccuracy,
    wins: (prev?.wins ?? 0) + 1,
    lastPlayedAt: Date.now(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem("vyuha_bot_progress_v1", JSON.stringify(cur));
    } catch {
      // Ignore quota errors.
    }
  }
  return cur;
}
