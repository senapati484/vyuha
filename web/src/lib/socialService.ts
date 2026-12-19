"use client";

import {
  get,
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

export async function searchDirectoryUsers(
  rawQuery: string,
  excludeUid?: string
): Promise<DirectoryUser[]> {
  const fb = getFirebaseClient();
  if (!fb) return [];
  const q = rawQuery.trim().toLowerCase();
  try {
    const snap = await get(query(ref(fb.db, "userDirectory"), limitToLast(60)));
    if (!snap.exists()) return [];
    const results: DirectoryUser[] = [];
    snap.forEach((child) => {
      const uid = child.key!;
      if (excludeUid && uid === excludeUid) return;
      const val = child.val() as Omit<DirectoryUser, "uid">;
      if (
        !q ||
        val.handle.toLowerCase().includes(q) ||
        val.displayName.toLowerCase().includes(q)
      ) {
        results.push({ uid, ...val });
      }
    });
    results.sort((a, b) => b.rapid - a.rapid);
    return results.slice(0, q ? 20 : 50);
  } catch {
    return [];
  }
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

  if (cleanHandle !== profile.handle) {
    const taken = await get(ref(fb.db, `usernames/${cleanHandle}`));
    if (taken.exists() && taken.val() !== profile.uid) {
      throw new Error(`@${cleanHandle} is already taken.`);
    }
    await set(ref(fb.db, `usernames/${cleanHandle}`), profile.uid);
    if (profile.handle) {
      await remove(ref(fb.db, `usernames/${profile.handle}`)).catch(() => {});
    }
  }

  const cleanBio = patch.bio.trim().slice(0, 160);
  const cleanCountry = patch.country.trim().toUpperCase().slice(0, 2);

  await update(ref(fb.db, `users/${profile.uid}`), {
    displayName: cleanName,
    handle: cleanHandle,
    bio: cleanBio,
    country: cleanCountry,
    lastSeen: serverTimestamp(),
  });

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
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) throw new Error("Firebase not configured.");
  if (me.uid === target.uid) throw new Error("You cannot add yourself.");

  await Promise.all([
    set(ref(fb.db, `friendRequests/${target.uid}/${me.uid}`), {
      fromUid: me.uid,
      fromName: me.displayName,
      fromHandle: me.handle,
      fromPhoto: me.photoURL ?? null,
      status: "pending",
      createdAt: serverTimestamp(),
    }),
    set(ref(fb.db, `friendRequestsSent/${me.uid}/${target.uid}`), {
      toUid: target.uid,
      toName: target.displayName,
      toHandle: target.handle,
      toPhoto: target.photoURL ?? null,
      createdAt: serverTimestamp(),
    }),
    pushNotification(target.uid, {
      type: "friend_request",
      fromUid: me.uid,
      fromName: me.displayName,
      fromPhoto: me.photoURL ?? null,
      text: `${me.displayName} (@${me.handle}) sent you a friend request.`,
    }),
  ]);
}

export async function cancelFriendRequest(myUid: string, toUid: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await Promise.all([
    remove(ref(fb.db, `friendRequests/${toUid}/${myUid}`)),
    remove(ref(fb.db, `friendRequestsSent/${myUid}/${toUid}`)),
  ]);
}

export async function acceptFriendRequest(
  me: UserProfile,
  req: FriendRequestEntry
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await Promise.all([
    set(ref(fb.db, `friends/${me.uid}/${req.fromUid}`), {
      uid: req.fromUid,
      handle: req.fromHandle,
      displayName: req.fromName,
      photoURL: req.fromPhoto ?? null,
      since: serverTimestamp(),
    }),
    set(ref(fb.db, `friends/${req.fromUid}/${me.uid}`), {
      uid: me.uid,
      handle: me.handle,
      displayName: me.displayName,
      photoURL: me.photoURL ?? null,
      since: serverTimestamp(),
    }),
    remove(ref(fb.db, `friendRequests/${me.uid}/${req.fromUid}`)),
    remove(ref(fb.db, `friendRequestsSent/${req.fromUid}/${me.uid}`)),
    pushNotification(req.fromUid, {
      type: "friend_accepted",
      fromUid: me.uid,
      fromName: me.displayName,
      fromPhoto: me.photoURL ?? null,
      text: `You and ${me.displayName} are now friends!`,
    }),
  ]);
}

export async function declineFriendRequest(myUid: string, fromUid: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await Promise.all([
    remove(ref(fb.db, `friendRequests/${myUid}/${fromUid}`)),
    remove(ref(fb.db, `friendRequestsSent/${fromUid}/${myUid}`)),
  ]);
}

export async function removeFriend(myUid: string, friendUid: string): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await Promise.all([
    remove(ref(fb.db, `friends/${myUid}/${friendUid}`)),
    remove(ref(fb.db, `friends/${friendUid}/${myUid}`)),
  ]);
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

export function subscribeIncomingChallenges(
  uid: string,
  cb: (list: ChallengeEntry[]) => void
): () => void {
  const fb = getFirebaseClient();
  if (!fb) return () => {};
  return onValue(ref(fb.db, `challenges/${uid}`), (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const items: ChallengeEntry[] = [];
    snap.forEach((child) => {
      const val = child.val() as Omit<ChallengeEntry, "id">;
      if (val.status === "pending") items.push({ id: child.key!, ...val });
    });
    items.sort((a, b) => b.createdAt - a.createdAt);
    cb(items);
  });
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
  if (!fb) return;
  const text = rawText.trim().slice(0, 400);
  if (!text) return;
  const threadId = dmThreadId(me.uid, peer.uid);
  const msgRef = push(ref(fb.db, `dmMessages/${threadId}`));
  const prevPeerSnap = await get(ref(fb.db, `userInbox/${peer.uid}/${threadId}/unread`));
  const nextUnread = Number(prevPeerSnap.val() ?? 0) + 1;

  await Promise.all([
    set(ref(fb.db, `dmThreads/${threadId}`), {
      members: { [me.uid]: true, [peer.uid]: true },
      lastText: text,
      lastSenderUid: me.uid,
      lastAt: serverTimestamp(),
    }),
    set(msgRef, {
      uid: me.uid,
      name: me.displayName,
      text,
      ts: serverTimestamp(),
    }),
    set(ref(fb.db, `userInbox/${me.uid}/${threadId}`), {
      peerUid: peer.uid,
      peerName: peer.displayName,
      peerHandle: peer.handle,
      peerPhoto: peer.photoURL ?? null,
      lastText: text,
      lastAt: serverTimestamp(),
      unread: 0,
    }),
    set(ref(fb.db, `userInbox/${peer.uid}/${threadId}`), {
      peerUid: me.uid,
      peerName: me.displayName,
      peerHandle: me.handle,
      peerPhoto: me.photoURL ?? null,
      lastText: text,
      lastAt: serverTimestamp(),
      unread: nextUnread,
    }),
  ]);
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
  return onValue(
    query(ref(fb.db, `notifications/${uid}`), orderByChild("createdAt"), limitToLast(35)),
    (snap) => {
      if (!snap.exists()) {
        cb([]);
        return;
      }
      const items: NotificationItem[] = [];
      snap.forEach((child) => {
        items.push({ id: child.key!, ...(child.val() as Omit<NotificationItem, "id">) });
      });
      items.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      cb(items);
    }
  );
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
  prefs: { coachId: string; level: "casual" | "balanced" | "challenging"; voiceEnabled: boolean; speechRate: number }
): Promise<void> {
  const fb = getFirebaseClient();
  if (!fb) return;
  await set(ref(fb.db, `users/${uid}/coachPrefs`), prefs).catch(() => {});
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
