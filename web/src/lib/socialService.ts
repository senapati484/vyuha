"use client";

import {
  get,
  increment,
  limitToLast,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from "firebase/database";
import { getFirebaseClient } from "./firebase";
import { createInviteRoom } from "./onlineService";
import {
  ChallengeEntry,
  ChatMessage,
  DirectoryUser,
  DmInboxItem,
  FriendEntry,
  FriendRequestEntry,
  NotificationItem,
  SentFriendRequestEntry,
  UserProfile,
  categoryForTimeControl,
} from "./onlineTypes";

export function dmThreadId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join("_");
}

export async function syncUserDirectory(profile: UserProfile): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    await set(ref(fb.db, `userDirectory/${profile.uid}`), {
      displayName: profile.displayName,
      handle: profile.handle,
      photoURL: profile.photoURL ?? null,
      country: profile.country ?? "",
      rapid: profile.ratings.rapid,
      blitz: profile.ratings.blitz,
      bullet: profile.ratings.bullet,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient errors.
  }
}

function toDirectoryEntry(uid: string, profile: Omit<UserProfile, "uid">): DirectoryUser {
  return {
    uid,
    displayName: profile.displayName || "Player",
    handle: profile.handle || uid.slice(0, 8).toLowerCase(),
    photoURL: profile.photoURL ?? null,
    country: profile.country ?? "",
    rapid: profile.ratings?.rapid ?? 1200,
    blitz: profile.ratings?.blitz ?? 1200,
    bullet: profile.ratings?.bullet ?? 1200,
  };
}

function formatDbError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.toLowerCase().includes("permission_denied") || msg.toLowerCase().includes("permission denied")) {
    return "Database permission denied — publish database.rules.json in Firebase Console.";
  }
  return msg || fallback;
}

/**
 * Searches users by display name, @handle (with or without "@"), or exact/partial Firebase User ID (UID).
 * Performs O(1) direct lookups on `usernames/<handle>`, `userDirectory/<uid>`, and `users/<uid>`
 * before scanning `userDirectory` so any user in the database is discoverable regardless of total user count.
 */
export async function searchDirectoryUsers(
  rawQuery: string,
  excludeUid?: string
): Promise<DirectoryUser[]> {
  const fb = getFirebaseClient();
  if (!fb) return [];
  const rawTrimmed = rawQuery.trim();
  const qLower = rawTrimmed.toLowerCase();
  const qCleanHandle = qLower.replace(/^@+/, "");

  const byUid = new Map<string, DirectoryUser>();
  const add = (user: DirectoryUser | null) => {
    if (!user) return;
    if (excludeUid && user.uid === excludeUid) return;
    byUid.set(user.uid, user);
  };

  // 1. Direct O(1) lookup by exact Firebase User ID (case-sensitive key!)
  if (rawTrimmed.length >= 6 && /^[A-Za-z0-9_-]{6,128}$/.test(rawTrimmed)) {
    try {
      const dirSnap = await get(ref(fb.db, `userDirectory/${rawTrimmed}`));
      if (dirSnap.exists()) {
        add({ uid: rawTrimmed, ...(dirSnap.val() as Omit<DirectoryUser, "uid">) });
      } else {
        const userSnap = await get(ref(fb.db, `users/${rawTrimmed}`));
        if (userSnap.exists()) {
          add(toDirectoryEntry(rawTrimmed, userSnap.val() as Omit<UserProfile, "uid">));
        }
      }
    } catch {
      // Continue to handle + directory scan.
    }
  }

  // 2. Direct O(1) lookup by exact @handle in `usernames/<handle>`
  if (qCleanHandle.length >= 3 && /^[a-z0-9_]{3,24}$/.test(qCleanHandle)) {
    try {
      const mapSnap = await get(ref(fb.db, `usernames/${qCleanHandle}`));
      if (mapSnap.exists() && typeof mapSnap.val() === "string") {
        const mappedUid = mapSnap.val() as string;
        if (!byUid.has(mappedUid)) {
          const dirSnap = await get(ref(fb.db, `userDirectory/${mappedUid}`));
          if (dirSnap.exists()) {
            add({ uid: mappedUid, ...(dirSnap.val() as Omit<DirectoryUser, "uid">) });
          } else {
            const userSnap = await get(ref(fb.db, `users/${mappedUid}`));
            if (userSnap.exists()) {
              add(toDirectoryEntry(mappedUid, userSnap.val() as Omit<UserProfile, "uid">));
            }
          }
        }
      }
    } catch {
      // Continue to directory scan.
    }
  }

  // 3. Partial match scan across `userDirectory` using indexed `rapid` ordering
  try {
    const snap = await get(query(ref(fb.db, "userDirectory"), orderByChild("rapid"), limitToLast(120)));
    if (snap.exists()) {
      snap.forEach((child) => {
        const uid = child.key!;
        const val = child.val() as Omit<DirectoryUser, "uid">;
        if (!val || !val.displayName) return;
        const handleLower = (val.handle ?? "").toLowerCase();
        const nameLower = val.displayName.toLowerCase();
        const uidLower = uid.toLowerCase();
        if (
          !qCleanHandle ||
          handleLower.includes(qCleanHandle) ||
          nameLower.includes(qLower) ||
          nameLower.includes(qCleanHandle) ||
          uidLower.includes(qLower)
        ) {
          add({ uid, ...val });
        }
      });
    }
  } catch (err) {
    console.warn("[Vyuha RTDB] Directory read failed:", err);
  }

  const results = Array.from(byUid.values());
  results.sort((a, b) => {
    const aExact = a.uid === rawTrimmed || a.handle.toLowerCase() === qCleanHandle ? 1 : 0;
    const bExact = b.uid === rawTrimmed || b.handle.toLowerCase() === qCleanHandle ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    return b.rapid - a.rapid;
  });
  return results.slice(0, qCleanHandle ? 25 : 60);
}

export async function fetchPublicProfile(uid: string): Promise<UserProfile | null> {
  const fb = getFirebaseClient();
  if (!fb) return null;
  try {
    const snap = await get(ref(fb.db, `users/${uid}`));
    if (!snap.exists()) return null;
    return { uid, ...(snap.val() as Omit<UserProfile, "uid">) };
  } catch {
    return null;
  }
}

export async function updateMyProfile(
  profile: UserProfile,
  patch: { displayName: string; handle: string; bio: string; country: string }
): Promise<UserProfile> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase not configured.");
  const cleanHandle = patch.handle.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  if (cleanHandle.length < 3 || cleanHandle.length > 24) {
    throw new Error("Handle must be 3–24 characters (letters, numbers, _).");
  }
  const cleanName = patch.displayName.trim().slice(0, 40);
  if (!cleanName) throw new Error("Display name is required.");

  const cleanBio = patch.bio.trim().slice(0, 160);
  const cleanCountry = patch.country.trim().toUpperCase().slice(0, 2);

  const rootPatch: Record<string, unknown> = {
    [`users/${profile.uid}/displayName`]: cleanName,
    [`users/${profile.uid}/handle`]: cleanHandle,
    [`users/${profile.uid}/bio`]: cleanBio,
    [`users/${profile.uid}/country`]: cleanCountry,
    [`users/${profile.uid}/lastSeen`]: serverTimestamp(),
  };
  if (cleanHandle !== profile.handle) {
    const taken = await get(ref(fb.db, `usernames/${cleanHandle}`));
    if (taken.exists() && taken.val() !== profile.uid) {
      throw new Error(`@${cleanHandle} is already taken.`);
    }
    rootPatch[`usernames/${cleanHandle}`] = profile.uid;
    if (profile.handle) {
      rootPatch[`usernames/${profile.handle}`] = null;
    }
  }

  // Single atomic multi-path write prevents losing the old handle if the profile update fails.
  await update(ref(fb.db), rootPatch);

  const next: UserProfile = {
    ...profile,
    displayName: cleanName,
    handle: cleanHandle,
    bio: cleanBio,
    country: cleanCountry,
  };
  await syncUserDirectory(next);
  return next;
}

// ---------- Friends & Requests ----------

export function subscribeFriends(
  uid: string,
  cb: (friends: FriendEntry[]) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, `friends/${uid}`), (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const list: FriendEntry[] = [];
    snap.forEach((child) => {
      list.push(child.val() as FriendEntry);
    });
    list.sort((a, b) => a.displayName.localeCompare(b.displayName));
    cb(list);
  });
}

export function subscribeFriendRequests(
  uid: string,
  cb: (incoming: FriendRequestEntry[]) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, `friendRequests/${uid}`), (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const list: FriendRequestEntry[] = [];
    snap.forEach((child) => {
      list.push(child.val() as FriendRequestEntry);
    });
    list.sort((a, b) => b.createdAt - a.createdAt);
    cb(list);
  });
}

export function subscribeSentRequests(
  uid: string,
  cb: (sent: SentFriendRequestEntry[]) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, `friendRequestsSent/${uid}`), (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const list: SentFriendRequestEntry[] = [];
    snap.forEach((child) => {
      list.push(child.val() as SentFriendRequestEntry);
    });
    list.sort((a, b) => b.createdAt - a.createdAt);
    cb(list);
  });
}

export async function sendFriendRequest(
  me: UserProfile,
  target: DirectoryUser
): Promise<"sent" | "accepted" | "already_friends"> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase not configured.");
  if (me.uid === target.uid) throw new Error("You cannot add yourself.");

  // Check current relationship state so requests never duplicate or invert.
  const [alreadyFriendSnap, reverseReqSnap, sentReqSnap] = await Promise.all([
    get(ref(fb.db, `friends/${me.uid}/${target.uid}`)),
    get(ref(fb.db, `friendRequests/${me.uid}/${target.uid}`)),
    get(ref(fb.db, `friendRequestsSent/${me.uid}/${target.uid}`)),
  ]);
  if (alreadyFriendSnap.exists()) return "already_friends";
  if (sentReqSnap.exists()) return "sent";

  // If the other player already sent us a request, accept it atomically!
  if (reverseReqSnap.exists()) {
    await acceptFriendRequest(me, reverseReqSnap.val() as FriendRequestEntry);
    return "accepted";
  }

  const notifKey = push(ref(fb.db, `notifications/${target.uid}`)).key!;
  const patch: Record<string, unknown> = {
    [`friendRequests/${target.uid}/${me.uid}`]: {
      fromUid: me.uid,
      fromName: me.displayName,
      fromHandle: me.handle,
      fromPhoto: me.photoURL ?? null,
      status: "pending",
      createdAt: serverTimestamp(),
    },
    [`friendRequestsSent/${me.uid}/${target.uid}`]: {
      toUid: target.uid,
      toName: target.displayName,
      toHandle: target.handle,
      toPhoto: target.photoURL ?? null,
      createdAt: serverTimestamp(),
    },
    [`notifications/${target.uid}/${notifKey}`]: {
      type: "friend_request",
      fromUid: me.uid,
      fromName: me.displayName,
      fromPhoto: me.photoURL ?? null,
      text: `${me.displayName} (@${me.handle}) sent you a friend request.`,
      read: false,
      createdAt: serverTimestamp(),
    },
  };
  try {
    await update(ref(fb.db), patch);
    return "sent";
  } catch (err) {
    throw new Error(formatDbError(err, "Could not send friend request."));
  }
}

export async function cancelFriendRequest(myUid: string, toUid: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    await update(ref(fb.db), {
      [`friendRequests/${toUid}/${myUid}`]: null,
      [`friendRequestsSent/${myUid}/${toUid}`]: null,
    });
  } catch (err) {
    throw new Error(formatDbError(err, "Could not cancel request."));
  }
}

/**
 * Single atomic multi-path RTDB update — eliminates the race condition where deleting
 * `friendRequests/<me>/<from>` before writing `friends/<from>/<me>` failed security rules.
 */
export async function acceptFriendRequest(
  me: UserProfile,
  req: FriendRequestEntry
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase not configured.");
  const notifKey = push(ref(fb.db, `notifications/${req.fromUid}`)).key!;
  const patch: Record<string, unknown> = {
    [`friends/${me.uid}/${req.fromUid}`]: {
      uid: req.fromUid,
      handle: req.fromHandle,
      displayName: req.fromName,
      photoURL: req.fromPhoto ?? null,
      since: serverTimestamp(),
    },
    [`friends/${req.fromUid}/${me.uid}`]: {
      uid: me.uid,
      handle: me.handle,
      displayName: me.displayName,
      photoURL: me.photoURL ?? null,
      since: serverTimestamp(),
    },
    [`friendRequests/${me.uid}/${req.fromUid}`]: null,
    [`friendRequestsSent/${req.fromUid}/${me.uid}`]: null,
    [`notifications/${req.fromUid}/${notifKey}`]: {
      type: "friend_accepted",
      fromUid: me.uid,
      fromName: me.displayName,
      fromPhoto: me.photoURL ?? null,
      text: `You and ${me.displayName} are now friends!`,
      read: false,
      createdAt: serverTimestamp(),
    },
  };
  try {
    await update(ref(fb.db), patch);
  } catch (err) {
    throw new Error(formatDbError(err, "Could not accept friend request."));
  }
}

export async function declineFriendRequest(myUid: string, fromUid: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    await update(ref(fb.db), {
      [`friendRequests/${myUid}/${fromUid}`]: null,
      [`friendRequestsSent/${fromUid}/${myUid}`]: null,
    });
  } catch (err) {
    throw new Error(formatDbError(err, "Could not decline request."));
  }
}

export async function removeFriend(myUid: string, friendUid: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    await update(ref(fb.db), {
      [`friends/${myUid}/${friendUid}`]: null,
      [`friends/${friendUid}/${myUid}`]: null,
    });
  } catch (err) {
    throw new Error(formatDbError(err, "Could not remove friend."));
  }
}

// ---------- Direct Friend Challenges ----------

export async function challengeFriend(
  me: UserProfile,
  friendUid: string,
  baseSec = 300,
  incSec = 0
): Promise<{ gameId: string; code: string }> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase not configured.");
  if (me.uid === friendUid) throw new Error("You cannot challenge yourself.");
  const { gameId, code } = await createInviteRoom(me, baseSec, incSec, "random");
  const cat = categoryForTimeControl(baseSec, incSec);
  const chalRef = push(ref(fb.db, `challenges/${friendUid}`));
  await Promise.all([
    set(chalRef, {
      fromUid: me.uid,
      fromName: me.displayName,
      fromPhoto: me.photoURL ?? null,
      fromRating: me.ratings[cat],
      gameId,
      inviteCode: code,
      tcKey: `${baseSec}+${incSec}`,
      baseSec,
      incSec,
      status: "pending",
      createdAt: serverTimestamp(),
    }),
    pushNotification(friendUid, {
      type: "challenge",
      fromUid: me.uid,
      fromName: me.displayName,
      fromPhoto: me.photoURL ?? null,
      text: `${me.displayName} challenged you (${Math.round(baseSec / 60)}+${incSec}).`,
      gameId,
      inviteCode: code,
    }),
  ]);
  return { gameId, code };
}

const CHALLENGE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

async function isInviteOpen(code?: string | null, createdAt?: number): Promise<boolean | null> {
  if (!code) return false;
  if (createdAt && Date.now() - createdAt > CHALLENGE_MAX_AGE_MS) return false;
  const fb = getFirebaseClient();
  if (!fb) return null;
  try {
    const invSnap = await get(ref(fb.db, `invites/${code}`));
    if (!invSnap.exists()) return false;
    const inv = invSnap.val() as { status?: string; gameId?: string };
    if (inv.status !== "open") return false;
    if (inv.gameId) {
      const gameSnap = await get(ref(fb.db, `games/${inv.gameId}/status`));
      if (gameSnap.exists() && gameSnap.val() !== "waiting") return false;
    }
    return true;
  } catch {
    // Transient network/permission failure — do NOT delete live challenge cards!
    return null;
  }
}

/**
 * Single-use cleanup: atomically removes pending challenge entries AND matching
 * challenge notifications for a given invite code / IDs once accepted, declined, or expired.
 */
export async function dismissChallenge(
  myUid: string,
  inviteCode?: string | null,
  challengeId?: string | null,
  notifId?: string | null
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  const patch: Record<string, null> = {};
  if (challengeId) patch[`challenges/${myUid}/${challengeId}`] = null;
  if (notifId) patch[`notifications/${myUid}/${notifId}`] = null;

  if (inviteCode) {
    const [chalSnap, notifSnap] = await Promise.all([
      get(ref(fb.db, `challenges/${myUid}`)).catch(() => null),
      get(ref(fb.db, `notifications/${myUid}`)).catch(() => null),
    ]);
    if (chalSnap?.exists()) {
      chalSnap.forEach((child) => {
        const val = child.val() as Partial<ChallengeEntry>;
        if (val.inviteCode === inviteCode) {
          patch[`challenges/${myUid}/${child.key}`] = null;
        }
      });
    }
    if (notifSnap?.exists()) {
      notifSnap.forEach((child) => {
        const val = child.val() as Partial<NotificationItem>;
        if (val.type === "challenge" && val.inviteCode === inviteCode) {
          patch[`notifications/${myUid}/${child.key}`] = null;
        }
      });
    }
  }

  if (Object.keys(patch).length > 0) {
    await update(ref(fb.db), patch).catch(() => {});
  }
}

export async function declineChallenge(myUid: string, ch: ChallengeEntry): Promise<void> {
  await dismissChallenge(myUid, ch.inviteCode, ch.id);
}

export async function deleteNotification(myUid: string, notifId: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await remove(ref(fb.db, `notifications/${myUid}/${notifId}`)).catch(() => {});
}

export function subscribeIncomingChallenges(
  uid: string,
  cb: (list: ChallengeEntry[]) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  let reqSeq = 0;
  let disposed = false;
  const unsub = onValue(ref(fb.db, `challenges/${uid}`), (snap) => {
    const mySeq = ++reqSeq;
    if (!snap.exists()) {
      if (!disposed) cb([]);
      return;
    }
    const raw: ChallengeEntry[] = [];
    const staleIds: string[] = [];
    snap.forEach((child) => {
      const val = child.val() as Omit<ChallengeEntry, "id">;
      if (val.status === "pending") raw.push({ id: child.key!, ...val });
      else staleIds.push(child.key!);
    });
    void (async () => {
      const live: ChallengeEntry[] = [];
      const patch: Record<string, null> = {};
      for (const id of staleIds) patch[`challenges/${uid}/${id}`] = null;
      await Promise.all(
        raw.map(async (item) => {
          const ok = await isInviteOpen(item.inviteCode, item.createdAt);
          if (ok === false) patch[`challenges/${uid}/${item.id}`] = null;
          else live.push(item); // keep live when open OR on transient null error
        })
      );
      if (disposed || mySeq !== reqSeq) return;
      if (Object.keys(patch).length > 0) {
        void update(ref(fb.db), patch).catch(() => {});
      }
      live.sort((a, b) => b.createdAt - a.createdAt);
      cb(live);
    })();
  });
  return () => {
    disposed = true;
    reqSeq += 1;
    unsub();
  };
}

// ---------- Direct Messages ----------

export function subscribeInbox(uid: string, cb: (threads: DmInboxItem[]) => void): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(query(ref(fb.db, `userInbox/${uid}`), orderByChild("lastAt"), limitToLast(30)), (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const list: DmInboxItem[] = [];
    snap.forEach((child) => {
      list.push({ threadId: child.key!, ...(child.val() as Omit<DmInboxItem, "threadId">) });
    });
    list.sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
    cb(list);
  });
}

export function subscribeDmMessages(
  threadId: string,
  cb: (messages: ChatMessage[]) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(query(ref(fb.db, `dmMessages/${threadId}`), limitToLast(60)), (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const list: ChatMessage[] = [];
    snap.forEach((child) => {
      list.push({ id: child.key!, ...(child.val() as Omit<ChatMessage, "id">) });
    });
    list.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
    cb(list);
  });
}

export async function sendDirectMessage(
  me: UserProfile,
  peer: { uid: string; displayName: string; handle: string; photoURL: string | null },
  rawText: string
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase not configured.");
  const text = rawText.trim().slice(0, 400);
  if (!text) return;
  const threadId = dmThreadId(me.uid, peer.uid);
  const msgKey = push(ref(fb.db, `dmMessages/${threadId}`)).key!;

  // Single atomic multi-path write using `increment(1)` so we NEVER read the peer's private inbox!
  const patch: Record<string, unknown> = {
    [`dmThreads/${threadId}/members/${me.uid}`]: true,
    [`dmThreads/${threadId}/members/${peer.uid}`]: true,
    [`dmThreads/${threadId}/lastText`]: text,
    [`dmThreads/${threadId}/lastSenderUid`]: me.uid,
    [`dmThreads/${threadId}/lastAt`]: serverTimestamp(),
    [`dmMessages/${threadId}/${msgKey}`]: {
      uid: me.uid,
      name: me.displayName,
      text,
      ts: serverTimestamp(),
    },
    [`userInbox/${me.uid}/${threadId}`]: {
      peerUid: peer.uid,
      peerName: peer.displayName,
      peerHandle: peer.handle,
      peerPhoto: peer.photoURL ?? null,
      lastText: text,
      lastAt: serverTimestamp(),
      unread: 0,
    },
    [`userInbox/${peer.uid}/${threadId}/peerUid`]: me.uid,
    [`userInbox/${peer.uid}/${threadId}/peerName`]: me.displayName,
    [`userInbox/${peer.uid}/${threadId}/peerHandle`]: me.handle,
    [`userInbox/${peer.uid}/${threadId}/peerPhoto`]: me.photoURL ?? null,
    [`userInbox/${peer.uid}/${threadId}/lastText`]: text,
    [`userInbox/${peer.uid}/${threadId}/lastAt`]: serverTimestamp(),
    [`userInbox/${peer.uid}/${threadId}/unread`]: increment(1),
  };

  await update(ref(fb.db), patch);
}

export async function markDmThreadRead(myUid: string, threadId: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await update(ref(fb.db, `userInbox/${myUid}/${threadId}`), { unread: 0 }).catch(() => {});
}

// ---------- Notifications ----------

export async function pushNotification(
  toUid: string,
  payload: Omit<NotificationItem, "id" | "read" | "createdAt">
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  try {
    const clean: Record<string, unknown> = { ...payload, read: false, createdAt: serverTimestamp() };
    for (const k of Object.keys(clean)) {
      if (clean[k] === undefined) delete clean[k];
    }
    await set(push(ref(fb.db, `notifications/${toUid}`)), clean);
  } catch {
    // Non-fatal.
  }
}

export function subscribeNotifications(
  uid: string,
  cb: (list: NotificationItem[]) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  let reqSeq = 0;
  let disposed = false;
  const unsub = onValue(
    query(ref(fb.db, `notifications/${uid}`), orderByChild("createdAt"), limitToLast(35)),
    (snap) => {
      const mySeq = ++reqSeq;
      if (!snap.exists()) {
        if (!disposed) cb([]);
        return;
      }
      const raw: NotificationItem[] = [];
      snap.forEach((child) => {
        raw.push({ id: child.key!, ...(child.val() as Omit<NotificationItem, "id">) });
      });
      void (async () => {
        const live: NotificationItem[] = [];
        const patch: Record<string, null> = {};
        await Promise.all(
          raw.map(async (item) => {
            if (item.type === "challenge") {
              const ok = await isInviteOpen(item.inviteCode, item.createdAt);
              if (ok === false) {
                patch[`notifications/${uid}/${item.id}`] = null;
                return;
              }
            }
            live.push(item);
          })
        );
        if (disposed || mySeq !== reqSeq) return;
        if (Object.keys(patch).length > 0) {
          void update(ref(fb.db), patch).catch(() => {});
        }
        live.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        cb(live);
      })();
    }
  );
  return () => {
    disposed = true;
    reqSeq += 1;
    unsub();
  };
}

export async function markNotificationRead(myUid: string, notifId: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await update(ref(fb.db, `notifications/${myUid}/${notifId}`), { read: true }).catch(() => {});
}

export async function markAllNotificationsRead(
  myUid: string,
  notifs: NotificationItem[]
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  const patch: Record<string, boolean> = {};
  for (const n of notifs) {
    if (!n.read) patch[`${n.id}/read`] = true;
  }
  if (Object.keys(patch).length > 0) {
    await update(ref(fb.db, `notifications/${myUid}`), patch).catch(() => {});
  }
}

export async function saveCoachPrefs(
  uid: string,
  prefs: {
    coachId: string;
    level: "casual" | "balanced" | "challenging" | "legend";
    voiceEnabled: boolean;
    speechRate: number;
    voiceEngine?: "auto" | "neural" | "system";
    verbosity?: "every" | "key";
    pauseOnBlunder?: boolean;
    systemVoiceName?: string | null;
  }
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  const clean: Record<string, unknown> = { ...prefs };
  for (const k of Object.keys(clean)) {
    if (clean[k] === undefined) delete clean[k];
  }
  await set(ref(fb.db, `users/${uid}/coachPrefs`), clean).catch(() => {});
}

export function subscribePresenceMap(
  cb: (map: Record<string, boolean>) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, "presence"), (snap) => {
    const out: Record<string, boolean> = {};
    if (snap.exists()) {
      snap.forEach((child) => {
        out[child.key!] = child.val()?.online === true;
      });
    }
    cb(out);
  });
}
