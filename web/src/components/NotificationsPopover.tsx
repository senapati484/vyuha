"use client";

import React, { useState } from "react";
import { Bell, CheckCheck, Swords, UserCheck, UserPlus, X } from "lucide-react";
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/socialService";
import { ChallengeEntry, NotificationItem, UserProfile } from "@/lib/onlineTypes";

interface NotificationsPopoverProps {
  profile: UserProfile | null;
  notifications: NotificationItem[];
  challenges: ChallengeEntry[];
  onSignIn: () => Promise<void>;
  onAcceptChallenge: (inviteCode: string, challengeId?: string, notifId?: string) => void;
  onDeclineChallenge: (challenge: ChallengeEntry) => void;
  onOpenRequests: () => void;
  onClose: () => void;
}

function relTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

export function NotificationsPopover({
  profile,
  notifications,
  challenges,
  onSignIn,
  onAcceptChallenge,
  onDeclineChallenge,
  onOpenRequests,
  onClose,
}: NotificationsPopoverProps) {
  const [onlyUnread, setOnlyUnread] = useState(false);

  // Deduplicate challenge notifications already shown in the live pinned Challenges card above.
  const activeChallengeCodes = new Set(challenges.map((ch) => ch.inviteCode));
  const dedupedNotifications = notifications.filter(
    (n) => !(n.type === "challenge" && n.inviteCode && activeChallengeCodes.has(n.inviteCode))
  );

  const visible = onlyUnread
    ? dedupedNotifications.filter((n) => !n.read)
    : dedupedNotifications;
  const unreadCount = dedupedNotifications.filter((n) => !n.read).length;

  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="anim-panel-reveal flex w-[312px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3 py-2.5">
        <span className="text-xs font-bold">Notifications</span>
        {unreadCount > 0 && profile && (
          <button
            type="button"
            onClick={() => void markAllNotificationsRead(profile.uid, dedupedNotifications)}
            className="flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </button>
        )}
      </div>

      {!profile ? (
        <div className="space-y-3 p-5 text-center text-xs">
          <p className="text-slate-500 dark:text-slate-400">
            Sign in to receive friend requests, challenges, and game alerts.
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
      ) : (
        <>
          <div className="max-h-[340px] flex-1 overflow-y-auto p-2">
            {/* Active single-use pending challenges pinned at top */}
            {challenges.length > 0 && (
              <div className="mb-2 space-y-1.5">
                {challenges.slice(0, 3).map((ch) => (
                  <div
                    key={ch.id}
                    className="rounded-xl bg-emerald-500/10 p-2.5 ring-1 ring-inset ring-emerald-500/30"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Swords className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="truncate">{ch.fromName} challenged you</span>
                      </span>
                      <span className="shrink-0 font-mono text-[9.5px] font-normal text-slate-500 dark:text-slate-400">
                        {relTime(ch.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                      {Math.round(ch.baseSec / 60)}+{ch.incSec} · {ch.fromRating} · single-use invite
                    </p>
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onAcceptChallenge(ch.inviteCode, ch.id);
                          onClose();
                        }}
                        className="btn-tactile flex-1 rounded-lg bg-emerald-600 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-500"
                      >
                        Accept &amp; Play
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeclineChallenge(ch)}
                        className="btn-tactile rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-500/20 dark:text-rose-200"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {visible.length === 0 && challenges.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
                <Bell className="mb-2 h-9 w-9 text-slate-400/70" />
                <p className="text-xs font-bold">You&apos;re All Caught Up!</p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Friend requests, challenges, and match alerts will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {visible.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl px-2.5 py-2 text-xs transition-colors ${
                      n.read ? "opacity-75" : "bg-[var(--surface-subtle)]/75"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400">
                        {n.type === "friend_request" && <UserPlus className="h-3.5 w-3.5" />}
                        {n.type === "friend_accepted" && <UserCheck className="h-3.5 w-3.5" />}
                        {n.type === "challenge" && <Swords className="h-3.5 w-3.5" />}
                        {n.type === "dm" && <Bell className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="leading-snug text-slate-800 dark:text-slate-100">{n.text}</p>
                          <button
                            type="button"
                            aria-label="Dismiss notification"
                            onClick={() => void deleteNotification(profile.uid, n.id)}
                            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-black/5 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                            {relTime(n.createdAt)}
                          </span>
                          <div className="flex items-center gap-2">
                            {n.type === "challenge" && n.inviteCode && (
                              <button
                                type="button"
                                onClick={() => {
                                  onAcceptChallenge(n.inviteCode!, undefined, n.id);
                                  onClose();
                                }}
                                className="font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                              >
                                Accept &amp; Play
                              </button>
                            )}
                            {n.type === "friend_request" && (
                              <button
                                type="button"
                                onClick={() => {
                                  void markNotificationRead(profile.uid, n.id);
                                  onOpenRequests();
                                }}
                                className="font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                              >
                                View
                              </button>
                            )}
                            {!n.read && (
                              <button
                                type="button"
                                onClick={() => void markNotificationRead(profile.uid, n.id)}
                                className="text-[10px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                              >
                                Read
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-3 py-2 text-[11px]">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Only show unread
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={onlyUnread}
              aria-label="Only show unread notifications"
              onClick={() => setOnlyUnread((v) => !v)}
              className={`relative inline-flex h-4 w-8 items-center rounded-full transition-colors ${
                onlyUnread ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                  onlyUnread ? "translate-x-[18px]" : "translate-x-[2px]"
                }`}
              />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
