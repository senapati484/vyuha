"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Chess, Square } from "chess.js";
import { ChessPiece, PieceCode } from "./pieces";
import { ANIM_DURATION_MS, AnimMode, BOARD_THEMES, BoardThemeId } from "@/lib/preferences";

export interface Arrow {
  from: string;
  to: string;
  color?: string;
}

interface ChessBoardProps {
  fen: string;
  orientation: "w" | "b";
  interactive: boolean;
  lastMove: { from: string; to: string } | null;
  checkSquare: string | null;
  hintArrow?: Arrow | null;
  themeId: BoardThemeId;
  animMode: AnimMode;
  showCoords: boolean;
  onMove: (from: string, to: string, promotion?: string) => boolean;
}

interface TrackedPiece {
  id: number;
  sq: string;
  code: PieceCode;
  noGlide?: boolean;
  flightKey?: number;
  isKnightHop?: boolean;
}

interface CaptureGhost {
  key: number;
  sq: string;
  code: PieceCode;
}

interface MoveRipple {
  key: number;
  from: string;
  to: string;
  isCapture: boolean;
}

interface BoardAnimState {
  fen: string;
  orientation: "w" | "b";
  board: Map<string, PieceCode>;
  tracked: TrackedPiece[];
  ghosts: CaptureGhost[];
  ripple: MoveRipple | null;
  nextId: number;
  ghostId: number;
  flightSeq: number;
}

function createInitialBoardState(fen: string, orientation: "w" | "b"): BoardAnimState {
  const initial = parseBoard(fen);
  const tracked: TrackedPiece[] = [];
  let nextId = 1;
  for (const [sq, code] of initial.entries()) {
    tracked.push({ id: nextId++, sq, code });
  }
  return {
    fen,
    orientation,
    board: initial,
    tracked,
    ghosts: [],
    ripple: null,
    nextId,
    ghostId: 1,
    flightSeq: 1,
  };
}

function reconcileBoardState(
  prev: BoardAnimState,
  pieces: Map<string, PieceCode>,
  fen: string,
  orientation: "w" | "b",
  skipDragSquare: string | null,
  durationMs: number
): BoardAnimState {
  // Board flip: snap instantly instead of flying all 32 pieces across the screen.
  if (prev.orientation !== orientation && prev.fen === fen) {
    return {
      ...prev,
      orientation,
      tracked: prev.tracked.map((tp) => ({
        id: tp.id,
        sq: tp.sq,
        code: tp.code,
        noGlide: true,
      })),
      ripple: null,
    };
  }

  const removed: TrackedPiece[] = [];
  const kept: TrackedPiece[] = [];
  const addedSquares: Array<{ sq: string; code: PieceCode }> = [];

  for (const tp of prev.tracked) {
    const nextCode = pieces.get(tp.sq);
    if (nextCode === tp.code) {
      kept.push({ id: tp.id, sq: tp.sq, code: tp.code });
    } else {
      removed.push(tp);
    }
  }

  for (const [sq, code] of pieces.entries()) {
    if (prev.board.get(sq) !== code) {
      addedSquares.push({ sq, code });
    }
  }

  if (removed.length === 0 && addedSquares.length === 0) {
    return { ...prev, fen, orientation };
  }

  let nextId = prev.nextId;
  let ghostId = prev.ghostId;
  let flightSeq = prev.flightSeq;

  // Large position jumps (new game / FEN import) reset cleanly without cross-board flight.
  if (removed.length > 4 || addedSquares.length > 4) {
    const fresh: TrackedPiece[] = [];
    for (const [sq, code] of pieces.entries()) {
      fresh.push({ id: nextId++, sq, code, noGlide: true });
    }
    return {
      fen,
      orientation,
      board: pieces,
      tracked: fresh,
      ghosts: [],
      ripple: null,
      nextId,
      ghostId,
      flightSeq,
    };
  }

  const usedRemoved = new Set<number>();
  const usedAdded = new Set<number>();
  const nextPieces: TrackedPiece[] = [...kept];
  let primaryMove: { from: string; to: string } | null = null;

  // Pass 1: match exact color + piece type (handles normal moves & BOTH king+rook on castling).
  for (let ai = 0; ai < addedSquares.length; ai++) {
    const add = addedSquares[ai];
    const ri = removed.findIndex((r, idx) => !usedRemoved.has(idx) && r.code === add.code);
    if (ri >= 0) {
      usedRemoved.add(ri);
      usedAdded.add(ai);
      const rem = removed[ri];
      const wasDragged = skipDragSquare === rem.sq;
      const fly = !wasDragged && durationMs > 0;
      const fKey = fly ? flightSeq++ : undefined;
      if (!primaryMove) primaryMove = { from: rem.sq, to: add.sq };
      nextPieces.push({
        id: rem.id,
        sq: add.sq,
        code: add.code,
        noGlide: wasDragged,
        flightKey: fKey,
        isKnightHop: fly && add.code[1] === "n",
      });
    }
  }

  // Pass 2: match same color (handles pawn promotion cleanly).
  for (let ai = 0; ai < addedSquares.length; ai++) {
    if (usedAdded.has(ai)) continue;
    const add = addedSquares[ai];
    const ri = removed.findIndex((r, idx) => !usedRemoved.has(idx) && r.code[0] === add.code[0]);
    if (ri >= 0) {
      usedRemoved.add(ri);
      usedAdded.add(ai);
      const rem = removed[ri];
      const wasDragged = skipDragSquare === rem.sq;
      const fly = !wasDragged && durationMs > 0;
      const fKey = fly ? flightSeq++ : undefined;
      if (!primaryMove) primaryMove = { from: rem.sq, to: add.sq };
      nextPieces.push({
        id: rem.id,
        sq: add.sq,
        code: add.code,
        noGlide: wasDragged,
        flightKey: fKey,
        isKnightHop: false,
      });
    }
  }

  // Remaining added squares get fresh IDs (e.g., undo restoring a captured piece).
  for (let ai = 0; ai < addedSquares.length; ai++) {
    if (usedAdded.has(ai)) continue;
    const add = addedSquares[ai];
    nextPieces.push({ id: nextId++, sq: add.sq, code: add.code, noGlide: true });
  }

  // Spawn brief fading capture ghosts for removed pieces (normal captures & en passant).
  const newGhosts: CaptureGhost[] = [];
  if (durationMs > 0) {
    for (let ri = 0; ri < removed.length; ri++) {
      if (usedRemoved.has(ri)) continue;
      const rem = removed[ri];
      newGhosts.push({ key: ghostId++, sq: rem.sq, code: rem.code });
    }
  }

  const ripple: MoveRipple | null =
    durationMs > 0 && primaryMove
      ? {
          key: flightSeq++,
          from: primaryMove.from,
          to: primaryMove.to,
          isCapture: newGhosts.length > 0,
        }
      : null;

  return {
    fen,
    orientation,
    board: pieces,
    tracked: nextPieces,
    ghosts: newGhosts.length > 0 ? [...prev.ghosts, ...newGhosts] : prev.ghosts,
    ripple,
    nextId,
    ghostId,
    flightSeq,
  };
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];
const DRAG_THRESHOLD_PX = 4;

function sqToCoords(sq: string, orientation: "w" | "b") {
  const f = sq.charCodeAt(0) - 97;
  const r = parseInt(sq[1], 10) - 1;
  if (orientation === "w") {
    return { col: f, row: 7 - r };
  }
  return { col: 7 - f, row: r };
}

function coordsToSq(col: number, row: number, orientation: "w" | "b"): Square | null {
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const f = orientation === "w" ? col : 7 - col;
  const r = orientation === "w" ? 7 - row : row;
  return `${FILES[f]}${r + 1}` as Square;
}

function parseBoard(fen: string): Map<string, PieceCode> {
  const map = new Map<string, PieceCode>();
  const placement = fen.split(" ")[0];
  const ranks = placement.split("/");
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of ranks[r]) {
      if (ch >= "1" && ch <= "8") {
        f += parseInt(ch, 10);
      } else {
        const isWhite = ch === ch.toUpperCase();
        const code = `${isWhite ? "w" : "b"}${ch.toLowerCase()}` as PieceCode;
        map.set(`${FILES[f]}${8 - r}`, code);
        f += 1;
      }
    }
  }
  return map;
}

export function ChessBoard({
  fen,
  orientation,
  interactive,
  lastMove,
  checkSquare,
  hintArrow,
  themeId,
  animMode,
  showCoords,
  onMove,
}: ChessBoardProps) {
  const theme = BOARD_THEMES[themeId];
  const durationMs = ANIM_DURATION_MS[animMode];

  const boardRef = useRef<HTMLDivElement>(null);
  const rightDragFrom = useRef<string | null>(null);
  const pointerOriginRef = useRef<{ x: number; y: number; from: string; code: PieceCode } | null>(null);

  const [selected, setSelected] = useState<string | null>(null);
  const [draggedFrom, setDraggedFrom] = useState<string | null>(null);
  const [animState, setAnimState] = useState<BoardAnimState>(() => createInitialBoardState(fen, orientation));
  const [dragState, setDragState] = useState<{
    from: string;
    code: PieceCode;
    x: number;
    y: number;
  } | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: "w" | "b" } | null>(null);
  const [userArrows, setUserArrows] = useState<Arrow[]>([]);
  const [markedSquares, setMarkedSquares] = useState<Set<string>>(new Set());

  const pieces = useMemo(() => parseBoard(fen), [fen]);
  const chess = useMemo(() => new Chess(fen), [fen]);

  // Adjust piece animation state cleanly when FEN or orientation changes (no refs read during render).
  if (animState.fen !== fen || animState.orientation !== orientation) {
    setAnimState(reconcileBoardState(animState, pieces, fen, orientation, draggedFrom, durationMs));
    if (draggedFrom !== null) {
      setDraggedFrom(null);
    }
  }

  const { tracked, ghosts, ripple } = animState;

  // Expire capture ghost overlays and move ripples after their animation finishes.
  useEffect(() => {
    if (ghosts.length === 0) return;
    const keys = new Set(ghosts.map((g) => g.key));
    const timer = window.setTimeout(() => {
      setAnimState((prev) => ({
        ...prev,
        ghosts: prev.ghosts.filter((g) => !keys.has(g.key)),
      }));
    }, Math.max(200, durationMs));
    return () => window.clearTimeout(timer);
  }, [ghosts, durationMs]);

  useEffect(() => {
    if (!ripple) return;
    const key = ripple.key;
    const timer = window.setTimeout(() => {
      setAnimState((prev) => (prev.ripple?.key === key ? { ...prev, ripple: null } : prev));
    }, Math.max(300, durationMs * 1.25));
    return () => window.clearTimeout(timer);
  }, [ripple, durationMs]);

  // Clear pointer origin ref if board becomes non-interactive.
  useEffect(() => {
    if (!interactive) {
      pointerOriginRef.current = null;
    }
  }, [interactive]);

  const effectiveSelected = interactive ? selected : null;
  const effectiveDragState = interactive ? dragState : null;

  const legalTargets = useMemo(() => {
    if (!effectiveSelected) return new Map<string, boolean>();
    const moves = chess.moves({ square: effectiveSelected as Square, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, effectiveSelected]);

  const getSquareFromPointer = (clientX: number, clientY: number): Square | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    return coordsToSq(col, row, orientation);
  };

  const tryMove = (from: string, to: string, wasDragged = false) => {
    if (from === to) return false;
    const moves = chess.moves({ square: from as Square, verbose: true });
    const matching = moves.filter((m) => m.to === to);
    if (matching.length === 0) return false;
    if (matching.some((m) => m.promotion)) {
      const piece = pieces.get(from);
      setPendingPromo({ from, to, color: piece?.[0] === "b" ? "b" : "w" });
      setSelected(null);
      return true;
    }
    if (wasDragged) {
      setDraggedFrom(from);
    }
    const ok = onMove(from, to);
    if (ok) {
      setSelected(null);
      setUserArrows([]);
      setMarkedSquares(new Set());
    } else if (wasDragged) {
      setDraggedFrom(null);
    }
    return ok;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const sq = getSquareFromPointer(e.clientX, e.clientY);
    if (!sq) return;

    if (e.button === 2) {
      rightDragFrom.current = sq;
      return;
    }

    if (pendingPromo) return;

    if (userArrows.length > 0 || markedSquares.size > 0) {
      setUserArrows([]);
      setMarkedSquares(new Set());
    }

    if (!interactive) return;

    if (effectiveSelected && legalTargets.has(sq)) {
      tryMove(effectiveSelected, sq, false);
      return;
    }

    const code = pieces.get(sq);
    if (code && code[0] === chess.turn()) {
      setSelected(sq);
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerOriginRef.current = { x: e.clientX, y: e.clientY, from: sq, code };
    } else {
      setSelected(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = pointerOriginRef.current;
    if (!origin || !boardRef.current) return;

    if (!dragState) {
      const dist = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
      if (dist < DRAG_THRESHOLD_PX) return;
    }

    const rect = boardRef.current.getBoundingClientRect();
    setDragState({
      from: origin.from,
      code: origin.code,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      const to = getSquareFromPointer(e.clientX, e.clientY);
      const from = rightDragFrom.current;
      rightDragFrom.current = null;
      if (!from || !to) return;
      if (from === to) {
        setMarkedSquares((prev) => {
          const next = new Set(prev);
          if (next.has(from)) next.delete(from);
          else next.add(from);
          return next;
        });
      } else {
        setUserArrows((prev) => {
          const exists = prev.findIndex((a) => a.from === from && a.to === to);
          if (exists >= 0) return prev.filter((_, i) => i !== exists);
          return [...prev, { from, to, color: "#f59e0b" }];
        });
      }
      return;
    }

    const origin = pointerOriginRef.current;
    const wasDragging = Boolean(dragState);
    pointerOriginRef.current = null;
    setDragState(null);

    if (!origin || !wasDragging) return;
    const to = getSquareFromPointer(e.clientX, e.clientY);
    if (to && to !== origin.from) {
      tryMove(origin.from, to, true);
    }
  };

  const allArrows = hintArrow ? [...userArrows, hintArrow] : userArrows;

  return (
    <div
      ref={boardRef}
      role="grid"
      aria-label="Chessboard"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="relative aspect-square w-full select-none overflow-hidden rounded-xl shadow-[0_14px_40px_-14px_rgba(0,0,0,0.45)] touch-none ring-1 ring-black/15 dark:ring-white/10"
    >
      {/* Layer 1: Static Board Squares & Highlights */}
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {Array.from({ length: 64 }).map((_, idx) => {
          const row = Math.floor(idx / 8);
          const col = idx % 8;
          const sq = coordsToSq(col, row, orientation)!;
          const isLight = (row + col) % 2 === 0;
          const code = pieces.get(sq);
          const isLast = Boolean(lastMove && (lastMove.from === sq || lastMove.to === sq));
          const isSel = effectiveSelected === sq;
          const isMarked = markedSquares.has(sq);
          const isCheck = checkSquare === sq;
          const isTarget = legalTargets.has(sq);
          const isCaptureTarget = legalTargets.get(sq) === true;

          const squareColor = isLast
            ? isLight
              ? theme.lastLight
              : theme.lastDark
            : isLight
            ? theme.light
            : theme.dark;
          const labelColor = isLight ? theme.dark : theme.light;

          return (
            <div
              key={sq}
              role="gridcell"
              aria-label={`${sq}${code ? ` ${code}` : ""}`}
              className="relative flex items-center justify-center transition-colors duration-150"
              style={{ backgroundColor: squareColor }}
            >
              {isSel && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: theme.select }}
                />
              )}
              {isMarked && (
                <div className="pointer-events-none absolute inset-0 bg-[#ef4444]/40" />
              )}
              {isCheck && (
                <div
                  key={`chk-${fen}`}
                  className="anim-check-pulse pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(220,38,38,0.92) 0%, rgba(220,38,38,0.4) 52%, rgba(220,38,38,0) 80%)",
                  }}
                />
              )}

              {/* Coordinates */}
              {showCoords && col === 0 && (
                <span
                  className="pointer-events-none absolute left-1 top-0.5 font-mono text-[10px] font-bold leading-none opacity-80"
                  style={{ color: labelColor }}
                >
                  {orientation === "w" ? RANKS[row] : RANKS[7 - row]}
                </span>
              )}
              {showCoords && row === 7 && (
                <span
                  className="pointer-events-none absolute bottom-0.5 right-1 font-mono text-[10px] font-bold leading-none opacity-80"
                  style={{ color: labelColor }}
                >
                  {orientation === "w" ? FILES[col] : FILES[7 - col]}
                </span>
              )}

              {/* Legal target indicators */}
              {isTarget && !isCaptureTarget && (
                <div className="anim-dot-pop pointer-events-none h-[26%] w-[26%] rounded-full bg-black/22" />
              )}
              {isTarget && isCaptureTarget && (
                <div className="anim-dot-pop pointer-events-none absolute inset-[6%] rounded-full border-[5px] border-black/26" />
              )}
            </div>
          );
        })}
      </div>

      {/* Layer 2: Fading Capture Ghosts */}
      {ghosts.map((g) => {
        const { col, row } = sqToCoords(g.sq, orientation);
        return (
          <div
            key={g.key}
            className="pointer-events-none absolute left-0 top-0 z-10 flex h-[12.5%] w-[12.5%] items-center justify-center"
            style={{ transform: `translate3d(${col * 100}%, ${row * 100}%, 0)` }}
          >
            <div className="anim-capture-ghost flex h-full w-full items-center justify-center">
              <ChessPiece code={g.code} className="h-[88%] w-[88%]" />
            </div>
          </div>
        );
      })}

      {/* Layer 2.5: Departure Trail & Landing Touchdown Ring */}
      {ripple && durationMs > 0 && (() => {
        const fromC = sqToCoords(ripple.from, orientation);
        const toC = sqToCoords(ripple.to, orientation);
        return (
          <div
            className="pointer-events-none absolute inset-0 z-15"
            style={{ "--piece-anim-ms": `${durationMs}ms` } as React.CSSProperties}
          >
            <div
              key={`dep-${ripple.key}`}
              className="absolute left-0 top-0 flex h-[12.5%] w-[12.5%] items-center justify-center"
              style={{ transform: `translate3d(${fromC.col * 100}%, ${fromC.row * 100}%, 0)` }}
            >
              <div className="anim-depart-fade h-[62%] w-[62%] rounded-full border-2 border-amber-300/80" />
            </div>
            <div
              key={`lnd-${ripple.key}`}
              className="absolute left-0 top-0 flex h-[12.5%] w-[12.5%] items-center justify-center"
              style={{ transform: `translate3d(${toC.col * 100}%, ${toC.row * 100}%, 0)` }}
            >
              <div
                className={`anim-land-ring h-[88%] w-[88%] rounded-full border-[3px] ${
                  ripple.isCapture ? "border-amber-400/90" : "border-white/75"
                }`}
              />
            </div>
          </div>
        );
      })()}

      {/* Layer 3: GPU-Composited Gliding Piece Layer with Lift / Knight-Hop Arc */}
      <div
        className="pointer-events-none absolute inset-0 z-20"
        style={{ "--piece-anim-ms": `${durationMs}ms` } as React.CSSProperties}
      >
        {tracked.map((tp) => {
          const { col, row } = sqToCoords(tp.sq, orientation);
          const isBeingDragged = effectiveDragState?.from === tp.sq;
          const isMovingPiece = Boolean(tp.flightKey) || (lastMove && lastMove.to === tp.sq);
          const ms = tp.noGlide ? 0 : durationMs;
          const liftClass =
            tp.flightKey && durationMs > 0
              ? tp.isKnightHop
                ? "anim-knight-hop"
                : "anim-piece-lift"
              : "";

          return (
            <div
              key={tp.id}
              className="piece-glide absolute left-0 top-0 flex h-[12.5%] w-[12.5%] items-center justify-center"
              style={{
                transform: `translate3d(${col * 100}%, ${row * 100}%, 0)`,
                transition: ms > 0 ? `transform ${ms}ms cubic-bezier(0.22, 1, 0.36, 1)` : "none",
                opacity: isBeingDragged ? 0 : 1,
                zIndex: isMovingPiece ? 28 : 20,
              }}
            >
              <div
                key={tp.flightKey ?? "rest"}
                className={`flex h-full w-full items-center justify-center ${liftClass}`}
              >
                <ChessPiece
                  code={tp.code}
                  className="h-[88%] w-[88%] drop-shadow-[0_2px_2px_rgba(0,0,0,0.22)]"
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Layer 4: Animated SVG Arrow Layer */}
      {allArrows.length > 0 && (
        <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full" viewBox="0 0 800 800">
          <defs>
            <marker id="arrow-amber" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="3.5" markerHeight="3.5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b" fillOpacity="0.88" />
            </marker>
            <marker id="arrow-emerald" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="3.5" markerHeight="3.5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" fillOpacity="0.92" />
            </marker>
          </defs>
          {allArrows.map((a) => {
            const p1 = sqToCoords(a.from, orientation);
            const p2 = sqToCoords(a.to, orientation);
            const x1 = p1.col * 100 + 50;
            const y1 = p1.row * 100 + 50;
            const x2 = p2.col * 100 + 50;
            const y2 = p2.row * 100 + 50;
            const isHint = a.color === "#10b981";
            return (
              <line
                key={`${a.from}-${a.to}-${a.color ?? "amber"}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                pathLength={1}
                className="anim-arrow-draw"
                stroke={isHint ? "#10b981" : "#f59e0b"}
                strokeWidth="15"
                strokeLinecap="round"
                markerEnd={isHint ? "url(#arrow-emerald)" : "url(#arrow-amber)"}
              />
            );
          })}
        </svg>
      )}

      {/* Layer 5: Floating Dragged Piece */}
      {effectiveDragState && (
        <div
          className="pointer-events-none absolute left-0 top-0 z-40 flex h-[12.5%] w-[12.5%] items-center justify-center"
          style={{
            transform: `translate3d(${effectiveDragState.x}px, ${effectiveDragState.y}px, 0) translate(-50%, -50%) scale(1.09)`,
          }}
        >
          <ChessPiece
            code={effectiveDragState.code}
            className="h-[92%] w-[92%] drop-shadow-[0_10px_14px_rgba(0,0,0,0.38)]"
          />
        </div>
      )}

      {/* Layer 6: Promotion Picker Overlay */}
      {pendingPromo && (
        <div className="anim-backdrop-in absolute inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px]">
          <div className="anim-modal-in flex items-center gap-2 rounded-2xl bg-white p-3 shadow-2xl ring-1 ring-black/10 dark:bg-[#161e2e] dark:ring-white/10">
            {(["q", "r", "b", "n"] as const).map((promo) => (
              <button
                key={promo}
                type="button"
                aria-label={`Promote to ${promo}`}
                onClick={() => {
                  const { from, to } = pendingPromo;
                  setPendingPromo(null);
                  onMove(from, to, promo);
                }}
                className="btn-tactile flex h-16 w-16 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-emerald-950/60"
              >
                <ChessPiece code={`${pendingPromo.color}${promo}` as PieceCode} className="h-14 w-14" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPendingPromo(null)}
              className="btn-tactile ml-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
