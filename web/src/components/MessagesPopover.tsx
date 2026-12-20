"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Plus, Send } from "lucide-react";
import { OnlineChatTab } from "./OnlineChatTab";
import {
  dmThreadId,
  markDmThreadRead,
  sendDirectMessage,
  subscribeDmMessages,
} from "@/lib/socialService";
import { ChatMessage, DmInboxItem, FriendEntry, UserProfile } from "@/lib/onlineTypes";

export interface DmPeer {
  uid: string;
  displayName: string;
  handle: string;
  photoURL: string | null;
}

interface MessagesPopoverProps {
  profile: UserProfile | null;
  inbox: DmInboxItem[];
  friends: FriendEntry[];
  activeGameId: string | null;
  onlineChat: ChatMessage[];
  onSendGameChat: (text: string) => Promise<void>;
  initialPeer: DmPeer | null;
  onSignIn: () => Promise<void>;
  onClearInitialPeer: () => void;
  onClose: () => void;
}

function fmtShortDate(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function MessagesPopover({
  profile,
  inbox,
  friends,
  activeGameId,
  onlineChat,
  onSendGameChat,
  initialPeer,
  onSignIn,
  onClearInitialPeer,
  onClose,
}: MessagesPopoverProps) {
  const [tab, setTab] = useState<"messages" | "chat">("messages");
  const [activePeer, setActivePeer] = useState<DmPeer | null>(initialPeer);
  const [pickingFriend, setPickingFriend] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const threadId = profile && activePeer ? dmThreadId(profile.uid, activePeer.uid) : null;

  useEffect(() => {
    if (!profile || !threadId) {
      return;
    }
    void markDmThreadRead(profile.uid, threadId);
    return subscribeDmMessages(threadId, (list) => {
      setMessages(list);
      if (list.length > 0) void markDmThreadRead(profile.uid, threadId);
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 40);
    });
  }, [profile, threadId]);

  const handleClose = () => {
    onClearInitialPeer();
    onClose();
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activePeer || !draft.trim()) return;
    const text = draft;
    setSendError(null);
    setDraft("");
    try {
      await sendDirectMessage(profile, activePeer, text);
    } catch (err) {
      setDraft(text);
      setSendError(err instanceof Error ? err.message : "Could not send message.");
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Messages"
      className="anim-panel-reveal flex w-[316px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] shadow-2xl"
    >
      {/* Top Tabs */}
      <div className="flex items-center border-b border-[var(--border-hairline)] text-xs font-bold">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "messages"}
          onClick={() => setTab("messages")}
          className={`flex-1 py-2.5 transition-colors ${
            tab === "messages"
              ? "border-b-2 border-emerald-500 text-slate-950 dark:text-white"
              : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          Messages
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "chat"}
          onClick={() => setTab("chat")}
          className={`flex-1 py-2.5 transition-colors ${
            tab === "chat"
              ? "border-b-2 border-emerald-500 text-slate-950 dark:text-white"
              : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          Game Chat
        </button>
      </div>

      {!profile ? (
        <div className="space-y-3 p-5 text-center text-xs">
          <p className="text-slate-500 dark:text-slate-400">
            Sign in with Google to send direct messages to your friends.
          </p>
          <button
            type="button"
            onClick={() => {
              void onSignIn();
              handleClose();
            }}
            className="btn-tactile w-full rounded-xl bg-emerald-600 py-2 font-bold text-white hover:bg-emerald-500"
          >
            Sign in with Google
          </button>
        </div>
      ) : tab === "chat" ? (
        <div className="flex h-[340px] flex-col p-2.5">
          {activeGameId ? (
            <OnlineChatTab messages={onlineChat} myUid={profile.uid} onSend={onSendGameChat} />
          ) : (
            <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
              Start an online or friend match to chat inside the game room.
            </div>
          )}
        </div>
      ) : activePeer ? (
        /* Active DM Thread */
        <div className="flex h-[360px] flex-col">
          <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-2.5 py-2">
            <button
              type="button"
              aria-label="Back to inbox"
              onClick={() => {
                setActivePeer(null);
                setMessages([]);
                setSendError(null);
                onClearInitialPeer();
              }}
              className="btn-tactile rounded-lg p-1 hover:bg-[var(--surface-subtle)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-bold leading-tight">
                {activePeer.displayName}
              </div>
              <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                @{activePeer.handle}
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5 text-xs">
            {messages.length === 0 && (
              <p className="py-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
                Say hello to {activePeer.displayName}!
              </p>
            )}
            {messages.map((m) => {
              const mine = m.uid === profile.uid;
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[82%] rounded-xl px-2.5 py-1.5 leading-snug ${
                      mine
                        ? "bg-emerald-600 text-white"
                        : "bg-[var(--surface-subtle)] text-slate-800 dark:text-slate-100"
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          {sendError && (
            <p className="border-t border-rose-500/20 bg-rose-500/10 px-2.5 py-1 text-[10.5px] font-medium text-rose-700 dark:text-rose-300">
              {sendError}
            </p>
          )}
          <form
            onSubmit={(e) => void handleSend(e)}
            className="flex items-center gap-1.5 border-t border-[var(--border-hairline)] p-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a message..."
              maxLength={400}
              className="flex-1 rounded-xl bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs outline-none placeholder:text-slate-400"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!draft.trim()}
              className="btn-tactile rounded-xl bg-emerald-600 p-2 text-white disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      ) : pickingFriend ? (
        /* New Message Picker */
        <div className="flex max-h-[360px] flex-col">
          <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-2.5 py-2 text-xs font-bold">
            <button
              type="button"
              aria-label="Back to inbox"
              onClick={() => setPickingFriend(false)}
              className="btn-tactile rounded-lg p-1 hover:bg-[var(--surface-subtle)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <span>New Message</span>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {friends.length === 0 ? (
              <p className="px-3 py-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
                Add a friend first to start a direct conversation.
              </p>
            ) : (
              friends.map((f) => (
                <button
                  key={f.uid}
                  type="button"
                  onClick={() => {
                    setActivePeer({
                      uid: f.uid,
                      displayName: f.displayName,
                      handle: f.handle,
                      photoURL: f.photoURL,
                    });
                    setPickingFriend(false);
                  }}
                  className="btn-tactile flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-[var(--surface-subtle)]"
                >
                  {f.photoURL ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={f.photoURL}
                      alt=""
                      className="h-8 w-8 rounded-lg object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600/20 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {f.displayName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold">{f.displayName}</div>
                    <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      @{f.handle}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      ) : (
        /* Inbox Threads */
        <div className="flex max-h-[360px] flex-col">
          <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
            {inbox.length === 0 ? (
              <p className="px-4 py-8 text-center text-[11px] text-slate-500 dark:text-slate-400">
                No conversations yet. Start one with a friend below.
              </p>
            ) : (
              inbox.map((item) => (
                <button
                  key={item.threadId}
                  type="button"
                  onClick={() =>
                    setActivePeer({
                      uid: item.peerUid,
                      displayName: item.peerName,
                      handle: item.peerHandle,
                      photoURL: item.peerPhoto,
                    })
                  }
                  className="btn-tactile flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-[var(--surface-subtle)]"
                >
                  {item.peerPhoto ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.peerPhoto}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded-lg object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-600/20 text-xs font-bold text-sky-700 dark:text-sky-300">
                      {item.peerName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold">{item.peerName}</span>
                      <span className="shrink-0 font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                        {fmtShortDate(item.lastAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.lastText}
                      </span>
                      {item.unread > 0 && (
                        <span className="shrink-0 rounded-full bg-emerald-600 px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-bold text-white tabular-nums">
                          {item.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => setPickingFriend(true)}
            className="flex items-center gap-1.5 border-t border-[var(--border-hairline)] px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-[var(--surface-subtle)] dark:text-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            New Message
          </button>
        </div>
      )}
    </div>
  );
}
