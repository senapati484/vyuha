"use client";

import { Chess } from "chess.js";
import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  DataSnapshot,
  get,
  limitToLast,
  onDisconnect,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from "firebase/database";
import {
  CACHED_PROFILE_STORAGE_KEY,
  clearNativeAuth,
  firebasePublicConfig,
  getFirebaseClient,
  hydrateNativeAuthStorage,
  mirrorAuthToNative,
} from "./firebase";
import {
  cancelLoopbackAuth,
  isAndroidWebView,
  isTauri,
  openExternalUrl,
  saveNativeSession,
  startLoopbackAuth,
  waitForDeepLinkAuth,
  waitForLoopbackAuth,
} from "./platform";
import { recordRatingPoint, saveDetailedGame } from "./historyService";
import { lookupOpening } from "./openings";
import {
  ChatMessage,
  CloudSavedGame,
  LeaderboardEntry,
  OnlineGame,
  OnlineResult,
  QueueEntry,
  RatingCategory,
  SeatInfo,
  UserProfile,
  categoryForTimeControl,
  computeEloDelta,
  tcKeyFor,
} from "./onlineTypes";

function sanitizeHandle(name: string, uid: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 16);
  const suffix = uid.slice(0, 4).toLowerCase().replace(/[^a-z0-9]/g, "x");
  const base = cleaned.length >= 3 ? cleaned : `player_${suffix}`;
  return `${base}_${suffix}`.slice(0, 24);
}

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function cacheUserProfile(profile: UserProfile): void {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(profile);
    window.localStorage.setItem(CACHED_PROFILE_STORAGE_KEY, raw);
    void saveNativeSession(CACHED_PROFILE_STORAGE_KEY, raw);
  } catch {
    // Ignore storage quota errors.
  }
}

export function loadCachedUserProfile(uid?: string): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHED_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!parsed || typeof parsed.uid !== "string") return null;
    if (uid && parsed.uid !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function fallbackProfileFromAuthUser(user: User): UserProfile {
  const displayName = user.displayName?.trim() || "Vyuha Player";
  const now = Date.now();
  return {
    uid: user.uid,
    displayName,
    handle: sanitizeHandle(displayName, user.uid),
    photoURL: user.photoURL ?? null,
    createdAt: now,
    lastSeen: now,
    ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    stats: { wins: 0, losses: 0, draws: 0, botWins: 0, streak: 0 },
  };
}

export async function signInWithGoogle(): Promise<UserProfile> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase is not configured yet.");

  if (isTauri()) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const state = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const bridgeUrl = new URL(`https://${firebasePublicConfig.authDomain}/auth-bridge.html`);
    bridgeUrl.searchParams.set("state", state);
    bridgeUrl.searchParams.set("apiKey", firebasePublicConfig.apiKey);
    bridgeUrl.searchParams.set("authDomain", firebasePublicConfig.authDomain);
    bridgeUrl.searchParams.set("appId", firebasePublicConfig.appId);
    bridgeUrl.searchParams.set("projectId", firebasePublicConfig.projectId);

    let tokens: { idToken: string; accessToken?: string };
    if (isAndroidWebView()) {
      bridgeUrl.searchParams.set("callback", "vyuha://auth");
      const tokenPromise = waitForDeepLinkAuth(state);
      await openExternalUrl(bridgeUrl.toString());
      tokens = await tokenPromise;
    } else {
      // Desktop (macOS / Windows / Linux): loopback HTTP server works in dev & release
      // builds across every browser without relying on custom URL-scheme registration.
      const { callbackUrl } = await startLoopbackAuth(state);
      bridgeUrl.searchParams.set("callback", callbackUrl);
      const tokenPromise = waitForLoopbackAuth();
      try {
        await openExternalUrl(bridgeUrl.toString());
        tokens = await tokenPromise;
      } catch (err) {
        await cancelLoopbackAuth();
        throw err;
      }
    }

    const credential = GoogleAuthProvider.credential(tokens.idToken, tokens.accessToken);
    const cred = await signInWithCredential(fb.auth, credential);
    await mirrorAuthToNative(cred.user);
    const profile = await ensureUserProfile(cred.user);
    cacheUserProfile(profile);
    return profile;
  }

  const cred = await signInWithPopup(fb.auth, fb.googleProvider);
  const profile = await ensureUserProfile(cred.user);
  cacheUserProfile(profile);
  return profile;
}

export async function signOutUser(uid?: string): Promise<void> {
  const fb = getFirebaseClient();
  if (fb && uid) {
    try {
      await update(ref(fb.db, `presence/${uid}`), {
        online: false,
        status: "idle",
        lastSeen: serverTimestamp(),
      });
    } catch {
      // Ignore presence cleanup errors on sign out.
    }
  }
  await clearNativeAuth();
  if (fb) {
    await signOut(fb.auth);
  }
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  let cancelled = false;
  let unsubAuth: (() => void) | null = null;
  let unsubToken: (() => void) | null = null;

  void hydrateNativeAuthStorage().then(() => {
    if (cancelled) return;
    const fb = getFirebaseClient();
    if (!fb) {
      cb(null);
      return;
    }
    unsubAuth = onAuthStateChanged(fb.auth, (user) => {
      if (user) {
        void mirrorAuthToNative(user);
      }
      cb(user);
    });
    unsubToken = onIdTokenChanged(fb.auth, (user) => {
      if (user) {
        void mirrorAuthToNative(user);
      }
    });
  });

  return () => {
    cancelled = true;
    unsubAuth?.();
    unsubToken?.();
  };
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase is not configured yet.");
  const userRef = ref(fb.db, `users/${user.uid}`);
  const snap = await get(userRef);
  const safeName = (user.displayName?.trim() || "Player").slice(0, 40);

  if (snap.exists()) {
    const existing = snap.val() as Omit<UserProfile, "uid">;
    const updatedPatch = {
      displayName: existing.displayName || safeName,
      photoURL: user.photoURL ?? existing.photoURL ?? null,
      lastSeen: serverTimestamp(),
    };
    await update(userRef, updatedPatch);
    const resolvedProfile: UserProfile = {
      uid: user.uid,
      ...existing,
      displayName: updatedPatch.displayName,
      photoURL: updatedPatch.photoURL,
      lastSeen: Date.now(),
    };
    const dirPayload = {
      displayName: resolvedProfile.displayName,
      handle: resolvedProfile.handle,
      photoURL: resolvedProfile.photoURL ?? null,
      country: resolvedProfile.country ?? "",
      rapid: resolvedProfile.ratings?.rapid ?? 1200,
      blitz: resolvedProfile.ratings?.blitz ?? 1200,
      bullet: resolvedProfile.ratings?.bullet ?? 1200,
      updatedAt: serverTimestamp(),
    };
    try {
      await set(ref(fb.db, `userDirectory/${user.uid}`), dirPayload);
    } catch (err) {
      console.warn("[Vyuha RTDB] Could not sync userDirectory (publish database.rules.json):", err);
    }
    if (resolvedProfile.handle) {
      try {
        const handleRef = ref(fb.db, `usernames/${resolvedProfile.handle}`);
        const hSnap = await get(handleRef);
        if (!hSnap.exists()) await set(handleRef, user.uid);
      } catch {
        // Non-fatal if handle already owned.
      }
    }
    return resolvedProfile;
  }

  const handle = sanitizeHandle(safeName, user.uid);
  const now = Date.now();
  const profileData = {
    displayName: safeName,
    photoURL: user.photoURL ?? null,
    handle,
    bio: "",
    country: "",
    createdAt: serverTimestamp(),
    joinedAt: now,
    lastSeen: serverTimestamp(),
    ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    peakRatings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    stats: { wins: 0, losses: 0, draws: 0, botWins: 0, streak: 0, bestStreak: 0 },
  };
  await set(userRef, profileData);
  try {
    await set(ref(fb.db, `usernames/${handle}`), user.uid);
  } catch {
    // Non-fatal if handle already taken.
  }
  try {
    await set(ref(fb.db, `userDirectory/${user.uid}`), {
      displayName: safeName,
      handle,
      photoURL: user.photoURL ?? null,
      country: "",
      rapid: 1200,
      blitz: 1200,
      bullet: 1200,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn("[Vyuha RTDB] Could not sync userDirectory (publish database.rules.json):", err);
  }

  return {
    uid: user.uid,
    displayName: safeName,
    photoURL: user.photoURL ?? null,
    handle,
    bio: "",
    country: "",
    createdAt: now,
    joinedAt: now,
    lastSeen: now,
    ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    peakRatings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    stats: { wins: 0, losses: 0, draws: 0, botWins: 0, streak: 0, bestStreak: 0 },
  };
}

export function subscribeUserProfile(
  uid: string,
  cb: (profile: UserProfile | null) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, `users/${uid}`), (snap) => {
    if (!snap.exists()) {
      cb(null);
      return;
    }
    cb({ uid, ...(snap.val() as Omit<UserProfile, "uid">) });
  });
}

export function subscribeServerTimeOffset(cb: (offsetMs: number) => void): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, ".info/serverTimeOffset"), (snap) => {
    cb(Number(snap.val() ?? 0));
  });
}

export function startPresence(profile: UserProfile, status: "idle" | "searching" | "playing" = "idle"): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  const presRef = ref(fb.db, `presence/${profile.uid}`);
  const connRef = ref(fb.db, ".info/connected");

  const unsub = onValue(connRef, (snap) => {
    if (snap.val() !== true) return;
    void onDisconnect(presRef).set({
      online: false,
      displayName: profile.displayName,
      rapid: profile.ratings.rapid,
      status: "idle",
      lastSeen: serverTimestamp(),
    });
    void set(presRef, {
      online: true,
      displayName: profile.displayName,
      rapid: profile.ratings.rapid,
      status,
      lastSeen: serverTimestamp(),
    });
  });

  return () => unsub();
}

export function subscribeOnlineCount(cb: (count: number) => void): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, "presence"), (snap) => {
    if (!snap.exists()) {
      cb(0);
      return;
    }
    let count = 0;
    snap.forEach((child) => {
      if (child.val()?.online === true) count += 1;
    });
    cb(count);
  });
}

export async function updatePresenceStatus(
  uid: string,
  status: "idle" | "searching" | "playing"
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    await update(ref(fb.db, `presence/${uid}`), {
      status,
      lastSeen: serverTimestamp(),
    });
  } catch {
    // Ignore transient network errors.
  }
}

export function subscribeOpponentPresence(
  opponentUid: string,
  cb: (online: boolean) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, `presence/${opponentUid}/online`), (snap) => {
    cb(snap.val() === true);
  });
}

async function createGameRecord(
  creator: UserProfile,
  opponent: SeatInfo | null,
  mode: "online" | "invite",
  baseSec: number,
  incSec: number,
  creatorSide: "w" | "b",
  inviteCode?: string
): Promise<string> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase is not configured yet.");
  const category = categoryForTimeControl(baseSec, incSec);
  const creatorSeat: SeatInfo = {
    uid: creator.uid,
    displayName: creator.displayName,
    photoURL: creator.photoURL ?? null,
    rating: creator.ratings[category],
    connected: true,
  };
  const white = creatorSide === "w" ? creatorSeat : opponent;
  const black = creatorSide === "b" ? creatorSeat : opponent;
  const gameRef = push(ref(fb.db, "games"));
  const gameId = gameRef.key!;
  const startBoard = new Chess();

  await set(gameRef, {
    mode,
    status: opponent ? "active" : "waiting",
    tcKey: tcKeyFor(baseSec, incSec),
    baseSec,
    incSec,
    createdAt: serverTimestamp(),
    startedAt: opponent ? serverTimestamp() : null,
    finishedAt: null,
    createdBy: creator.uid,
    white,
    black,
    startFen: "startpos",
    fen: startBoard.fen(),
    turn: "w",
    ply: 0,
    lastMove: null,
    lastMoveSan: null,
    lastMoveAt: opponent ? serverTimestamp() : null,
    whiteMs: baseSec * 1000,
    blackMs: baseSec * 1000,
    drawOfferBy: null,
    rematchBy: null,
    rematchGameId: null,
    result: null,
    resultReason: null,
    winnerUid: null,
    inviteCode: inviteCode ?? null,
    ratingApplied: false,
  });

  return gameId;
}

/**
 * Joins quick-match queue for a time control. Attempts an atomic RTDB transaction
 * against an existing waiting opponent; otherwise queues self and waits for match.
 */
export async function joinQuickMatch(
  profile: UserProfile,
  baseSec: number,
  incSec: number,
  onMatched: (gameId: string) => void
): Promise<() => Promise<void>> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase is not configured yet.");

  const tcKey = tcKeyFor(baseSec, incSec);
  const category = categoryForTimeControl(baseSec, incSec);
  const myRating = profile.ratings[category];
  const queueRef = ref(fb.db, `matchmaking/${tcKey}`);
  const myEntryRef = ref(fb.db, `matchmaking/${tcKey}/${profile.uid}`);

  await updatePresenceStatus(profile.uid, "searching");

  // 1. Check if someone else is already waiting.
  const snap = await get(query(queueRef, orderByChild("createdAt"), limitToLast(20)));
  if (snap.exists()) {
    const candidates: QueueEntry[] = [];
    const maxAgeMs = 10 * 60 * 1000;
    const now = Date.now();
    snap.forEach((child: DataSnapshot) => {
      const val = child.val() as QueueEntry;
      if (
        val &&
        val.uid &&
        val.uid !== profile.uid &&
        !val.matchedGameId &&
        (!val.createdAt || now - val.createdAt <= maxAgeMs)
      ) {
        candidates.push(val);
      }
    });
    candidates.sort((a, b) => Math.abs(a.rating - myRating) - Math.abs(b.rating - myRating));

    for (const opp of candidates) {
      const oppRef = ref(fb.db, `matchmaking/${tcKey}/${opp.uid}`);
      void oppRef;
      const gameRef = push(ref(fb.db, "games"));
      const tentativeGameId = gameRef.key!;
      const oppSeat: SeatInfo = {
        uid: opp.uid,
        displayName: opp.displayName,
        photoURL: opp.photoURL ?? null,
        rating: opp.rating,
        connected: true,
      };
      const mySeat: SeatInfo = {
        uid: profile.uid,
        displayName: profile.displayName,
        photoURL: profile.photoURL ?? null,
        rating: myRating,
        connected: true,
      };
      const creatorIsWhite = Math.random() < 0.5;

      // Create the game record BEFORE claiming the opponent's queue entry so the
      // opponent's onValue listener never opens a gameId that does not exist yet.
      await set(gameRef, {
        mode: "online",
        status: "active",
        tcKey,
        baseSec,
        incSec,
        createdAt: serverTimestamp(),
        startedAt: serverTimestamp(),
        finishedAt: null,
        createdBy: profile.uid,
        white: creatorIsWhite ? mySeat : oppSeat,
        black: creatorIsWhite ? oppSeat : mySeat,
        startFen: "startpos",
        fen: new Chess().fen(),
        turn: "w",
        ply: 0,
        lastMove: null,
        lastMoveSan: null,
        lastMoveAt: serverTimestamp(),
        whiteMs: baseSec * 1000,
        blackMs: baseSec * 1000,
        drawOfferBy: null,
        rematchBy: null,
        rematchGameId: null,
        result: null,
        resultReason: null,
        winnerUid: null,
        ratingApplied: false,
      });

      const tx = await runTransaction(
        ref(fb.db, `matchmaking/${tcKey}/${opp.uid}/matchedGameId`),
        (cur: string | null) => {
          if (cur) return; // already claimed
          return tentativeGameId;
        },
        { applyLocally: false }
      );
      if (tx.committed && tx.snapshot.val() === tentativeGameId) {
        await updatePresenceStatus(profile.uid, "playing");
        onMatched(tentativeGameId);
        return async () => {
          await remove(myEntryRef).catch(() => {});
        };
      }
      // Opponent was claimed by someone else — clean up our tentative room.
      await remove(gameRef).catch(() => {});
    }
  }

  // 2. Register disconnect cleanup BEFORE writing queue entry to prevent ghost rows.
  await onDisconnect(myEntryRef).remove().catch(() => {});
  await set(myEntryRef, {
    uid: profile.uid,
    displayName: profile.displayName,
    photoURL: profile.photoURL ?? null,
    rating: myRating,
    tcKey,
    baseSec,
    incSec,
    createdAt: serverTimestamp(),
  });

  let matched = false;
  const unsub = onValue(myEntryRef, (entrySnap) => {
    const val = entrySnap.val() as QueueEntry | null;
    if (!matched && val?.matchedGameId) {
      matched = true;
      unsub();
      void remove(myEntryRef).catch(() => {});
      void updatePresenceStatus(profile.uid, "playing");
      onMatched(val.matchedGameId);
    }
  });

  return async () => {
    unsub();
    if (!matched) {
      await remove(myEntryRef).catch(() => {});
      await updatePresenceStatus(profile.uid, "idle");
    }
  };
}

export async function createInviteRoom(
  profile: UserProfile,
  baseSec: number,
  incSec: number,
  colorChoice: "w" | "b" | "random"
): Promise<{ gameId: string; code: string }> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase is not configured yet.");

  const resolvedSide: "w" | "b" =
    colorChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : colorChoice;
  let code = "";
  let claimedCode = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateInviteCode();
    const existing = await get(ref(fb.db, `invites/${candidate}`));
    if (!existing.exists()) {
      code = candidate;
      claimedCode = true;
      break;
    }
  }
  if (!claimedCode) {
    throw new Error("Could not allocate a unique invite code. Please try again.");
  }
  const gameId = await createGameRecord(profile, null, "invite", baseSec, incSec, resolvedSide, code);

  await set(ref(fb.db, `invites/${code}`), {
    gameId,
    creatorUid: profile.uid,
    tcKey: tcKeyFor(baseSec, incSec),
    createdAt: serverTimestamp(),
    status: "open",
  });

  return { gameId, code };
}

export async function joinInviteByCode(
  profile: UserProfile,
  rawCode: string
): Promise<string> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase is not configured yet.");

  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) throw new Error("Enter a 6-character invite code.");

  const inviteRef = ref(fb.db, `invites/${code}`);
  const inviteSnap = await get(inviteRef);
  if (!inviteSnap.exists()) throw new Error("Invite code not found.");
  const invite = inviteSnap.val() as { gameId: string; creatorUid: string; status: string };

  const gameRef = ref(fb.db, `games/${invite.gameId}`);
  const gameSnap = await get(gameRef);
  if (!gameSnap.exists()) throw new Error("Room no longer exists.");
  const game = gameSnap.val() as OnlineGame;

  if (game.status === "finished" || game.status === "aborted") {
    throw new Error("This challenge match has already ended.");
  }

  if (invite.creatorUid === profile.uid) {
    return invite.gameId;
  }

  if (game.white?.uid === profile.uid || game.black?.uid === profile.uid) {
    return invite.gameId;
  }
  if (invite.status !== "open" || game.status !== "waiting") {
    throw new Error("This challenge link has already been used.");
  }

  const category = categoryForTimeControl(game.baseSec, game.incSec);
  const mySeat: SeatInfo = {
    uid: profile.uid,
    displayName: profile.displayName,
    photoURL: profile.photoURL ?? null,
    rating: profile.ratings[category],
    connected: true,
  };

  const tx = await runTransaction(
    gameRef,
    (cur: OnlineGame | null) => {
      if (!cur || cur.status !== "waiting") return;
      if (!cur.white) {
        return {
          ...cur,
          white: mySeat,
          status: "active",
          startedAt: Date.now(),
          lastMoveAt: Date.now(),
        };
      }
      if (!cur.black) {
        return {
          ...cur,
          black: mySeat,
          status: "active",
          startedAt: Date.now(),
          lastMoveAt: Date.now(),
        };
      }
      return;
    },
    { applyLocally: false }
  );
  if (!tx.committed) {
    throw new Error("This challenge link has already been used.");
  }
  await update(inviteRef, {
    gameId: invite.gameId,
    creatorUid: invite.creatorUid,
    tcKey: game.tcKey,
    createdAt: game.createdAt,
    status: "claimed",
  }).catch(() => {});
  await updatePresenceStatus(profile.uid, "playing");
  return invite.gameId;
}

export function subscribeGame(
  gameId: string,
  cb: (game: OnlineGame | null) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, `games/${gameId}`), (snap) => {
    if (!snap.exists()) {
      cb(null);
      return;
    }
    cb({ id: gameId, ...(snap.val() as Omit<OnlineGame, "id">) });
  });
}

export async function submitOnlineMove(
  game: OnlineGame,
  uid: string,
  from: string,
  to: string,
  promotion: string | undefined,
  serverOffsetMs: number
): Promise<boolean> {
  const fb = getFirebaseClient();
  if (!fb) return false;
  if (game.status !== "active") return false;

  const isWhite = game.white?.uid === uid;
  const isBlack = game.black?.uid === uid;
  if (!isWhite && !isBlack) return false;
  if ((game.turn === "w" && !isWhite) || (game.turn === "b" && !isBlack)) return false;

  const board = new Chess(game.fen);
  let move;
  try {
    move = board.move({ from, to, promotion: promotion || undefined });
  } catch {
    return false;
  }
  if (!move) return false;

  const nowServer = Date.now() + serverOffsetMs;
  const elapsed = game.lastMoveAt && game.ply > 0 ? Math.max(0, nowServer - game.lastMoveAt) : 0;
  let nextWhiteMs = game.whiteMs;
  let nextBlackMs = game.blackMs;

  if (game.turn === "w") {
    nextWhiteMs = Math.max(0, nextWhiteMs - elapsed) + game.incSec * 1000;
  } else {
    nextBlackMs = Math.max(0, nextBlackMs - elapsed) + game.incSec * 1000;
  }

  const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
  const isOver = board.isGameOver();
  let result: OnlineResult = "1/2-1/2";
  let resultReason = "50_move";
  let winnerUid: string | null = null;
  if (isOver) {
    if (board.isCheckmate()) {
      result = move.color === "w" ? "1-0" : "0-1";
      resultReason = "checkmate";
      winnerUid = move.color === "w" ? game.white?.uid ?? null : game.black?.uid ?? null;
    } else if (board.isStalemate()) {
      resultReason = "stalemate";
    } else if (board.isThreefoldRepetition()) {
      resultReason = "threefold";
    } else if (board.isInsufficientMaterial()) {
      resultReason = "insufficient";
    }
  }

  const tx = await runTransaction(
    ref(fb.db, `games/${game.id}`),
    (cur: OnlineGame | null) => {
      if (!cur || cur.status !== "active") return;
      if (cur.ply !== game.ply || cur.turn !== game.turn) return;
      const curWhite = cur.white?.uid === uid;
      const curBlack = cur.black?.uid === uid;
      if ((cur.turn === "w" && !curWhite) || (cur.turn === "b" && !curBlack)) return;

      const updated: OnlineGame = {
        ...cur,
        fen: board.fen(),
        turn: board.turn(),
        ply: cur.ply + 1,
        lastMove: uci,
        lastMoveSan: move.san,
        lastMoveAt: Date.now(),
        whiteMs: nextWhiteMs,
        blackMs: nextBlackMs,
        drawOfferBy: null,
        moves: {
          ...(cur.moves ?? {}),
          [String(cur.ply)]: { u: uci, s: move.san, t: Date.now() },
        },
      };
      if (isOver) {
        updated.status = "finished";
        updated.finishedAt = Date.now();
        updated.result = result;
        updated.resultReason = resultReason;
        updated.winnerUid = winnerUid;
      }
      return updated;
    },
    { applyLocally: false }
  );
  return tx.committed;
}

export async function resignOnlineGame(game: OnlineGame, uid: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb || game.status !== "active") return;
  await runTransaction(
    ref(fb.db, `games/${game.id}`),
    (cur: OnlineGame | null) => {
      if (!cur || cur.status !== "active") return;
      const isWhite = cur.white?.uid === uid;
      const isBlack = cur.black?.uid === uid;
      if (!isWhite && !isBlack) return;
      const isAbort = (cur.ply ?? 0) < 2;
      return {
        ...cur,
        status: isAbort ? "aborted" : "finished",
        finishedAt: Date.now(),
        result: isAbort ? null : isWhite ? "0-1" : "1-0",
        resultReason: isAbort ? "aborted" : "resignation",
        winnerUid: isAbort ? null : isWhite ? cur.black?.uid ?? null : cur.white?.uid ?? null,
        drawOfferBy: null,
      };
    },
    { applyLocally: false }
  );
}

export async function claimOnlineTimeout(game: OnlineGame, timedOutColor: "w" | "b"): Promise<boolean> {
  const fb = getFirebaseClient();
  if (!fb || game.status !== "active") return false;
  const tx = await runTransaction(
    ref(fb.db, `games/${game.id}`),
    (cur: OnlineGame | null) => {
      if (!cur || cur.status !== "active" || cur.ply === 0 || !cur.lastMoveAt) return;
      if (cur.turn !== timedOutColor) return;
      const elapsed = Math.max(0, Date.now() - cur.lastMoveAt);
      const remaining = (timedOutColor === "w" ? cur.whiteMs : cur.blackMs) - elapsed;
      if (remaining > 500) return; // Reject premature/stale timeout claim.
      return {
        ...cur,
        status: "finished",
        finishedAt: Date.now(),
        result: timedOutColor === "w" ? "0-1" : "1-0",
        resultReason: "timeout",
        winnerUid: timedOutColor === "w" ? cur.black?.uid ?? null : cur.white?.uid ?? null,
        whiteMs: timedOutColor === "w" ? 0 : cur.whiteMs,
        blackMs: timedOutColor === "b" ? 0 : cur.blackMs,
        drawOfferBy: null,
      };
    },
    { applyLocally: false }
  );
  return tx.committed;
}

export async function offerOnlineDraw(gameId: string, uid: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await update(ref(fb.db, `games/${gameId}`), { drawOfferBy: uid });
}

export async function declineOnlineDraw(gameId: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await update(ref(fb.db, `games/${gameId}`), { drawOfferBy: null });
}

export async function acceptOnlineDraw(gameId: string, myUid?: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await runTransaction(
    ref(fb.db, `games/${gameId}`),
    (cur: OnlineGame | null) => {
      if (!cur || cur.status !== "active") return;
      if (!cur.drawOfferBy || (myUid && cur.drawOfferBy === myUid)) return;
      return {
        ...cur,
        status: "finished",
        finishedAt: Date.now(),
        result: "1/2-1/2",
        resultReason: "draw_agreement",
        winnerUid: null,
        drawOfferBy: null,
      };
    },
    { applyLocally: false }
  );
}

export async function requestOrAcceptRematch(
  game: OnlineGame,
  profile: UserProfile
): Promise<string | null> {
  const fb = getFirebaseClient();
  if (!fb) return null;
  if (game.rematchGameId) return game.rematchGameId;

  const gameRef = ref(fb.db, `games/${game.id}`);
  const snap = await get(gameRef);
  if (!snap.exists()) return null;
  const fresh = { id: game.id, ...(snap.val() as Omit<OnlineGame, "id">) };
  if (fresh.rematchGameId) return fresh.rematchGameId;

  if (fresh.rematchBy && fresh.rematchBy !== profile.uid) {
    const opp = fresh.white?.uid === profile.uid ? fresh.black : fresh.white;
    if (!opp) return null;
    const prevWasWhite = fresh.white?.uid === profile.uid;
    const newGameId = await createGameRecord(
      profile,
      opp,
      fresh.mode,
      fresh.baseSec,
      fresh.incSec,
      prevWasWhite ? "b" : "w"
    );
    const tx = await runTransaction(
      ref(fb.db, `games/${game.id}/rematchGameId`),
      (cur: string | null) => (cur ? undefined : newGameId),
      { applyLocally: false }
    );
    return tx.committed ? newGameId : (tx.snapshot.val() as string | null);
  }

  await update(gameRef, { rematchBy: profile.uid });
  return null;
}

/**
 * Settles THIS player's own rating, stats, leaderboard entry, and cloud game history
 * idempotently (checks `userGames/<myUid>/<gameId>` so it never double-applies).
 */
export async function settleMyOnlineGame(
  game: OnlineGame,
  profile: UserProfile
): Promise<number | null> {
  const fb = getFirebaseClient();
  if (!fb || game.status !== "finished" || !game.result) return null;

  const isWhite = game.white?.uid === profile.uid;
  const opp = isWhite ? game.black : game.white;
  if (!opp) return null;

  const myHistoryRef = ref(fb.db, `userGames/${profile.uid}/${game.id}`);
  const alreadySaved = await get(myHistoryRef);
  if (alreadySaved.exists()) return null;

  const score: 1 | 0.5 | 0 =
    game.result === "1/2-1/2"
      ? 0.5
      : (game.result === "1-0" && isWhite) || (game.result === "0-1" && !isWhite)
      ? 1
      : 0;

  const category = categoryForTimeControl(game.baseSec, game.incSec);
  const mySeatRating = (isWhite ? game.white?.rating : game.black?.rating) ?? profile.ratings[category];
  const totalGames = profile.stats.wins + profile.stats.losses + profile.stats.draws;
  const delta = computeEloDelta(mySeatRating, opp.rating, score, totalGames);

  const moveEntries = game.moves
    ? Object.keys(game.moves)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => game.moves![k])
    : [];
  const uciArr = moveEntries.map((m) => m.u);
  const sanArr = moveEntries.map((m) => m.s);
  const op = lookupOpening(uciArr);
  const replay = game.startFen === "startpos" ? new Chess() : new Chess(game.startFen);
  for (const s of sanArr) {
    try {
      replay.move(s);
    } catch {
      break;
    }
  }

  let ratingAfter = Math.max(100, mySeatRating + delta);
  try {
    // Exactly-once sentinel inside `users/${uid}` prevents double-applying Elo across tabs/retries.
    const userRef = ref(fb.db, `users/${profile.uid}`);
    const tx = await runTransaction(
      userRef,
      (cur: (UserProfile & { settledGames?: Record<string, boolean> }) | null) => {
        if (!cur) return; // abort instead of sending null (never delete profile!)
        if (cur.settledGames?.[game.id]) return; // already settled atomically
        const prevRating = cur.ratings?.[category] ?? 1200;
        const nextRating = Math.max(100, Math.min(3500, prevRating + delta));
        const prevPeak = cur.peakRatings?.[category] ?? prevRating;
        const stats = cur.stats ?? { wins: 0, losses: 0, draws: 0, botWins: 0, streak: 0, bestStreak: 0 };
        const nextStreak =
          score === 1 ? Math.max(0, stats.streak) + 1 : score === 0 ? Math.min(0, stats.streak) - 1 : 0;
        return {
          ...cur,
          lastSeen: Date.now(),
          ratings: { ...cur.ratings, [category]: nextRating },
          peakRatings: {
            bullet: cur.peakRatings?.bullet ?? cur.ratings?.bullet ?? 1200,
            blitz: cur.peakRatings?.blitz ?? cur.ratings?.blitz ?? 1200,
            rapid: cur.peakRatings?.rapid ?? cur.ratings?.rapid ?? 1200,
            [category]: Math.max(prevPeak, nextRating),
          },
          stats: {
            ...stats,
            wins: stats.wins + (score === 1 ? 1 : 0),
            losses: stats.losses + (score === 0 ? 1 : 0),
            draws: stats.draws + (score === 0.5 ? 1 : 0),
            streak: nextStreak,
            bestStreak: Math.max(stats.bestStreak ?? 0, nextStreak),
          },
          settledGames: { ...(cur.settledGames ?? {}), [game.id]: true },
        };
      },
      { applyLocally: false }
    );

    const updated = tx.snapshot.val() as UserProfile | null;
    ratingAfter = updated?.ratings?.[category] ?? ratingAfter;
    if (tx.committed && updated) {
      const gamesPlayed =
        (updated.stats?.wins ?? 0) + (updated.stats?.losses ?? 0) + (updated.stats?.draws ?? 0);
      await Promise.all([
        set(ref(fb.db, `leaderboard/${category}/${profile.uid}`), {
          displayName: updated.displayName,
          photoURL: updated.photoURL ?? null,
          rating: ratingAfter,
          games: gamesPlayed,
        }).catch(() => {}),
        update(ref(fb.db, `userDirectory/${profile.uid}`), {
          rapid: updated.ratings.rapid,
          blitz: updated.ratings.blitz,
          bullet: updated.ratings.bullet,
          updatedAt: serverTimestamp(),
        }).catch(() => {}),
        recordRatingPoint(profile.uid, category, ratingAfter, delta, game.id),
      ]);
    }
  } catch (err) {
    console.warn("Rating/leaderboard update warning (still saving game history):", err);
  }

  const durationSec =
    game.startedAt && game.finishedAt ? Math.max(1, Math.round((game.finishedAt - game.startedAt) / 1000)) : undefined;

  const summary: CloudSavedGame = {
    gameId: game.id,
    kind: game.mode === "invite" ? "friend" : "online",
    rated: true,
    opponentName: opp.displayName,
    opponentRating: opp.rating,
    opponentPhoto: opp.photoURL ?? null,
    white: game.white
      ? {
          uid: game.white.uid,
          name: game.white.displayName,
          photoURL: game.white.photoURL ?? null,
          rating: game.white.rating,
          isBot: false,
        }
      : undefined,
    black: game.black
      ? {
          uid: game.black.uid,
          name: game.black.displayName,
          photoURL: game.black.photoURL ?? null,
          rating: game.black.rating,
          isBot: false,
        }
      : undefined,
    playerColor: isWhite ? "w" : "b",
    score,
    result: game.result,
    resultReason: game.resultReason ?? undefined,
    ratingBefore: mySeatRating,
    ratingAfter,
    ratingDelta: delta,
    opening: op ? `${op.eco} ${op.name}` : undefined,
    openingEco: op?.eco,
    openingName: op?.name,
    tcKey: game.tcKey,
    category,
    movesCount: Math.ceil(uciArr.length / 2),
    plyCount: uciArr.length,
    durationSec,
    dateMs: Date.now(),
  };

  await saveDetailedGame(profile.uid, summary, {
    startFen: game.startFen,
    finalFen: replay.fen(),
    pgn: replay.pgn(),
    uciMoves: uciArr.join(" "),
    sanMoves: sanArr.join(" "),
  });
  await updatePresenceStatus(profile.uid, "idle");
  return delta;
}

export async function saveBotGameToCloud(uid: string, game: CloudSavedGame): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    await set(ref(fb.db, `userGames/${uid}/${game.gameId}`), game);
  } catch {
    // Offline fallback stays safely in IndexedDB.
  }
}

export async function listCloudGames(uid: string): Promise<CloudSavedGame[]> {
  const fb = getFirebaseClient();
  if (!fb) return [];
  try {
    const q = query(ref(fb.db, `userGames/${uid}`), orderByChild("dateMs"), limitToLast(60));
    const snap = await get(q);
    if (!snap.exists()) return [];
    const list: CloudSavedGame[] = [];
    snap.forEach((child) => {
      const val = child.val() as CloudSavedGame;
      if (val && val.gameId) list.push(val);
    });
    list.sort((a, b) => (b.dateMs ?? 0) - (a.dateMs ?? 0));
    return list;
  } catch {
    // Fallback un-indexed read in case RTDB `.indexOn: ["dateMs"]` isn't published yet.
    try {
      const snap = await get(ref(fb.db, `userGames/${uid}`));
      if (!snap.exists()) return [];
      const list: CloudSavedGame[] = [];
      snap.forEach((child) => {
        const val = child.val() as CloudSavedGame;
        if (val && val.gameId) list.push(val);
      });
      list.sort((a, b) => (b.dateMs ?? 0) - (a.dateMs ?? 0));
      return list.slice(0, 60);
    } catch {
      return [];
    }
  }
}

export async function deleteCloudGame(uid: string, gameId: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await remove(ref(fb.db, `userGames/${uid}/${gameId}`));
}

export async function fetchLeaderboard(category: RatingCategory): Promise<LeaderboardEntry[]> {
  const fb = getFirebaseClient();
  if (!fb) return [];
  try {
    const q = query(ref(fb.db, `leaderboard/${category}`), orderByChild("rating"), limitToLast(25));
    const snap = await get(q);
    if (!snap.exists()) return [];
    const rows: LeaderboardEntry[] = [];
    snap.forEach((child) => {
      rows.push({ uid: child.key!, ...(child.val() as Omit<LeaderboardEntry, "uid">) });
    });
    rows.sort((a, b) => b.rating - a.rating);
    return rows;
  } catch {
    return [];
  }
}

export function subscribeChat(
  gameId: string,
  cb: (messages: ChatMessage[]) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  const q = query(ref(fb.db, `chat/${gameId}`), limitToLast(80));
  return onValue(q, (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const msgs: ChatMessage[] = [];
    snap.forEach((child) => {
      msgs.push({ id: child.key!, ...(child.val() as Omit<ChatMessage, "id">) });
    });
    msgs.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
    cb(msgs);
  });
}

export async function sendChatMessage(
  gameId: string,
  profile: UserProfile,
  text: string
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  const trimmed = text.trim().slice(0, 240);
  if (!trimmed) return;
  const msgRef = push(ref(fb.db, `chat/${gameId}`));
  await set(msgRef, {
    uid: profile.uid,
    name: profile.displayName,
    text: trimmed,
    ts: serverTimestamp(),
  });
}
