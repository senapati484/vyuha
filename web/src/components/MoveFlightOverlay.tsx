"use client";

import React, { useEffect, useRef } from "react";
import type { PieceCode } from "./pieces";

export interface FlightItem {
  key: number;
  pieceId: number;
  code: PieceCode;
  from: string;
  to: string;
  isKnight: boolean;
  isCapture: boolean;
  capturedSq?: string;
  capturedCode?: PieceCode;
  durationMs: number;
  holdMs: number;
}

interface MoveFlightOverlayProps {
  flights: FlightItem[];
  orientation: "w" | "b";
  renderPieceGlyph: (code: PieceCode, sizeClass: string) => React.ReactNode;
  onFlightLanded: (flightKey: number) => void;
  onFlightDone: (flightKey: number) => void;
}

function sqToCoords(sq: string, orientation: "w" | "b"): { col: number; row: number } {
  const f = sq.charCodeAt(0) - 97;
  const r = parseInt(sq[1], 10) - 1;
  if (orientation === "w") return { col: f, row: 7 - r };
  return { col: 7 - f, row: r };
}

function buildWaypoints(from: string, to: string, orientation: "w" | "b", isKnight: boolean) {
  const start = sqToCoords(from, orientation);
  const end = sqToCoords(to, orientation);
  const dx = end.col - start.col;
  const dy = end.row - start.row;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);

  if (isKnight && ((adx === 1 && ady === 2) || (adx === 2 && ady === 1))) {
    // Move along the long 2-square leg first, turn 90°, then finish the 1-square leg.
    const corner =
      adx > ady ? { col: end.col, row: start.row } : { col: start.col, row: end.row };
    return { start, corner, end };
  }
  return { start, corner: null as { col: number; row: number } | null, end };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Samples exact piece position along straight or rounded L-shaped knight path. */
function sampleFlightPos(
  start: { col: number; row: number },
  corner: { col: number; row: number } | null,
  end: { col: number; row: number },
  u: number
): { col: number; row: number } {
  const clamped = Math.max(0, Math.min(1, u));
  if (!corner) {
    return {
      col: start.col + (end.col - start.col) * clamped,
      row: start.row + (end.row - start.row) * clamped,
    };
  }
  // Smooth rounded L-path (long 2-square leg -> rounded 90° corner -> 1-square leg).
  const r = 0.34;
  const d1c = Math.sign(corner.col - start.col);
  const d1r = Math.sign(corner.row - start.row);
  const d2c = Math.sign(end.col - corner.col);
  const d2r = Math.sign(end.row - corner.row);
  const p1 = { col: corner.col - d1c * r, row: corner.row - d1r * r };
  const p2 = { col: corner.col + d2c * r, row: corner.row + d2r * r };

  const len1 = Math.hypot(p1.col - start.col, p1.row - start.row);
  const lenArc = 0.54;
  const len2 = Math.hypot(end.col - p2.col, end.row - p2.row);
  const total = len1 + lenArc + len2;
  const s = clamped * total;

  if (s <= len1) {
    const k = len1 > 0 ? s / len1 : 1;
    return {
      col: start.col + (p1.col - start.col) * k,
      row: start.row + (p1.row - start.row) * k,
    };
  }
  if (s <= len1 + lenArc) {
    const k = (s - len1) / lenArc;
    const inv = 1 - k;
    return {
      col: inv * inv * p1.col + 2 * inv * k * corner.col + k * k * p2.col,
      row: inv * inv * p1.row + 2 * inv * k * corner.row + k * k * p2.row,
    };
  }
  const k = len2 > 0 ? (s - len1 - lenArc) / len2 : 1;
  return {
    col: p2.col + (end.col - p2.col) * k,
    row: p2.row + (end.row - p2.row) * k,
  };
}

export function MoveFlightOverlay({
  flights,
  orientation,
  renderPieceGlyph,
  onFlightLanded,
  onFlightDone,
}: MoveFlightOverlayProps) {
  const pieceElsRef = useRef(new Map<number, HTMLDivElement>());
  const captureElsRef = useRef(new Map<number, HTMLDivElement>());
  // Keep bounded sets so long sessions never accumulate old flight keys.
  const landedSetRef = useRef(new Set<number>());
  const doneSetRef = useRef(new Set<number>());
  const flightsRef = useRef<FlightItem[]>(flights);
  const orientationRef = useRef(orientation);

  useEffect(() => {
    flightsRef.current = flights;
    orientationRef.current = orientation;
    const activeKeys = new Set(flights.map((f) => f.key));
    for (const k of landedSetRef.current) {
      if (!activeKeys.has(k)) landedSetRef.current.delete(k);
    }
    for (const k of doneSetRef.current) {
      if (!activeKeys.has(k)) doneSetRef.current.delete(k);
    }
  }, [flights, orientation]);

  const flightKeySig = flights.map((f) => f.key).join(",");

  useEffect(() => {
    const activeFlights = flightsRef.current;
    if (activeFlights.length === 0) return;

    let rafId = 0;
    const startMap = new Map<number, number>();
    const now0 = performance.now();
    for (const f of activeFlights) {
      startMap.set(f.key, now0);
    }

    const tick = (now: number) => {
      let anyRunning = false;
      const curOrient = orientationRef.current;

      for (const f of activeFlights) {
        if (doneSetRef.current.has(f.key)) continue;
        const t0 = startMap.get(f.key) ?? now;
        const elapsed = now - t0;

        const { start, corner, end } = buildWaypoints(f.from, f.to, curOrient, f.isKnight);
        const normMove = f.durationMs > 0 ? Math.min(1, elapsed / f.durationMs) : 1;

        // Smooth lift & glide along exact path (straight or rounded L-shape for knights) — no arrows!
        const u = easeInOutCubic(normMove);
        const pos = sampleFlightPos(start, corner, end, u);

        const liftSin = Math.sin(normMove * Math.PI);
        const peakScale = f.isKnight ? 0.2 : 0.1;
        const peakLiftPct = f.isKnight ? 14 : 6;
        const scale = normMove >= 1 ? 1 : 1 + liftSin * peakScale;
        const liftY = normMove >= 1 ? 0 : -liftSin * peakLiftPct;
        const shadowBlur = Math.round(3 + liftSin * (f.isKnight ? 15 : 10));
        const shadowY = Math.round(2 + liftSin * (f.isKnight ? 14 : 9));
        const shadowAlpha = (0.24 + liftSin * 0.26).toFixed(2);

        const pieceEl = pieceElsRef.current.get(f.key);
        if (pieceEl) {
          if (elapsed < f.durationMs) {
            pieceEl.style.opacity = "1";
            pieceEl.style.transform = `translate3d(${pos.col * 100}%, ${pos.row * 100 + liftY}%, 0) scale(${scale.toFixed(3)})`;
            pieceEl.style.filter = `drop-shadow(0 ${shadowY}px ${shadowBlur}px rgba(0,0,0,${shadowAlpha}))`;
          } else {
            pieceEl.style.opacity = "0";
          }
        }

        // Captured piece remains intact until attacker reaches ~74% of its move, then fades cleanly.
        const capEl = captureElsRef.current.get(f.key);
        if (capEl && f.capturedSq) {
          const capPos = sqToCoords(f.capturedSq, curOrient);
          if (normMove < 0.74) {
            capEl.style.opacity = "1";
            capEl.style.transform = `translate3d(${capPos.col * 100}%, ${capPos.row * 100}%, 0) scale(1)`;
          } else {
            const ct = Math.min(1, (normMove - 0.74) / 0.24);
            capEl.style.opacity = String(Math.max(0, 1 - ct));
            capEl.style.transform = `translate3d(${capPos.col * 100}%, ${capPos.row * 100}%, 0) scale(${(1 - ct * 0.22).toFixed(3)})`;
          }
        }

        if (elapsed >= f.durationMs) {
          if (!landedSetRef.current.has(f.key)) {
            landedSetRef.current.add(f.key);
            onFlightLanded(f.key);
          }
          if (!doneSetRef.current.has(f.key)) {
            doneSetRef.current.add(f.key);
            onFlightDone(f.key);
          }
        } else {
          anyRunning = true;
        }
      }

      if (anyRunning) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [flightKeySig, onFlightLanded, onFlightDone]);

  if (flights.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[60] overflow-visible"
    >
      {/* Delayed Captured Piece Layer */}
      {flights.map((f) => {
        if (!f.isCapture || !f.capturedSq || !f.capturedCode) return null;
        const capPos = sqToCoords(f.capturedSq, orientation);
        return (
          <div
            key={`cap-${f.key}`}
            ref={(el) => {
              if (el) captureElsRef.current.set(f.key, el);
              else captureElsRef.current.delete(f.key);
            }}
            className="absolute left-0 top-0 z-[58] flex h-[12.5%] w-[12.5%] items-center justify-center"
            style={{
              transform: `translate3d(${capPos.col * 100}%, ${capPos.row * 100}%, 0)`,
              willChange: "transform, opacity",
            }}
          >
            {renderPieceGlyph(f.capturedCode, "h-[88%] w-[88%]")}
          </div>
        );
      })}

      {/* Unclipped Top-Most Moving Piece Layer (no arrows or path lines) */}
      {flights.map((f) => {
        const start = sqToCoords(f.from, orientation);
        return (
          <div
            key={`fly-${f.key}`}
            ref={(el) => {
              if (el) pieceElsRef.current.set(f.key, el);
              else pieceElsRef.current.delete(f.key);
            }}
            className="absolute left-0 top-0 z-[62] flex h-[12.5%] w-[12.5%] items-center justify-center"
            style={{
              transform: `translate3d(${start.col * 100}%, ${start.row * 100}%, 0)`,
              filter: "drop-shadow(0 6px 8px rgba(0,0,0,0.34))",
              willChange: "transform, filter, opacity",
            }}
          >
            {renderPieceGlyph(f.code, "h-[90%] w-[90%]")}
          </div>
        );
      })}
    </div>
  );
}
