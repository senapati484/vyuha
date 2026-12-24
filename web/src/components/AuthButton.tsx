"use client";

import React, { useEffect, useRef, useState } from "react";
import { LogOut, User as UserIcon } from "lucide-react";
import { isFirebaseConfigured } from "@/lib/firebase";
import { UserProfile } from "@/lib/onlineTypes";

interface AuthButtonProps {
  profile: UserProfile | null;
  loading: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function AuthButton({ profile, loading, onSignIn, onSignOut }: AuthButtonProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!profile) {
    return (
      <div className="relative" ref={ref}>
        <button
          type="button"
          disabled={loading}
          onClick={async () => {
            setError(null);
            if (!isFirebaseConfigured) {
              setOpen((o) => !o);
              return;
            }
            try {
              await onSignIn();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Sign-in failed");
              setOpen(true);
            }
          }}
          className="btn-tactile flex items-center gap-1.5 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-[var(--border-hairline)] hover:bg-slate-200/80 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <UserIcon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{loading ? "Connecting…" : "Sign in"}</span>
        </button>

        {open && (
          <div className="anim-modal-in fixed right-3 top-14 z-50 w-72 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 text-xs shadow-[0_22px_50px_-16px_rgba(0,0,0,0.65)]">
            {!isFirebaseConfigured ? (
              <div className="space-y-1.5">
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  Firebase config needed
                </p>
                <p className="leading-relaxed text-slate-600 dark:text-slate-400">
                  Copy <code className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">.env.example</code> to{" "}
                  <code className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">web/.env.local</code>, add your{" "}
                  <span className="font-semibold">vyuha-fd566</span> Web App keys, and enable Google Sign-In.
                </p>
              </div>
            ) : (
              <p className="text-red-600 dark:text-red-400">{error ?? "Unable to sign in."}</p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label="Account menu"
        onClick={() => setOpen((o) => !o)}
        className="btn-tactile flex items-center gap-2 rounded-lg bg-[var(--surface-subtle)] py-1 pl-1 pr-2 text-xs font-semibold ring-1 ring-[var(--border-hairline)] hover:opacity-90"
      >
        {profile.photoURL ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={profile.photoURL}
            alt=""
            className="h-6 w-6 rounded-md object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent-jade-solid)] text-[10px] font-bold text-white">
            {profile.displayName.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="hidden max-w-[96px] truncate sm:inline">{profile.displayName.split(" ")[0]}</span>
        <span className="hidden font-mono text-[10px] text-emerald-700 tabular-nums md:inline dark:text-emerald-400">
          {profile.ratings.rapid}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="anim-modal-in fixed right-3 top-14 z-50 w-64 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 text-xs shadow-[0_22px_50px_-16px_rgba(0,0,0,0.65)]"
        >
          <div className="flex items-center gap-2.5">
            {profile.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.photoURL}
                alt=""
                className="h-9 w-9 rounded-xl object-cover ring-1 ring-white/15"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-jade-solid)] text-sm font-bold text-white">
                {profile.displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{profile.displayName}</p>
              <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                @{profile.handle}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
            {(
              [
                ["Bullet", profile.ratings.bullet],
                ["Blitz", profile.ratings.blitz],
                ["Rapid", profile.ratings.rapid],
              ] as const
            ).map(([label, val]) => (
              <div
                key={label}
                className="rounded-lg bg-[var(--surface-subtle)] py-1.5"
              >
                <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
                <div className="font-mono text-xs font-bold tabular-nums">{val}</div>
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-lg bg-[var(--surface-subtle)]/60 px-2.5 py-1.5 font-mono text-[10.5px] tabular-nums">
            <span className="text-emerald-700 dark:text-emerald-400">{profile.stats.wins}W</span>
            <span className="text-slate-500 dark:text-slate-400">{profile.stats.draws}D</span>
            <span className="text-red-600 dark:text-red-400">{profile.stats.losses}L</span>
          </div>

          <button
            type="button"
            onClick={async () => {
              setOpen(false);
              await onSignOut();
            }}
            className="btn-tactile mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--surface-subtle)] py-2 font-semibold text-slate-700 hover:bg-slate-200 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
