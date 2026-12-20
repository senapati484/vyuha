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
    return { start, corner, end, pts: [start, corner, end] };
  }
  return { start, corner: null as { col: number; row: number } | null, end, pts: [start, end] };
}

function buildStepDots(
  start: { col: number; row: number },
  corner: { col: number; row: number } | null,
  end: { col: number; row: number }
): Array<{ col: number; row: number; isCorner?: boolean }> {
  const dots: Array<{ col: number; row: number; isCorner?: boolean }> = [];
  const walk = (a: { col: number; row: number }, b: { col: number; row: number }, markEndAsCorner: boolean) => {
    const steps = Math.max(Math.abs(b.col - a.col), Math.abs(b.row - a.row));
    for (let i = 1; i <= steps; i++) {
      const col = a.col + Math.round(((b.col - a.col) * i) / steps);
      const row = a.row + Math.round(((b.row - a.row) * i) / steps);
      if (col === end.col && row === end.row) continue;
      if (col === start.col && row === start.row) continue;
      dots.push({ col, row, isCorner: markEndAsCorner && i === steps });
    }
  };
  if (corner) {
    walk(start, corner, true);
    walk(corner, end, false);
  } else {
    walk(start, end, false);
  }
  return dots;
}

function buildSvgPath(
  start: { col: number; row: number },
  corner: { col: number; row: number } | null,
  end: { col: number; row: number }
): string {
  const sx = start.col * 100 + 50;
  const sy = start.row * 100 + 50;
  const ex = end.col * 100 + 50;
  const ey = end.row * 100 + 50;
  if (!corner) {
    return `M ${sx} ${sy} L ${ex} ${ey}`;
  }
  const cx = corner.col * 100 + 50;
  const cy = corner.row * 100 + 50;
  const r = 34; // smooth rounded 90-degree bend inside the corner square
  const d1x = Math.sign(cx - sx);
  const d1y = Math.sign(cy - sy);
  const d2x = Math.sign(ex - cx);
  const d2y = Math.sign(ey - cy);
  const p1x = cx - d1x * r;
  const p1y = cy - d1y * r;
  const p2x = cx + d2x * r;
  const p2y = cy + d2y * r;
  return `M ${sx} ${sy} L ${p1x} ${p1y} Q ${cx} ${cy} ${p2x} ${p2y} L ${ex} ${ey}`;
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
  // L-path: 2-square leg -> rounded 90° corner -> 1-square leg (smooth uniform pacing)
  const r = 0.34;
  const d1c = Math.sign(corner.col - start.col);
  const d1r = Math.sign(corner.row - start.row);
  const d2c = Math.sign(end.col - corner.col);
  const d2r = Math.sign(end.row - corner.row);
  const p1 = { col: corner.col - d1c * r, row: corner.row - d1r * r };
  const p2 = { col: corner.col + d2c * r, row: corner.row + d2r * r };

  // Segment proportions: leg1 (~1.66), arc (~0.53), leg2 (~0.66), total (~2.85)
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
  const haloElsRef = useRef(new Map<number, SVGPathElement>());
  const lineElsRef = useRef(new Map<number, SVGPathElement>());
  const trailGroupElsRef = useRef(new Map<number, SVGGElement>());
  const captureElsRef = useRef(new Map<number, HTMLDivElement>());
  const landedSetRef = useRef(new Set<number>());
  const doneSetRef = useRef(new Set<number>());

  const flightsRef = useRef<FlightItem[]>(flights);
  useEffect(() => {
    flightsRef.current = flights;
  }, [flights]);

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

      for (const f of activeFlights) {
        if (doneSetRef.current.has(f.key)) continue;
        const t0 = startMap.get(f.key) ?? now;
        const elapsed = now - t0;
        const total = f.durationMs + f.holdMs;

        const { start, corner, end } = buildWaypoints(f.from, f.to, orientation, f.isKnight);
        const normMove = f.durationMs > 0 ? Math.min(1, elapsed / f.durationMs) : 1;

        // Phase 1 (0 -> 0.22): path ribbon draws cleanly ahead of the piece
        const drawProgress = Math.min(1, normMove / 0.24);
        const dashOff = String(1 - easeInOutCubic(drawProgress));
        const haloEl = haloElsRef.current.get(f.key);
        const lineEl = lineElsRef.current.get(f.key);
        if (haloEl) haloEl.style.strokeDashoffset = dashOff;
        if (lineEl) lineEl.style.strokeDashoffset = dashOff;

        // Trail opacity: bright during flight, softly fades out after landing
        const trailGroup = trailGroupElsRef.current.get(f.key);
        if (trailGroup) {
          if (elapsed <= f.durationMs) {
            trailGroup.style.opacity = "1";
          } else {
            const fade = f.holdMs > 0 ? 1 - Math.min(1, (elapsed - f.durationMs) / f.holdMs) : 0;
            trailGroup.style.opacity = String(fade);
          }
        }

        // Phase 2 (0.14 -> 0.88): piece lifts, rides the exact path on top of all pieces, lands
        const moveStart = 0.14;
        const moveEnd = 0.88;
        const rawU = (normMove - moveStart) / (moveEnd - moveStart);
        const u = easeInOutCubic(Math.max(0, Math.min(1, rawU)));
        const pos = sampleFlightPos(start, corner, end, u);

        // Realistic vertical lift arc & shadow scale peaking mid-flight
        const liftSin = Math.sin(Math.min(1, normMove) * Math.PI);
        const peakScale = f.isKnight ? 0.22 : 0.11;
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
            // Landed cleanly — resting layer at exact pixel takes over seamlessly.
            pieceEl.style.opacity = "0";
          }
        }

        // Captured piece stays visible until impact (~76% progress), then fades fast
        const capEl = captureElsRef.current.get(f.key);
        if (capEl) {
          if (normMove < 0.74) {
            capEl.style.opacity = "1";
            capEl.style.transform = `translate3d(${sqToCoords(f.capturedSq!, orientation).col * 100}%, ${sqToCoords(f.capturedSq!, orientation).row * 100}%, 0) scale(1)`;
          } else {
            const ct = Math.min(1, (normMove - 0.74) / 0.22);
            capEl.style.opacity = String(Math.max(0, 1 - ct));
            capEl.style.transform = `translate3d(${sqToCoords(f.capturedSq!, orientation).col * 100}%, ${sqToCoords(f.capturedSq!, orientation).row * 100}%, 0) scale(${(1 - ct * 0.22).toFixed(3)})`;
          }
        }

        if (elapsed >= f.durationMs && !landedSetRef.current.has(f.key)) {
          landedSetRef.current.add(f.key);
          onFlightLanded(f.key);
        }

        if (elapsed >= total) {
          doneSetRef.current.add(f.key);
          onFlightDone(f.key);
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
  }, [flightKeySig, orientation, onFlightLanded, onFlightDone]);

  if (flights.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[60] overflow-visible"
    >
      {/* Delayed Captured Piece Layer (stays intact until attacker impacts!) */}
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

      {/* Unclipped Top-Layer Glowing Path Ribbon & Step Dots */}
      <svg
        viewBox="0 0 800 800"
        className="absolute inset-0 z-[60] h-full w-full overflow-visible"
      >
        {flights.map((f) => {
          const { start, corner, end } = buildWaypoints(f.from, f.to, orientation, f.isKnight);
          const d = buildSvgPath(start, corner, end);
          const dots = buildStepDots(start, corner, end);
          const accent = f.isCapture ? "#f59e0b" : "#10b981";
          const sx = start.col * 100 + 50;
          const sy = start.row * 100 + 50;
          const ex = end.col * 100 + 50;
          const ey = end.row * 100 + 50;

          return (
            <g
              key={`trail-${f.key}`}
              ref={(el) => {
                if (el) trailGroupElsRef.current.set(f.key, el);
                else trailGroupElsRef.current.delete(f.key);
              }}
            >
              {/* Origin halo ring */}
              <circle
                cx={sx}
                cy={sy}
                r="28"
                fill="none"
                stroke={accent}
                strokeOpacity="0.65"
                strokeWidth="7"
              />
              {/* Dark outer contrast halo so path pops on BOTH light and dark squares */}
              <path
                ref={(el) => {
                  if (el) haloElsRef.current.set(f.key, el);
                  else haloElsRef.current.delete(f.key);
                }}
                d={d}
                fill="none"
                pathLength={1}
                stroke="rgba(11, 16, 25, 0.52)"
                strokeWidth="20"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ strokeDasharray: 1, strokeDashoffset: 1 }}
              />
              {/* Vibrant inner path line */}
              <path
                ref={(el) => {
                  if (el) lineElsRef.current.set(f.key, el);
                  else lineElsRef.current.delete(f.key);
                }}
                d={d}
                fill="none"
                pathLength={1}
                stroke={accent}
                strokeWidth="10"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity="0.95"
                style={{ strokeDasharray: 1, strokeDashoffset: 1 }}
              />
              {/* Intermediate stepping dots (highlights knight 90° turn square clearly!) */}
              {dots.map((dot, idx) => (
                <circle
                  key={`${dot.col}-${dot.row}-${idx}`}
                  cx={dot.col * 100 + 50}
                  cy={dot.row * 100 + 50}
                  r={dot.isCorner ? 13 : 8}
                  fill="#ffffff"
                  stroke={accent}
                  strokeWidth={dot.isCorner ? 5 : 4}
                />
              ))}
              {/* Destination landing ring target */}
              <circle
                cx={ex}
                cy={ey}
                r={f.isCapture ? 41 : 36}
                fill="none"
                stroke={accent}
                strokeWidth="5"
                strokeOpacity="0.72"
              />
            </g>
          );
        })}
      </svg>

      {/* Top-Most Flying Piece Layer (rides ABOVE every other piece & path!) */}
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
