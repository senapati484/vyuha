"use client";

import React, { useEffect, useRef } from "react";
import {
  Bell,
  Bot,
  GraduationCap,
  History,
  MessageSquare,
  Palette,
  Play,
  Settings,
  Swords,
  User as UserIcon,
  Users,
} from "lucide-react";
import { TOTAL_BOT_COUNT } from "./PlayBotsPanel";
import { FriendsPopover } from "./FriendsPopover";
import { DmPeer, MessagesPopover } from "./MessagesPopover";
import { NotificationsPopover } from "./NotificationsPopover";
import { QuickMenuPopover } from "./QuickMenuPopover";
import {
  ChallengeEntry,
  ChatMessage,
  DmInboxItem,
  FriendEntry,
  FriendRequestEntry,
  NotificationItem,
  SentFriendRequestEntry,
  UserProfile,
} from "@/lib/onlineTypes";

export type RailPopover = "friends" | "messages" | "notifications" | "settings" | null;

interface NavRailProps {
  engineReady: boolean;
  engineLoadMs: number | null;
  engineError: string | null;
  zenMode: boolean;
  dark: boolean;
  macInset?: boolean;
  profile: UserProfile | null;
  onlineCount: number;
  activeView: "board" | "profile";
  activeGameId: string | null;
  onlineChat: ChatMessage[];
  onSendGameChat: (text: string) => Promise<void>;
  openPopover: RailPopover;
  onSetPopover: (p: RailPopover) => void;
  dmPeer: DmPeer | null;
  onClearDmPeer: () => void;
  friends: FriendEntry[];
  friendRequests: FriendRequestEntry[];
  sentRequests: SentFriendRequestEntry[];
  inbox: DmInboxItem[];
  notifications: NotificationItem[];
  challenges: ChallengeEntry[];
  presenceMap: Record<string, boolean>;
  onSignIn: () => Promise<void>;
  onSignOut: () => void;
  onPlayHub: () => void;
  onOnline: () => void;
  onBots: () => void;
  onCoach: () => void;
  onHistory: () => void;
  onProfile: () => void;
  onViewProfile: (uid: string) => void;
  onCustomize: () => void;
  onToggleZen: () => void;
  onToggleDark: () => void;
  onShowShortcuts: () => void;
  onChallengeFriend: (friendUid: string) => void;
  onMessageFriend: (friend: FriendEntry) => void;
  onAcceptChallenge: (inviteCode: string, challengeId?: string, notifId?: string) => void;
  onDeclineChallenge: (challenge: ChallengeEntry) => void;
}

export function NavRail({
  engineReady,
  engineLoadMs,
  engineError,
  zenMode,
  dark,
  macInset = false,
  profile,
  onlineCount,
  activeView,
  activeGameId,
  onlineChat,
  onSendGameChat,
  openPopover,
  onSetPopover,
  dmPeer,
  onClearDmPeer,
  friends,
  friendRequests,
  sentRequests,
  inbox,
  notifications,
  challenges,
  presenceMap,
  onSignIn,
  onSignOut,
  onPlayHub,
  onOnline,
  onBots,
  onCoach,
  onHistory,
  onProfile,
  onViewProfile,
  onCustomize,
  onToggleZen,
  onToggleDark,
  onShowShortcuts,
  onChallengeFriend,
  onMessageFriend,
  onAcceptChallenge,
  onDeclineChallenge,
}: NavRailProps) {
  const dockRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openPopover) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        dockRef.current?.contains(target) ||
        popoverRef.current?.contains(target) ||
        target.closest("[data-popover-trigger]")
      ) {
        return;
      }
      onClearDmPeer();
      onSetPopover(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClearDmPeer();
        onSetPopover(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openPopover, onSetPopover, onClearDmPeer]);

  const unreadDm = inbox.reduce((acc, item) => acc + (item.unread || 0), 0);
  const activeChallengeCodes = new Set(challenges.map((ch) => ch.inviteCode));
  const unreadNotif =
    notifications.filter(
      (n) =>
        !n.read &&
        !(n.type === "challenge" && n.inviteCode && activeChallengeCodes.has(n.inviteCode))
    ).length + challenges.length;

  const items = [
    {
      label: "Play",
      Icon: Play,
      onClick: onPlayHub,
      badge: null as string | null,
      active: activeView === "board",
    },
    {
      label: "Online",
      Icon: Swords,
      onClick: onOnline,
      badge: onlineCount > 0 ? String(onlineCount) : null,
      active: false,
    },
    { label: "Bots", Icon: Bot, onClick: onBots, badge: String(TOTAL_BOT_COUNT), active: false },
    { label: "Coach", Icon: GraduationCap, onClick: onCoach, badge: null, active: false },
    { label: "History", Icon: History, onClick: onHistory, badge: null, active: false },
    {
      label: "Profile",
      Icon: UserIcon,
      onClick: onProfile,
      badge: null,
      active: activeView === "profile",
    },
    { label: "Customize", Icon: Palette, onClick: onCustomize, badge: null, active: false },
  ];

  const togglePopover = (p: Exclude<RailPopover, null>) => {
    onSetPopover(openPopover === p ? null : p);
  };

  const utilityBtns: Array<{
    id: Exclude<RailPopover, null>;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge: number;
  }> = [
    { id: "friends", label: "Friends", Icon: Users, badge: friendRequests.length },
    { id: "messages", label: "Messages", Icon: MessageSquare, badge: unreadDm },
    { id: "notifications", label: "Notifications", Icon: Bell, badge: unreadNotif },
    { id: "settings", label: "Quick settings", Icon: Settings, badge: 0 },
  ];

  return (
    <>
      <aside
        aria-label="Primary navigation"
        className={`sticky top-0 hidden h-[100dvh] w-[176px] shrink-0 flex-col justify-between border-r border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-3 pb-4 backdrop-blur-md lg:flex ${
          macInset ? "pt-10" : "pt-4"
        }`}
      >
        {macInset && (
          <div
            data-tauri-drag-region
            className="absolute inset-x-0 top-0 h-8 cursor-default select-none"
            aria-hidden="true"
          />
        )}
        <div className="space-y-5">
          {/* Brand Emblem */}
          <button
            type="button"
            onClick={onPlayHub}
            className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-opacity hover:opacity-85"
          >
            <span
              className="font-mark text-[30px] leading-none text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            >
              व्यूह
            </span>
            <div className="min-w-0">
              <div className="text-base font-bold leading-none tracking-[-0.025em]">Vyuha</div>
              <div className="mt-1 truncate font-mono text-[10px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {engineError ? "error" : engineReady ? `${engineLoadMs}ms` : "loading"}
              </div>
            </div>
          </button>

          {/* Nav Links */}
          <nav className="space-y-0.5">
            {items.map(({ label, Icon, onClick, badge, active }) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                className={`btn-tactile relative flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[var(--surface-subtle)] text-slate-950 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-[var(--accent-jade)] dark:text-white"
                    : "text-slate-700 hover:bg-[var(--surface-subtle)] hover:text-slate-950 dark:text-slate-200 dark:hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 ${
                      active
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  />
                  <span>{label}</span>
                </span>
                {badge && (
                  <span className="rounded-md bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                    {badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        {/* Bottom Profile + 4-Icon Utility Dock */}
        <div ref={dockRef} className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
          <button
            type="button"
            onClick={onProfile}
            className="btn-tactile flex w-full items-center gap-2 rounded-xl bg-[var(--surface-subtle)]/75 px-2 py-2 text-left hover:bg-[var(--surface-subtle)]"
          >
            {profile?.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.photoURL}
                alt=""
                className="h-7 w-7 shrink-0 rounded-lg object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white ${
                  profile ? "bg-[var(--accent-jade-solid)]" : "bg-slate-600"
                }`}
              >
                {profile ? (
                  profile.displayName.slice(0, 1).toUpperCase()
                ) : (
                  <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11.5px] font-bold leading-tight">
                {profile ? profile.displayName.split(" ")[0] : "Sign in"}
              </div>
              <div className="truncate font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                {profile ? `Rapid ${profile.ratings.rapid}` : "Google sync"}
              </div>
            </div>
          </button>

          <div className="grid grid-cols-4 gap-1">
            {utilityBtns.map(({ id, label, Icon, badge }) => {
              const active = openPopover === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-expanded={active}
                  onClick={() => togglePopover(id)}
                  className="instrument-circle relative flex h-8 items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <Icon className="h-4 w-4" />
                  {badge > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent-jade-solid)] px-1 font-mono text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-[var(--surface-panel)]">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Anchored Popover Layer beside the Left Rail (above bottom nav on mobile) */}
      {openPopover && (
        <div
          ref={popoverRef}
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 flex justify-center lg:inset-x-auto lg:bottom-3 lg:left-[184px] lg:block"
        >
          {openPopover === "friends" && (
            <FriendsPopover
              profile={profile}
              friends={friends}
              incoming={friendRequests}
              sent={sentRequests}
              presenceMap={presenceMap}
              onSignIn={onSignIn}
              onChallenge={onChallengeFriend}
              onMessage={(f) => onMessageFriend(f)}
              onViewProfile={onViewProfile}
              onSeeAllFriends={onProfile}
              onClose={() => onSetPopover(null)}
            />
          )}
          {openPopover === "messages" && (
            <MessagesPopover
              key={dmPeer?.uid ?? "inbox"}
              profile={profile}
              inbox={inbox}
              friends={friends}
              activeGameId={activeGameId}
              onlineChat={onlineChat}
              onSendGameChat={onSendGameChat}
              initialPeer={dmPeer}
              onSignIn={onSignIn}
              onClearInitialPeer={onClearDmPeer}
              onClose={() => onSetPopover(null)}
            />
          )}
          {openPopover === "notifications" && (
            <NotificationsPopover
              profile={profile}
              notifications={notifications}
              challenges={challenges}
              onSignIn={onSignIn}
              onAcceptChallenge={onAcceptChallenge}
              onDeclineChallenge={onDeclineChallenge}
              onOpenRequests={() => onSetPopover("friends")}
              onClose={() => onSetPopover(null)}
            />
          )}
          {openPopover === "settings" && (
            <QuickMenuPopover
              dark={dark}
              zenMode={zenMode}
              signedIn={Boolean(profile)}
              onCustomize={onCustomize}
              onToggleDark={onToggleDark}
              onToggleZen={onToggleZen}
              onShowShortcuts={onShowShortcuts}
              onSignOut={onSignOut}
              onClose={() => onSetPopover(null)}
            />
          )}
        </div>
      )}
    </>
  );
}
