"use client";

// Original geometric Chaturanga-inspired SVG chess pieces crafted specifically for Vyuha.
// Zero third-party or chess.com artwork. MIT licensed.

import React from "react";

export type PieceCode =
  | "wp" | "wn" | "wb" | "wr" | "wq" | "wk"
  | "bp" | "bn" | "bb" | "br" | "bq" | "bk";

interface PieceProps {
  code: PieceCode;
  className?: string;
  /** Boosts black-piece silhouette contrast on dark UI strips. */
  onDark?: boolean;
}

export function ChessPiece({ code, className, onDark }: PieceProps) {
  const isWhite = code[0] === "w";
  const kind = code[1];
  const fill = isWhite ? "#fbf7ee" : "#1c2836";
  const stroke = isWhite ? "#1c2836" : onDark ? "#cbd5e1" : "#0b111a";
  const accent = isWhite ? "#d6cbb3" : "#56708d";
  const detail = isWhite ? "#1c2836" : "#e2ebf5";

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      aria-hidden="true"
      shapeRendering="geometricPrecision"
    >
      {kind === "p" && (
        <g stroke={stroke} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M26 84h48l-4-11H30l-4 11z" fill={fill} />
          <path d="M37 73c2-11 4-22 6-30h14c2 8 4 19 6 30H37z" fill={fill} />
          <path d="M34 45h32" stroke={accent} strokeWidth="3.5" />
          <circle cx="50" cy="29" r="13" fill={fill} />
          <path d="M44 25a6 6 0 0 1 8-4" fill="none" stroke={accent} strokeWidth="3" />
        </g>
      )}

      {kind === "r" && (
        <g stroke={stroke} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M22 84h56l-4-11H26l-4 11z" fill={fill} />
          <path d="M30 73l3-36h34l3 36H30z" fill={fill} />
          <path d="M24 37l4-18h10v8h7v-8h10v8h7v-8h10l4 18H24z" fill={fill} />
          <path d="M34 43h32M33 67h34" stroke={accent} strokeWidth="3" />
          <rect x="44" y="49" width="12" height="12" rx="2" fill={detail} stroke="none" opacity="0.22" />
        </g>
      )}

      {kind === "n" && (
        <g stroke={stroke} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M22 84h56l-4-11H26l-4 11z" fill={fill} />
          <path
            d="M32 73c0-13 5-22 10-29l-7 3c-5 2-11-1-12-6l13-13c2-6 7-11 13-13l1-6 8 6c11 4 17 17 17 34 0 10-3 18-7 24H32z"
            fill={fill}
          />
          <circle cx="43" cy="30" r="2.8" fill={detail} stroke="none" />
          <path d="M56 26c9 7 12 20 10 38" fill="none" stroke={accent} strokeWidth="3.5" />
          <path d="M29 41l5-2" stroke={detail} strokeWidth="2.8" />
        </g>
      )}

      {kind === "b" && (
        <g stroke={stroke} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M24 84h52l-5-11H29l-5 11z" fill={fill} />
          <path
            d="M34 73c-3-10-4-20 0-31 3-9 9-16 16-22 7 6 13 13 16 22 4 11 3 21 0 31H34z"
            fill={fill}
          />
          <circle cx="50" cy="14" r="5" fill={fill} />
          <path d="M40 31l15 15" stroke={detail} strokeWidth="3.5" />
          <path d="M35 62h30" stroke={accent} strokeWidth="3.5" />
        </g>
      )}

      {kind === "q" && (
        <g stroke={stroke} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M21 84h58l-4-11H25l-4 11z" fill={fill} />
          <path
            d="M28 73L16 32l18 17 16-28 16 28 18-17-12 41H28z"
            fill={fill}
          />
          <circle cx="15" cy="28" r="4.8" fill={fill} />
          <circle cx="50" cy="17" r="5.2" fill={fill} />
          <circle cx="85" cy="28" r="4.8" fill={fill} />
          <path d="M30 64h40" stroke={accent} strokeWidth="3.5" />
          <path d="M36 56l14-6 14 6" fill="none" stroke={accent} strokeWidth="2.8" />
        </g>
      )}

      {kind === "k" && (
        <g stroke={stroke} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M50 11v17M42 18h16" stroke={stroke} strokeWidth="4.5" />
          <path d="M22 84h56l-4-11H26l-4 11z" fill={fill} />
          <path
            d="M30 73l-7-23c-3-10 4-19 14-19 6 0 11 4 13 9 2-5 7-9 13-9 10 0 17 9 14 19l-7 23H30z"
            fill={fill}
          />
          <path d="M50 40v28" stroke={accent} strokeWidth="3.2" />
          <path d="M30 64h40" stroke={accent} strokeWidth="3.5" />
        </g>
      )}
    </svg>
  );
}
