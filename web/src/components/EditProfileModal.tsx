"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { UserProfile } from "@/lib/onlineTypes";
import { updateMyProfile } from "@/lib/socialService";

interface EditProfileModalProps {
  open: boolean;
  profile: UserProfile;
  onSaved: (next: UserProfile) => void;
  onClose: () => void;
}

const COUNTRIES = [
  { code: "", label: "None" },
  { code: "IN", label: "India" },
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "DE", label: "Germany" },
  { code: "FR", label: "France" },
  { code: "CA", label: "Canada" },
  { code: "AU", label: "Australia" },
  { code: "JP", label: "Japan" },
  { code: "BR", label: "Brazil" },
  { code: "ES", label: "Spain" },
];

export function EditProfileModal({ open, profile, onSaved, onClose }: EditProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [country, setCountry] = useState(profile.country ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const updated = await updateMyProfile(profile, { displayName, handle, bio, country });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 backdrop-blur-[3px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit profile"
    >
      <form
        onSubmit={(e) => void submit(e)}
        className="anim-modal-in max-h-[calc(100dvh-1.5rem)] w-full max-w-md space-y-3.5 overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 text-xs shadow-[0_28px_70px_-20px_rgba(0,0,0,0.72)] sm:p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-[-0.02em]">Edit Profile</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="btn-tactile rounded-lg p-1.5 text-slate-500 hover:bg-[var(--surface-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="block space-y-1">
          <span className="font-semibold text-slate-600 dark:text-slate-300">Display Name</span>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value.slice(0, 40))}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 px-3 py-2 text-xs"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-semibold text-slate-600 dark:text-slate-300">Username (@handle)</span>
          <input
            value={handle}
            onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24))}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 px-3 py-2 font-mono text-xs"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-semibold text-slate-600 dark:text-slate-300">Status / Bio</span>
          <input
            value={bio}
            onChange={(e) => setBio(e.target.value.slice(0, 160))}
            placeholder="What are you working on in chess?"
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 px-3 py-2 text-xs"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-semibold text-slate-600 dark:text-slate-300">Country</span>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs"
          >
            {COUNTRIES.map((c) => (
              <option key={c.code || "none"} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        {error && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile flex-1 rounded-xl bg-[var(--surface-subtle)] py-2 font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-tactile flex-1 rounded-xl bg-emerald-600 py-2 font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save Profile"}
          </button>
        </div>
      </form>
    </div>
  );
}
