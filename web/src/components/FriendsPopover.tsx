"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  MessageSquare,
  Search,
  Swords,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  acceptFriendRequest,
  cancelFriendRequest,
  declineFriendRequest,
  removeFriend,
  searchDirectoryUsers,
  sendFriendRequest,
} from "@/lib/socialService";
import {
  DirectoryUser,
  FriendEntry,
  FriendRequestEntry,
  SentFriendRequestEntry,
  UserProfile,
} from "@/lib/onlineTypes";

interface FriendsPopoverProps {
  profile: UserProfile | null;
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  sent: SentFriendRequestEntry[];
  presenceMap: Record<string, boolean>;
  onSignIn: () => Promise<void>;
  onChallenge: (friendUid: string) => void;
  onMessage: (friend: FriendEntry) => void;
  onViewProfile: (uid: string) => void;
  onSeeAllFriends: () => void;
  onClose: () => void;
}

function AvatarThumb({
  name,
  photoURL,
  online,
}: {
  name: string;
  photoURL: string | null;
  online?: boolean;
}) {
  return (
    <span className="relative shrink-0">
      {photoURL ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoURL}
          alt=""
          className="h-8 w-8 rounded-lg object-cover ring-1 ring-[var(--border-hairline)]"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600/20 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      {online && (
        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--surface-panel)]" />
      )}
    </span>
  );
}

export function FriendsPopover({
  profile,
  friends,
  incoming,
  sent,
  presenceMap,
  onSignIn,
  onChallenge,
  onMessage,
  onViewProfile,
  onSeeAllFriends,
  onClose,
}: FriendsPopoverProps) {
  const [tab, setTab] = useState<"friends" | "requests">("friends");
  const [query, setQuery] = useState("");
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [copiedKey, setCopiedKey] = useState<"handle" | "uid" | null>(null);

  const rawTrimmed = query.trim();
  const trimmed = rawTrimmed.toLowerCase();
  const handleNeedle = trimmed.replace(/^@+/, "");

  const showToast = (text: string, tone: "ok" | "err" = "ok") => {
    setFeedback({ text, tone });
    window.setTimeout(() => setFeedback((cur) => (cur?.text === text ? null : cur)), tone === "err" ? 4500 : 2400);
  };

  const copyId = async (kind: "handle" | "uid") => {
    if (!profile) return;
    const value = kind === "handle" ? `@${profile.handle}` : profile.uid;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      showToast(`Copied ${kind === "handle" ? value : "your User ID"}`);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      showToast("Could not copy to clipboard", "err");
    }
  };

  useEffect(() => {
    if (!profile || tab !== "friends" || rawTrimmed.length < 1) {
      queueMicrotask(() => {
        setSearching(false);
        setDirectory([]);
      });
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchDirectoryUsers(rawTrimmed, profile.uid)
        .then((res) => {
          if (alive) setDirectory(res);
        })
        .catch(() => {
          if (alive) showToast("Could not search players right now.", "err");
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 180);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [profile, tab, rawTrimmed]);

  const friendUids = new Set(friends.map((f) => f.uid));
  const sentUids = new Set(sent.map((s) => s.toUid));
  const incomingUids = new Set(incoming.map((r) => r.fromUid));

  const filteredFriends = trimmed
    ? friends.filter(
        (f) =>
          f.displayName.toLowerCase().includes(trimmed) ||
          f.handle.toLowerCase().includes(handleNeedle) ||
          f.uid.toLowerCase().includes(trimmed)
      )
    : friends;

  const discoverResults = trimmed
    ? directory.filter((u) => !friendUids.has(u.uid))
    : [];

  const handleSend = async (target: DirectoryUser) => {
    if (!profile) return;
    try {
      const outcome = await sendFriendRequest(profile, target);
      if (outcome === "accepted") showToast(`You and ${target.displayName} are now friends!`);
      else if (outcome === "already_friends") showToast(`Already friends with @${target.handle}`);
      else showToast(`Request sent to @${target.handle}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Could not send request.", "err");
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Friends"
      className="anim-panel-reveal flex w-[312px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] shadow-2xl"
    >
      {/* Tab Header */}
      <div
        role="tablist"
        aria-label="Friends sections"
        className="flex items-center border-b border-[var(--border-hairline)] text-xs font-bold"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "friends"}
          onClick={() => setTab("friends")}
          className={`flex-1 py-2.5 transition-colors ${
            tab === "friends"
              ? "border-b-2 border-emerald-500 text-slate-950 dark:text-white"
              : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          Friends{friends.length > 0 ? ` (${friends.length})` : ""}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "requests"}
          onClick={() => setTab("requests")}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 transition-colors ${
            tab === "requests"
              ? "border-b-2 border-emerald-500 text-slate-950 dark:text-white"
              : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          Requests
          {incoming.length > 0 && (
            <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 font-mono text-[9.5px] leading-none text-white tabular-nums">
              {incoming.length}
            </span>
          )}
        </button>
      </div>

      {!profile ? (
        <div className="space-y-3 p-5 text-center text-xs">
          <p className="text-slate-500 dark:text-slate-400">
            Sign in with Google to add friends, send challenges, and chat live.
          </p>
          <button
            type="button"
            onClick={() => {
              void onSignIn();
              onClose();
            }}
            className="btn-tactile w-full rounded-xl bg-emerald-600 py-2 font-bold text-white hover:bg-emerald-500"
          >
            Sign in with Google
          </button>
        </div>
      ) : tab === "friends" ? (
        <div className="flex max-h-[380px] flex-col">
          {/* Your Shareable ID Strip + Search Input */}
          <div className="space-y-2 p-2.5 pb-2">
            <div className="flex items-center justify-between gap-1.5 rounded-lg bg-emerald-500/8 px-2 py-1 text-[10px] ring-1 ring-inset ring-emerald-500/20">
              <span className="truncate font-mono font-semibold text-emerald-800 dark:text-emerald-300">
                @{profile.handle}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void copyId("handle")}
                  title="Copy @handle"
                  className="btn-tactile flex items-center gap-0.5 rounded px-1.5 py-0.5 font-semibold text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                >
                  {copiedKey === "handle" ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
                  ID
                </button>
                <button
                  type="button"
                  onClick={() => void copyId("uid")}
                  title={`Copy full UID: ${profile.uid}`}
                  className="btn-tactile flex items-center gap-0.5 rounded px-1.5 py-0.5 font-semibold text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                >
                  {copiedKey === "uid" ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
                  UID
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-[var(--surface-subtle)] px-2.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Name, @handle, or User ID…"
                className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {feedback && (
              <p
                className={`px-1 text-[10.5px] font-medium ${
                  feedback.tone === "err"
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {feedback.text}
              </p>
            )}
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-2">
            {filteredFriends.map((f) => (
              <div
                key={f.uid}
                className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-[var(--surface-subtle)]/70"
              >
                <button
                  type="button"
                  onClick={() => {
                    onViewProfile(f.uid);
                    onClose();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <AvatarThumb
                    name={f.displayName}
                    photoURL={f.photoURL}
                    online={Boolean(presenceMap[f.uid])}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold leading-tight">{f.displayName}</div>
                    <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      @{f.handle}
                    </div>
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title={`Challenge ${f.displayName}`}
                    aria-label={`Challenge ${f.displayName}`}
                    onClick={() => {
                      onChallenge(f.uid);
                      onClose();
                    }}
                    className="btn-tactile rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"
                  >
                    <Swords className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={`Message ${f.displayName}`}
                    aria-label={`Message ${f.displayName}`}
                    onClick={() => onMessage(f)}
                    className="btn-tactile rounded-lg p-1.5 text-sky-600 hover:bg-sky-500/15 dark:text-sky-400"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={`Remove ${f.displayName}`}
                    aria-label={`Remove ${f.displayName}`}
                    onClick={() => {
                      void removeFriend(profile.uid, f.uid).catch((e) =>
                        showToast(e instanceof Error ? e.message : "Could not remove friend.", "err")
                      );
                    }}
                    className="btn-tactile rounded-lg p-1.5 text-red-500/75 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}

            {filteredFriends.length === 0 && !trimmed && (
              <p className="px-3 py-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
                No friends yet. Type a player name or @handle above to find opponents.
              </p>
            )}

            {/* Global Player Discovery when searching */}
            {trimmed && (
              <div className="mt-2 border-t border-[var(--border-hairline)] pt-2">
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {searching ? "Searching players..." : "Add Players"}
                </div>
                {discoverResults.length === 0 && !searching && (
                  <p className="px-2 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                    No matching players found.
                  </p>
                )}
                {discoverResults.map((u) => {
                  const isSent = sentUids.has(u.uid);
                  const isIncoming = incomingUids.has(u.uid);
                  return (
                    <div
                      key={u.uid}
                      className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-[var(--surface-subtle)]/70"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onViewProfile(u.uid);
                          onClose();
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <AvatarThumb
                          name={u.displayName}
                          photoURL={u.photoURL}
                          online={Boolean(presenceMap[u.uid])}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold leading-tight">
                            {u.displayName}
                          </div>
                          <div className="truncate font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                            @{u.handle} · {u.rapid} · {u.uid.slice(0, 6)}
                          </div>
                        </div>
                      </button>
                      {isIncoming ? (
                        <button
                          type="button"
                          onClick={() => setTab("requests")}
                          className="btn-tactile rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white"
                        >
                          Respond
                        </button>
                      ) : isSent ? (
                        <span className="rounded-lg bg-[var(--surface-subtle)] px-2 py-1 font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          Sent
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Send friend request to ${u.displayName}`}
                          onClick={() => void handleSend(u)}
                          className="btn-tactile flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-600 hover:text-white dark:text-emerald-300"
                        >
                          <UserPlus className="h-3 w-3" />
                          Add
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onSeeAllFriends();
              onClose();
            }}
            className="border-t border-[var(--border-hairline)] px-3 py-2 text-left text-[11px] font-semibold text-slate-600 hover:bg-[var(--surface-subtle)] hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
          >
            See All Friends
          </button>
        </div>
      ) : (
        <div className="max-h-[380px] space-y-3 overflow-y-auto p-2.5">
          {/* Incoming Requests */}
          <div>
            <div className="px-1.5 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Incoming ({incoming.length})
            </div>
            {incoming.length === 0 ? (
              <p className="px-1.5 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                No pending friend requests.
              </p>
            ) : (
              <div className="space-y-1">
                {incoming.map((req) => (
                  <div
                    key={req.fromUid}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)]/55 px-2 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onViewProfile(req.fromUid);
                        onClose();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <AvatarThumb name={req.fromName} photoURL={req.fromPhoto} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold leading-tight">
                          {req.fromName}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          @{req.fromHandle}
                        </div>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Accept ${req.fromName}`}
                        onClick={() =>
                          void acceptFriendRequest(profile, req)
                            .then(() => showToast(`Added ${req.fromName}!`))
                            .catch((e) => showToast(e instanceof Error ? e.message : "Failed to accept.", "err"))
                        }
                        className="btn-tactile rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-500"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Decline ${req.fromName}`}
                        onClick={() =>
                          void declineFriendRequest(profile.uid, req.fromUid).catch((e) =>
                            showToast(e instanceof Error ? e.message : "Failed to decline.", "err")
                          )
                        }
                        className="btn-tactile rounded-lg bg-[var(--surface-subtle)] p-1.5 text-red-500/85 hover:bg-red-500/15 hover:text-red-600 dark:text-red-400/85 dark:hover:text-red-300"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sent Requests */}
          {sent.length > 0 && (
            <div className="border-t border-[var(--border-hairline)] pt-2">
              <div className="px-1.5 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Sent ({sent.length})
              </div>
              <div className="space-y-1">
                {sent.map((s) => (
                  <div
                    key={s.toUid}
                    className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <AvatarThumb name={s.toName} photoURL={s.toPhoto} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold leading-tight">{s.toName}</div>
                        <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          @{s.toHandle}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void cancelFriendRequest(profile.uid, s.toUid).catch((e) =>
                          showToast(e instanceof Error ? e.message : "Failed to cancel.", "err")
                        )
                      }
                      className="btn-tactile rounded-lg px-2 py-1 text-[10px] font-semibold text-red-500/85 hover:bg-red-500/10"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
