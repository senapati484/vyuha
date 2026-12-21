"use client";

// Three original SVG chess piece sets crafted specifically for Vyuha (zero third-party art).
// GPL-3.0-or-later licensed. Sets:
//  - "chaturanga": sculpted & smoothly shaded classic-modern Vyuha pieces
//  - "ivory": ultra-crisp flat studio silhouettes
//  - "gilded": warm brass & obsidian metallic sheen

import React, { useId } from "react";
import { PieceSetId } from "@/lib/preferences";

export type PieceCode =
  | "wp" | "wn" | "wb" | "wr" | "wq" | "wk"
  | "bp" | "bn" | "bb" | "br" | "bq" | "bk";

interface PieceProps {
  code: PieceCode;
  className?: string;
  /** Boosts black-piece silhouette contrast on dark UI strips. */
  onDark?: boolean;
  pieceSet?: PieceSetId;
}

const EXTERNAL_SVG_SETS = new Set<PieceSetId>([
  "chessnut",
  "meridian",
  "newspaper",
  "sahne",
  "fantasy",
  "spatial",
  "celtic",
  "livius",
  "rhosgfx",
  "skulls",
  "eyes",
  "prmi",
  "freak",
]);

export function ChessPiece({ code, className, onDark, pieceSet = "chaturanga" }: PieceProps) {
  const rawId = useId();
  const gid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const isWhite = code[0] === "w";
  const kind = code[1];

  if (EXTERNAL_SVG_SETS.has(pieceSet)) {
    const contrastClass =
      onDark && !isWhite ? " drop-shadow-[0_0_1.2px_rgba(226,232,240,0.85)]" : "";
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/pieces/${pieceSet}/${code}.svg`}
        alt=""
        draggable={false}
        className={`pointer-events-none select-none object-contain${contrastClass} ${className ?? ""}`}
      />
    );
  }

  // Palette per original set
  const palette = (() => {
    if (pieceSet === "ivory") {
      return isWhite
        ? {
            c1: "#fcfaf4",
            c2: "#f1ebdd",
            stroke: "#1e293b",
            sw: 3.4,
            accent: "#d1c7b2",
            detail: "#1e293b",
            sheen: 0,
          }
        : {
            c1: "#25303f",
            c2: "#18202b",
            stroke: onDark ? "#cbd5e1" : "#0b0f17",
            sw: 3.2,
            accent: "#4b607a",
            detail: "#e2e8f0",
            sheen: 0,
          };
    }
    if (pieceSet === "gilded") {
      return isWhite
        ? {
            c1: "#fff6df",
            c2: "#d8b46a",
            stroke: "#2d1f10",
            sw: 3.6,
            accent: "#a87e34",
            detail: "#3a2815",
            sheen: 0.42,
          }
        : {
            c1: "#47372a",
            c2: "#18130f",
            stroke: onDark ? "#d9b980" : "#0b0806",
            sw: 3.4,
            accent: "#b58b47",
            detail: "#f2d699",
            sheen: 0.28,
          };
    }
    // Default: "chaturanga" — sculpted & shaded
    return isWhite
      ? {
          c1: "#fffdf8",
          c2: "#dfd5c0",
          stroke: "#1b2533",
          sw: 3.5,
          accent: "#b5a688",
          detail: "#243244",
          sheen: 0.55,
        }
      : {
          c1: "#3c4f66",
          c2: "#121a24",
          stroke: onDark ? "#cbd5e1" : "#090e15",
          sw: 3.4,
          accent: "#6d88a8",
          detail: "#dce6f2",
          sheen: 0.34,
        };
  })();

  const fillRef = pieceSet === "ivory" ? palette.c1 : `url(#${gid}-grad)`;
  const rimStroke = isWhite ? "#ffffff" : "#94b4d8";

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      aria-hidden="true"
      shapeRendering="geometricPrecision"
    >
      {pieceSet !== "ivory" && (
        <defs>
          <linearGradient id={`${gid}-grad`} x1="20%" y1="10%" x2="88%" y2="92%">
            <stop offset="0%" stopColor={palette.c1} />
            <stop offset="56%" stopColor={palette.c1} />
            <stop offset="100%" stopColor={palette.c2} />
          </linearGradient>
        </defs>
      )}

      {kind === "p" && (
        <g stroke={palette.stroke} strokeWidth={palette.sw} strokeLinejoin="round" strokeLinecap="round">
          <ellipse cx="50" cy="84" rx="26" ry="5.5" fill={palette.c2} stroke="none" opacity="0.22" />
          <path d="M25 84h50l-4-11.5H29L25 84z" fill={fillRef} />
          <path d="M36 72.5c2.2-10.5 4-21 6-28.5h16c2 7.5 3.8 18 6 28.5H36z" fill={fillRef} />
          <rect x="33" y="40.5" width="34" height="5.5" rx="2.75" fill={fillRef} />
          <circle cx="50" cy="28" r="13.5" fill={fillRef} />
          {palette.sheen > 0 && (
            <path
              d="M42.5 23.5a7.5 7.5 0 0 1 8.5-4.5"
              fill="none"
              stroke={rimStroke}
              strokeWidth="3"
              opacity={palette.sheen}
            />
          )}
          <path d="M31 77.5h38" stroke={palette.accent} strokeWidth="2.4" opacity="0.7" />
        </g>
      )}

      {kind === "r" && (
        <g stroke={palette.stroke} strokeWidth={palette.sw} strokeLinejoin="round" strokeLinecap="round">
          <path d="M21 84h58l-4-11.5H25L21 84z" fill={fillRef} />
          <path d="M29 72.5l3.5-34h35L71 72.5H29z" fill={fillRef} />
          <path d="M23 38.5l3.5-19h10.5v8.5h7.5v-8.5h11v8.5H63v-8.5h10.5L77 38.5H23z" fill={fillRef} />
          <path d="M31 44h38M31 66.5h38" stroke={palette.accent} strokeWidth="2.6" opacity="0.75" />
          <path d="M44 66V54a6 6 0 0 1 12 0v12" fill={palette.detail} stroke="none" opacity="0.24" />
          {palette.sheen > 0 && (
            <path d="M36 42l-2 22" stroke={rimStroke} strokeWidth="2.8" opacity={palette.sheen * 0.85} />
          )}
        </g>
      )}

      {kind === "n" && (
        <g stroke={palette.stroke} strokeWidth={palette.sw} strokeLinejoin="round" strokeLinecap="round">
          <path d="M21 84h58l-4-11.5H25L21 84z" fill={fillRef} />
          <path
            d="M31 72.5c0-13.5 5-22.5 10.5-29l-7.5 3.2c-5 2-11-1-12-6.2l13.2-13c2.4-6 7.2-11 13.5-12.5l1.2-6.5 8.5 6.2c11.8 4 17.6 17.5 17.6 34.5 0 9.8-3 17.8-7 23.3H31z"
            fill={fillRef}
          />
          <circle cx="43.5" cy="29.5" r="2.7" fill={palette.detail} stroke="none" />
          <path d="M28.5 41.5l5-2.2" stroke={palette.detail} strokeWidth="2.6" />
          <path d="M55.5 23.5c9.8 7 13.5 21 11 40.5" fill="none" stroke={palette.accent} strokeWidth="3.2" opacity="0.85" />
          {palette.sheen > 0 && (
            <path d="M38 25c2.2-3 5-5.5 8.5-7" fill="none" stroke={rimStroke} strokeWidth="2.8" opacity={palette.sheen} />
          )}
          <path d="M30 77.5h40" stroke={palette.accent} strokeWidth="2.4" opacity="0.7" />
        </g>
      )}

      {kind === "b" && (
        <g stroke={palette.stroke} strokeWidth={palette.sw} strokeLinejoin="round" strokeLinecap="round">
          <path d="M23 84h54l-4.5-11.5h-45L23 84z" fill={fillRef} />
          <path
            d="M33.5 72.5c-3.2-10-4.2-20.5 0-31.5 3.2-9 9-16 16.5-22 7.5 6 13.3 13 16.5 22 4.2 11 3.2 21.5 0 31.5H33.5z"
            fill={fillRef}
          />
          <circle cx="50" cy="14" r="5" fill={fillRef} />
          <path d="M50 31v18M41 40h18" stroke={palette.detail} strokeWidth="3.2" opacity="0.78" />
          <path d="M34 62.5h32" stroke={palette.accent} strokeWidth="3" opacity="0.8" />
          {palette.sheen > 0 && (
            <path d="M40 48c-1-6 1-12 5-17.5" fill="none" stroke={rimStroke} strokeWidth="2.6" opacity={palette.sheen * 0.85} />
          )}
          <path d="M30 77.5h40" stroke={palette.accent} strokeWidth="2.4" opacity="0.7" />
        </g>
      )}

      {kind === "q" && (
        <g stroke={palette.stroke} strokeWidth={palette.sw} strokeLinejoin="round" strokeLinecap="round">
          <path d="M20 84h60l-4-11.5H24L20 84z" fill={fillRef} />
          <path
            d="M27.5 72.5L15 32l18.5 16.5L50 20.5l16.5 28L85 32 72.5 72.5h-45z"
            fill={fillRef}
          />
          <circle cx="14.5" cy="28" r="4.6" fill={fillRef} />
          <circle cx="50" cy="16.5" r="5.2" fill={fillRef} />
          <circle cx="85.5" cy="28" r="4.6" fill={fillRef} />
          <path d="M30 63.5h40" stroke={palette.accent} strokeWidth="3" opacity="0.82" />
          <path d="M35.5 55.5L50 49l14.5 6.5" fill="none" stroke={palette.accent} strokeWidth="2.6" opacity="0.8" />
          <circle cx="50" cy="59.5" r="2.6" fill={palette.detail} stroke="none" opacity="0.4" />
          {palette.sheen > 0 && (
            <path d="M26 49l5 16" stroke={rimStroke} strokeWidth="2.4" opacity={palette.sheen * 0.75} />
          )}
        </g>
      )}

      {kind === "k" && (
        <g stroke={palette.stroke} strokeWidth={palette.sw} strokeLinejoin="round" strokeLinecap="round">
          <path d="M50 10.5v17M42 17.5h16" stroke={palette.stroke} strokeWidth="4.4" />
          <path d="M21 84h58l-4-11.5H25L21 84z" fill={fillRef} />
          <path
            d="M29.5 72.5l-6.8-23c-3.2-10.2 3.8-19 14-19 6 0 11 3.8 13.3 8.8 2.3-5 7.3-8.8 13.3-8.8 10.2 0 17.2 8.8 14 19l-6.8 23h-41z"
            fill={fillRef}
          />
          <path d="M50 39.5v27.5" stroke={palette.accent} strokeWidth="2.8" opacity="0.78" />
          <path d="M30 63.5h40" stroke={palette.accent} strokeWidth="3" opacity="0.82" />
          {palette.sheen > 0 && (
            <path d="M30 43c2.5-5 7-8 12.5-7" fill="none" stroke={rimStroke} strokeWidth="2.6" opacity={palette.sheen * 0.85} />
          )}
        </g>
      )}
    </svg>
  );
}
