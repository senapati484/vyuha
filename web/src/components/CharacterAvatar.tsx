"use client";

// Original illustrated SVG character portraits for Vyuha's bots & coaches (zero external assets).

import React from "react";

interface CharacterAvatarProps {
  seed: string;
  accent: string;
  label?: string;
  skin?: string;
  hair?: string;
  outfit?: string;
  glasses?: boolean;
  beard?: boolean;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const SKINS = ["#e4b592", "#d6a076", "#c68b59", "#ae7248", "#8d5836"];
const HAIRS = ["#1d1924", "#2f221d", "#4a3326", "#111827", "#6b4f3a", "#cbd5e1"];

const GEMINI_AVATARS = new Set([
  "aarav",
  "acharya",
  "aditya",
  "aisha",
  "alekhine",
  "ananya",
  "arjun",
  "arya",
  "capablanca",
  "dev",
  "diya",
  "harsha",
  "isha",
  "ishaan",
  "kabir",
  "kartik",
  "kautilya",
  "kavya",
  "kiran",
  "lasker",
  "meera",
  "menchik",
  "mira",
  "morphy",
  "nandini",
  "neel",
  "nikhil",
  "nimzowitsch",
  "nina",
  "om",
  "pooja",
  "pratham",
  "prime",
  "raghav",
  "riya",
  "rohan",
  "rubinstein",
  "sana",
  "siddharth",
  "sneha",
  "steinitz",
  "tanvi",
  "tara",
  "varun",
  "veda",
  "vihaan",
  "vikram",
  "yash",
  "zara",
]);

function resolveAvatarKey(seed: string): string | null {
  const lower = seed.toLowerCase();
  if (GEMINI_AVATARS.has(lower)) return lower;
  const normalized = lower.replace(/^(coach|legend)_/, "").split("_")[0];
  return GEMINI_AVATARS.has(normalized) ? normalized : null;
}

export function CharacterAvatar({
  seed,
  accent,
  label,
  skin,
  hair,
  outfit,
  glasses,
  beard,
  size = "md",
  className = "",
}: CharacterAvatarProps) {
  const h = hashSeed(seed);
  const skinCol = skin ?? SKINS[h % SKINS.length];
  const hairCol = hair ?? HAIRS[(h >> 3) % HAIRS.length];
  const outfitCol = outfit ?? accent;
  const hasGlasses = glasses ?? (h % 4 === 0);
  const hasBeard = beard ?? (h % 5 === 1);
  const dims =
    size === "xl"
      ? "h-16 w-16"
      : size === "lg"
      ? "h-12 w-12"
      : size === "sm"
      ? "h-8 w-8"
      : size === "xs"
      ? "h-7 w-7"
      : "h-10 w-10";

  const lowerSeed = seed.toLowerCase();
  if (lowerSeed === "vyuha_custom" || lowerSeed === "vyuha") {
    const fontCls =
      size === "xl"
        ? "text-2xl"
        : size === "lg"
        ? "text-lg"
        : size === "sm" || size === "xs"
        ? "text-xs"
        : "text-[15px]";
    return (
      <div
        className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-sm ring-1 ring-inset ring-emerald-300/35 ${dims} ${className}`}
        style={{
          background: "linear-gradient(145deg, #0d7a5f 0%, #0b3b34 55%, #0c1420 100%)",
        }}
        title={label ?? "Vyuha"}
        aria-hidden="true"
      >
        <span className={`font-mark select-none leading-none text-white ${fontCls}`}>
          व्यूह
        </span>
      </div>
    );
  }

  const avatarKey = resolveAvatarKey(seed);
  if (avatarKey) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden rounded-xl shadow-sm ring-1 ring-inset ring-black/10 dark:ring-white/15 ${dims} ${className}`}
        title={label}
        aria-hidden="true"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/avatars/${avatarKey}.webp?v=${avatarKey === "steinitz" || avatarKey === "menchik" ? 3 : 2}`}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl ring-1 ring-inset ring-white/20 shadow-sm ${dims} ${className}`}
      style={{
        background: `radial-gradient(circle at 30% 20%, ${accent}ee, ${accent}99 68%, #0f172a 140%)`,
      }}
      title={label}
      aria-hidden="true"
    >
      <svg viewBox="0 0 80 80" className="h-full w-full">
        {/* Shoulders / Outfit */}
        <path
          d="M12 80c2-18 14-26 28-26s26 8 28 26H12z"
          fill={outfitCol}
          stroke="#0f172a"
          strokeWidth="1.5"
          strokeOpacity="0.22"
        />
        <path d="M32 54l8 12 8-12" fill="#f8fafc" opacity="0.22" />

        {/* Neck */}
        <rect x="33" y="45" width="14" height="12" rx="5" fill={skinCol} />

        {/* Hair back */}
        <circle cx="40" cy="33" r="19" fill={hairCol} />

        {/* Head */}
        <ellipse cx="40" cy="35" rx="15" ry="17" fill={skinCol} />

        {/* Hair cap */}
        <path
          d="M25 32c0-11 7-18 15-18s15 6 15 16c-5-6-11-7-17-6-5 1-10 3-13 8z"
          fill={hairCol}
        />

        {/* Optional beard */}
        {hasBeard && (
          <path
            d="M28 39c2 9 7 13 12 13s10-4 12-13c-3 3-7 4-12 4s-9-1-12-4z"
            fill={hairCol}
            opacity="0.88"
          />
        )}

        {/* Eyes */}
        <circle cx="34.5" cy="35" r="2" fill="#1e293b" />
        <circle cx="45.5" cy="35" r="2" fill="#1e293b" />
        <circle cx="35.1" cy="34.3" r="0.65" fill="#ffffff" />
        <circle cx="46.1" cy="34.3" r="0.65" fill="#ffffff" />

        {/* Glasses */}
        {hasGlasses && (
          <g fill="none" stroke="#1e293b" strokeWidth="1.7" opacity="0.85">
            <rect x="29.5" y="31" width="9.5" height="7.5" rx="2.5" />
            <rect x="41" y="31" width="9.5" height="7.5" rx="2.5" />
            <path d="M39 34.5h2" />
          </g>
        )}

        {/* Warm smile */}
        <path
          d="M35.5 42.5c2.5 2.5 6.5 2.5 9 0"
          fill="none"
          stroke={hasBeard ? "#f8fafc" : "#5c2d1f"}
          strokeWidth="1.7"
          strokeLinecap="round"
          opacity={hasBeard ? 0.85 : 0.72}
        />
      </svg>
    </div>
  );
}
