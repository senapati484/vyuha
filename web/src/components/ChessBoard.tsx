"use client";

import React, { useMemo, useRef, useState } from "react";
import { Chess, Square } from "chess.js";
import { ChessPiece, PieceCode } from "./pieces";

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
  onMove: (from: string, to: string, promotion?: string) => boolean;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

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
  onMove,
}: ChessBoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{
    from: string;
    code: PieceCode;
    x: number;
    y: number;
  } | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: "w" | "b" } | null>(null);
  const [userArrows, setUserArrows] = useState<Arrow[]>([]);
  const [markedSquares, setMarkedSquares] = useState<Set<string>>(new Set());
  const rightDragFrom = useRef<string | null>(null);

  const pieces = useMemo(() => parseBoard(fen), [fen]);
  const chess = useMemo(() => new Chess(fen), [fen]);

  const legalTargets = useMemo(() => {
    if (!selected || !interactive) return new Map<string, boolean>();
    const moves = chess.moves({ square: selected as Square, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selected, interactive]);

  const getSquareFromPointer = (clientX: number, clientY: number): Square | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    return coordsToSq(col, row, orientation);
  };

  const tryMove = (from: string, to: string) => {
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
    const ok = onMove(from, to);
    if (ok) {
      setSelected(null);
      setUserArrows([]);
      setMarkedSquares(new Set());
    }
    return ok;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const sq = getSquareFromPointer(e.clientX, e.clientY);
    if (!sq) return;

    // Right-click draws arrows or marks squares.
    if (e.button === 2) {
      rightDragFrom.current = sq;
      return;
    }

    if (pendingPromo) return;

    // Left click clears annotations.
    if (userArrows.length > 0 || markedSquares.size > 0) {
      setUserArrows([]);
      setMarkedSquares(new Set());
    }

    if (!interactive) return;

    if (selected && legalTargets.has(sq)) {
      tryMove(selected, sq);
      return;
    }

    const code = pieces.get(sq);
    if (code && code[0] === chess.turn()) {
      setSelected(sq);
      e.currentTarget.setPointerCapture(e.pointerId);
      const rect = boardRef.current!.getBoundingClientRect();
      setDragState({
        from: sq,
        code,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    } else {
      setSelected(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    setDragState({
      ...dragState,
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

    if (!dragState) return;
    const to = getSquareFromPointer(e.clientX, e.clientY);
    const from = dragState.from;
    setDragState(null);
    if (to && to !== from) {
      tryMove(from, to);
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
      className="relative aspect-square w-full select-none overflow-hidden rounded-lg shadow-2xl touch-none ring-1 ring-black/15 dark:ring-white/10"
    >
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {Array.from({ length: 64 }).map((_, idx) => {
          const row = Math.floor(idx / 8);
          const col = idx % 8;
          const sq = coordsToSq(col, row, orientation)!;
          const isLight = (row + col) % 2 === 0;
          const code = pieces.get(sq);
          const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
          const isSel = selected === sq;
          const isMarked = markedSquares.has(sq);
          const isCheck = checkSquare === sq;
          const isTarget = legalTargets.has(sq);
          const isCaptureTarget = legalTargets.get(sq) === true;
          const isDraggingThis = dragState?.from === sq;

          const baseBg = isLight ? "bg-[#f0e9d8]" : "bg-[#4f7768]";
          const labelColor = isLight ? "text-[#4f7768]" : "text-[#f0e9d8]";

          return (
            <div
              key={sq}
              role="gridcell"
              aria-label={`${sq}${code ? ` ${code}` : ""}`}
              className={`relative flex items-center justify-center ${baseBg}`}
            >
              {isLast && (
                <div className="pointer-events-none absolute inset-0 bg-[#f5b942]/40" />
              )}
              {isSel && (
                <div className="pointer-events-none absolute inset-0 bg-[#10b981]/45" />
              )}
              {isMarked && (
                <div className="pointer-events-none absolute inset-0 bg-[#ef4444]/40" />
              )}
              {isCheck && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(239,68,68,0.9) 0%, rgba(239,68,68,0.35) 55%, rgba(239,68,68,0) 80%)",
                  }}
                />
              )}

              {/* Coordinates */}
              {col === 0 && (
                <span className={`pointer-events-none absolute left-1 top-0.5 text-[10px] font-bold leading-none opacity-80 ${labelColor}`}>
                  {orientation === "w" ? RANKS[row] : RANKS[7 - row]}
                </span>
              )}
              {row === 7 && (
                <span className={`pointer-events-none absolute bottom-0.5 right-1 text-[10px] font-bold leading-none opacity-80 ${labelColor}`}>
                  {orientation === "w" ? FILES[col] : FILES[7 - col]}
                </span>
              )}

              {/* Legal target indicators */}
              {isTarget && !isCaptureTarget && (
                <div className="pointer-events-none h-[28%] w-[28%] rounded-full bg-black/22" />
              )}
              {isTarget && isCaptureTarget && (
                <div className="pointer-events-none absolute inset-[6%] rounded-full border-[5px] border-black/25" />
              )}

              {/* Piece */}
              {code && !isDraggingThis && (
                <ChessPiece
                  code={code}
                  className="pointer-events-none h-[88%] w-[88%] drop-shadow-[0_2px_2px_rgba(0,0,0,0.22)] transition-transform duration-75"
                />
              )}
            </div>
          );
        })}
      </div>

      {/* SVG Arrow Layer */}
      {allArrows.length > 0 && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 800 800">
          <defs>
            <marker id="arrow-amber" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="3.5" markerHeight="3.5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b" fillOpacity="0.85" />
            </marker>
            <marker id="arrow-emerald" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="3.5" markerHeight="3.5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" fillOpacity="0.9" />
            </marker>
          </defs>
          {allArrows.map((a, idx) => {
            const p1 = sqToCoords(a.from, orientation);
            const p2 = sqToCoords(a.to, orientation);
            const x1 = p1.col * 100 + 50;
            const y1 = p1.row * 100 + 50;
            const x2 = p2.col * 100 + 50;
            const y2 = p2.row * 100 + 50;
            const isHint = a.color === "#10b981";
            return (
              <line
                key={`${a.from}-${a.to}-${idx}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isHint ? "#10b981" : "#f59e0b"}
                strokeWidth="16"
                strokeLinecap="round"
                strokeOpacity={isHint ? "0.85" : "0.78"}
                markerEnd={isHint ? "url(#arrow-emerald)" : "url(#arrow-amber)"}
              />
            );
          })}
        </svg>
      )}

      {/* Floating dragged piece */}
      {dragState && (
        <div
          className="pointer-events-none absolute z-30 h-[12.5%] w-[12.5%] -translate-x-1/2 -translate-y-1/2"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <ChessPiece code={dragState.code} className="h-full w-full scale-110 drop-shadow-xl" />
        </div>
      )}

      {/* Promotion Picker Overlay */}
      {pendingPromo && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-[1px]">
          <div className="flex gap-2 rounded-xl bg-white p-3 shadow-2xl dark:bg-slate-900">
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
                className="flex h-16 w-16 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 transition hover:scale-105 hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-emerald-950"
              >
                <ChessPiece code={`${pendingPromo.color}${promo}` as PieceCode} className="h-14 w-14" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPendingPromo(null)}
              className="ml-1 rounded-lg px-2 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
