"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, Link2, Loader2, Swords, Trophy, Users, X } from "lucide-react";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  createInviteRoom,
  fetchLeaderboard,
  joinInviteByCode,
  joinQuickMatch,
} from "@/lib/onlineService";
import { LeaderboardEntry, RatingCategory, UserProfile } from "@/lib/onlineTypes";

type LobbyTab = "quick" | "friend" | "leaders";

const ONLINE_TCS = [
  { label: "1+0", baseSec: 60, incSec: 0, cat: "Bullet" },
  { label: "3+2", baseSec: 180, incSec: 2, cat: "Blitz" },
  { label: "5+0", baseSec: 300, incSec: 0, cat: "Blitz" },
  { label: "10+0", baseSec: 600, incSec: 0, cat: "Rapid" },
  { label: "15+10", baseSec: 900, incSec: 10, cat: "Rapid" },
];

interface OnlineLobbyModalProps {
  open: boolean;
  initialTab?: LobbyTab;
  profile: UserProfile | null;
  onlineCount: number;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onEnterGame: (gameId: string) => void;
}

export function OnlineLobbyModal({
  open,
  initialTab = "quick",
  profile,
  onlineCount,
  onClose,
  onSignIn,
  onEnterGame,
}: OnlineLobbyModalProps) {
  const [wasOpen, setWasOpen] = useState(open);
  const [tab, setTab] = useState<LobbyTab>(initialTab);
  if (open && !wasOpen) {
    setWasOpen(true);
    setTab(initialTab);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }
  const [tcIdx, setTcIdx] = useState(2); // 5+0 default
  const [friendColor, setFriendColor] = useState<"w" | "b" | "random">("random");
  const [joinCode, setJoinCode] = useState("");
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [createdGameId, setCreatedGameId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [searching, setSearching] = useState(false);
  const cancelQueueRef = React.useRef<(() => Promise<void>) | null>(null);
  const openRef = React.useRef(open);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [leaderCat, setLeaderCat] = useState<RatingCategory>("rapid");
  const [leaders, setLeaders] = useState<LeaderboardEntry[]>([]);
  const [leadersLoading, setLeadersLoading] = useState(false);

  useEffect(() => {
    openRef.current = open;
    if (!open) {
      const cancel = cancelQueueRef.current;
      cancelQueueRef.current = null;
      if (cancel) void cancel();
      queueMicrotask(() => {
        setSearching(false);
        setCreatedCode(null);
        setCreatedGameId(null);
        setError(null);
      });
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const cancel = cancelQueueRef.current;
        cancelQueueRef.current = null;
        if (cancel) void cancel();
        setSearching(false);
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      const cancel = cancelQueueRef.current;
      cancelQueueRef.current = null;
      if (cancel) void cancel();
    };
  }, []);

  useEffect(() => {
    if (!open || tab !== "leaders" || !isFirebaseConfigured) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLeadersLoading(true);
    });
    void fetchLeaderboard(leaderCat)
      .then((rows) => {
        if (!active) return;
        setLeaders(rows);
        setLeadersLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLeadersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab, leaderCat]);

  const handleClose = async () => {
    const cancel = cancelQueueRef.current;
    cancelQueueRef.current = null;
    if (cancel) {
      await cancel();
      setSearching(false);
    }
    onClose();
  };

  if (!open) return null;

  const selTc = ONLINE_TCS[tcIdx];

  const handleStartQueue = async () => {
    if (!profile) return;
    setError(null);
    setSearching(true);
    try {
      const cancel = await joinQuickMatch(profile, selTc.baseSec, selTc.incSec, (gameId) => {
        cancelQueueRef.current = null;
        setSearching(false);
        onEnterGame(gameId);
      });
      if (!openRef.current) {
        // Modal closed while joining queue — immediately dequeue!
        await cancel();
        return;
      }
      cancelQueueRef.current = cancel;
    } catch (err) {
      setSearching(false);
      setError(err instanceof Error ? err.message : "Matchmaking failed");
    }
  };

  const handleCancelQueue = async () => {
    const cancel = cancelQueueRef.current;
    cancelQueueRef.current = null;
    if (cancel) await cancel();
    setSearching(false);
  };

  const handleCreateInvite = async () => {
    if (!profile) return;
    setError(null);
    setBusy(true);
    try {
      const { gameId, code } = await createInviteRoom(profile, selTc.baseSec, selTc.incSec, friendColor);
      setCreatedCode(code);
      setCreatedGameId(gameId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room");
    } finally {
      setBusy(false);
    }
  };

  const handleJoinCode = async () => {
    if (!profile) return;
    setError(null);
    setBusy(true);
    try {
      await handleCancelQueue();
      const gameId = await joinInviteByCode(profile, joinCode);
      setCreatedCode(null);
      setCreatedGameId(null);
      onEnterGame(gameId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room");
    } finally {
      setBusy(false);
    }
  };

  const copyShareUrl = async () => {
    if (!createdCode) return;
    const url = `${window.location.origin}/?game=${createdCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Clipboard unavailable — copy the 6-char code above.");
    }
  };

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) void handleClose();
      }}
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 backdrop-blur-[3px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Play Online"
    >
      <div className="anim-modal-in flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[500px] flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.7)] sm:max-h-[88dvh] sm:p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-[-0.02em]">Play Online</h2>
            {isFirebaseConfigured && (
              <span className="flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {onlineCount} online
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => void handleClose()}
            className="btn-tactile rounded-lg p-1.5 text-slate-500 hover:bg-[var(--surface-subtle)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Not configured state */}
        {!isFirebaseConfigured ? (
          <div className="mt-4 space-y-3 rounded-xl border border-dashed border-[var(--border-hairline)] p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Connect Firebase Realtime Database to go live
            </p>
            <ol className="list-decimal space-y-1.5 pl-4">
              <li>
                Enable <strong>Google</strong> under Firebase Console → Authentication → Sign-in method.
              </li>
              <li>
                Paste <code className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">database.rules.json</code> into{" "}
                <strong>Realtime Database → Rules</strong> and click Publish.
              </li>
              <li>
                Copy <code className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">.env.example</code> to{" "}
                <code className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">web/.env.local</code>, add your{" "}
                <strong>vyuha-fd566</strong> Web App config, and restart <code className="font-mono">npm run dev</code>.
              </li>
            </ol>
            <p className="text-[11px] opacity-75">
              See <code className="font-mono">docs/FIREBASE_RTDB_SCHEMA.md</code> for the full schema &amp; security notes.
            </p>
          </div>
        ) : !profile ? (
          <div className="mt-4 flex flex-col items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 px-5 py-8 text-center">
            <Swords className="h-7 w-7 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="text-sm font-bold">Sign in with Google to play online</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Track Bullet, Blitz &amp; Rapid ratings, challenge friends with invite links, and sync every game to the cloud.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="btn-tactile rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-[0_1px_2px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.18)] hover:bg-emerald-500"
            >
              Continue with Google
            </button>
          </div>
        ) : (
          <>
            {/* Lobby Tabs */}
            <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 text-xs font-semibold">
              {(
                [
                  { id: "quick", label: "Quick Match", Icon: Swords },
                  { id: "friend", label: "Friend", Icon: Users },
                  { id: "leaders", label: "Leaderboard", Icon: Trophy },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    setError(null);
                  }}
                  className={`btn-tactile flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition-colors ${
                    tab === id
                      ? "bg-[var(--surface-elevated)] text-slate-900 shadow-sm dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Quick Match */}
            {tab === "quick" && (
              <div className="mt-4 space-y-4">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Time control
                  </p>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 sm:grid-cols-5">
                    {ONLINE_TCS.map((preset, idx) => (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={searching}
                        onClick={() => setTcIdx(idx)}
                        className={`btn-tactile rounded-lg py-2 text-center transition-colors disabled:opacity-50 ${
                          tcIdx === idx
                            ? "bg-[var(--surface-elevated)] text-slate-900 shadow-sm dark:text-white"
                            : "text-slate-500 hover:text-slate-800 dark:text-slate-400"
                        }`}
                      >
                        <div className="font-mono text-xs font-bold tabular-nums">{preset.label}</div>
                        <div className="text-[9.5px] opacity-70">{preset.cat}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {searching ? (
                  <div className="flex flex-col items-center gap-3 rounded-xl bg-[var(--surface-subtle)] p-5 text-center">
                    <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
                    <div className="text-xs">
                      <p className="font-bold">Searching for {selTc.label} opponent…</p>
                      <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                        You&apos;ll be paired automatically the moment another player queues.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCancelQueue()}
                      className="btn-tactile rounded-lg bg-[var(--surface-elevated)] px-4 py-1.5 text-xs font-semibold ring-1 ring-[var(--border-hairline)]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStartQueue()}
                    className="btn-tactile w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-[0_1px_2px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.18)] hover:bg-emerald-500"
                  >
                    Find {selTc.label} Opponent
                  </button>
                )}
              </div>
            )}

            {/* Play a Friend */}
            {tab === "friend" && (
              <div className="mt-4 space-y-4 text-xs">
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 p-3.5 space-y-3">
                  <p className="font-bold">Create a private room</p>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1 sm:grid-cols-5">
                    {ONLINE_TCS.map((preset, idx) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setTcIdx(idx);
                          setCreatedCode(null);
                          setCreatedGameId(null);
                        }}
                        className={`btn-tactile rounded-md py-1 font-mono text-[11px] font-semibold ${
                          tcIdx === idx ? "bg-[var(--surface-elevated)] shadow-sm" : "opacity-70"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1">
                    {(["w", "random", "b"] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setFriendColor(c);
                          setCreatedCode(null);
                          setCreatedGameId(null);
                        }}
                        className={`btn-tactile rounded-md py-1 font-semibold ${
                          friendColor === c ? "bg-[var(--surface-elevated)] shadow-sm" : "opacity-70"
                        }`}
                      >
                        {c === "w" ? "White" : c === "b" ? "Black" : "Random"}
                      </button>
                    ))}
                  </div>

                  {createdCode && createdGameId ? (
                    <div className="space-y-2 rounded-lg bg-[var(--surface-elevated)] p-3 ring-1 ring-emerald-500/40">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Invite code</span>
                        <span className="font-mono text-base font-extrabold tracking-widest text-emerald-600 dark:text-emerald-400">
                          {createdCode}
                        </span>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void copyShareUrl()}
                          className="btn-tactile flex flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--surface-subtle)] py-1.5 font-semibold"
                        >
                          {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                          {copied ? "Copied link" : "Copy link"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const gid = createdGameId;
                            setCreatedCode(null);
                            setCreatedGameId(null);
                            void handleCancelQueue().then(() => onEnterGame(gid));
                          }}
                          className="btn-tactile flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 py-1.5 font-bold text-white"
                        >
                          <Link2 className="h-3.5 w-3.5" /> Enter room
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCreateInvite()}
                      className="btn-tactile w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {busy ? "Creating…" : "Create Invite Link"}
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                    placeholder="Enter 6-char code"
                    aria-label="Invite code"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-transparent px-3 py-2 font-mono text-sm font-bold uppercase tracking-widest"
                  />
                  <button
                    type="button"
                    disabled={busy || joinCode.trim().length < 6}
                    onClick={() => void handleJoinCode()}
                    className="btn-tactile rounded-xl bg-[var(--surface-elevated)] px-4 py-2 font-semibold ring-1 ring-[var(--border-hairline)] disabled:opacity-40"
                  >
                    Join
                  </button>
                </div>
              </div>
            )}

            {/* Leaderboard */}
            {tab === "leaders" && (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-subtle)] p-0.5 text-[11px] font-semibold">
                  {(["bullet", "blitz", "rapid"] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setLeaderCat(cat)}
                      className={`btn-tactile rounded-md py-1 capitalize ${
                        leaderCat === cat ? "bg-[var(--surface-elevated)] shadow-sm" : "opacity-65"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {leadersLoading ? (
                    <div className="py-8 text-center text-slate-500 dark:text-slate-400">Loading rankings…</div>
                  ) : leaders.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border-hairline)] py-8 text-center text-slate-500 dark:text-slate-400">
                      No ranked {leaderCat} games yet — be the first on the board!
                    </div>
                  ) : (
                    leaders.map((row, idx) => (
                      <div
                        key={row.uid}
                        className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)]/60 px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="w-5 font-mono text-[11px] font-bold text-slate-500 tabular-nums dark:text-slate-400">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-semibold">{row.displayName}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">{row.games}g</span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">{row.rating}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {error && (
              <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
