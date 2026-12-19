"use client";

import React, { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { ChatMessage } from "@/lib/onlineTypes";

interface OnlineChatTabProps {
  messages: ChatMessage[];
  myUid: string;
  onSend: (text: string) => Promise<void>;
}

export function OnlineChatTab({ messages, myUid, onSend }: OnlineChatTabProps) {
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  const submit = async () => {
    const t = draft.trim();
    if (!t) return;
    setDraft("");
    await onSend(t);
  };

  return (
    <div className="flex flex-1 flex-col gap-2 overflow-hidden text-xs">
      <div
        ref={scrollRef}
        className="flex-1 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--border-hairline)] p-2"
      >
        {messages.length === 0 ? (
          <p className="py-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
            Say hello or good luck!
          </p>
        ) : (
          messages.map((m) => {
            const mine = m.uid === myUid;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                <span className="mb-0.5 text-[10px] font-medium opacity-60">{mine ? "You" : m.name}</span>
                <span
                  className={`max-w-[85%] rounded-xl px-2.5 py-1.5 leading-snug ${
                    mine
                      ? "bg-emerald-600 text-white"
                      : "bg-[var(--surface-subtle)] text-slate-800 dark:text-slate-100"
                  }`}
                >
                  {m.text}
                </span>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="flex gap-1.5"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, 240))}
          placeholder="Message opponent…"
          aria-label="Message opponent"
          className="min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-transparent px-2.5 py-1.5 text-xs"
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!draft.trim()}
          aria-label="Send message"
          className="btn-tactile rounded-xl bg-emerald-600 px-3 py-1.5 text-white hover:bg-emerald-500 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
