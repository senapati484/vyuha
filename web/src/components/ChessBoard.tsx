"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Chess, Square } from "chess.js";
import { ChessPiece, PieceCode } from "./pieces";
import { MOVE_BADGE_META, MoveBadge } from "./MoveBadge";
import { FlightItem, MoveFlightOverlay } from "./MoveFlightOverlay";
import {
  ANIM_DURATION_MS,
  AnimMode,
  BOARD_THEMES,
  BlindfoldMode,
  BoardFinish,
  BoardThemeId,
  CoordMode,
  PieceSetId,
} from "@/lib/preferences";
import { computeControlMap, computeHoverVectors } from "@/lib/boardOverlays";
import { MoveClass } from "@/lib/review";

export interface Arrow {
  from: string;
  to: string;
  color?: string;
}

export interface Premove {
  from: string;
  to: string;
  promotion?: string;
}

interface ChessBoardProps {
  fen: string;
  orientation: "w" | "b";
  interactive: boolean;
  playerColor?: "w" | "b";
  canPremove?: boolean;
  premove?: Premove | null;
  onPremove?: (pm: Premove | null) => void;
  lastMove: { from: string; to: string } | null;
  checkSquare: string | null;
  hintArrow?: Arrow | null;
  reviewBadge?: MoveClass | null;
  themeId: BoardThemeId;
  boardFinish?: BoardFinish;
  pieceSet?: PieceSetId;
  animMode: AnimMode;
  blindfoldMode?: BlindfoldMode;
  showHeatmap?: boolean;
  showHoverThreats?: boolean;
  allowShiftThreats?: boolean;
  coordMode?: CoordMode;
  highlightLastMove?: boolean;
  showCoords?: boolean;
  onMove: (from: string, to: string, promotion?: string) => boolean;
}

function canPremoveShape(code: PieceCode, from: string, to: string): boolean {
  if (from === to) return false;
  const f1 = from.charCodeAt(0) - 97;
  const r1 = parseInt(from[1], 10) - 1;
  const f2 = to.charCodeAt(0) - 97;
  const r2 = parseInt(to[1], 10) - 1;
  const df = f2 - f1;
  const dr = r2 - r1;
  const af = Math.abs(df);
  const ar = Math.abs(dr);
  const kind = code[1];
  const isWhite = code[0] === "w";
  switch (kind) {
    case "p": {
      const dir = isWhite ? 1 : -1;
      const startRank = isWhite ? 1 : 6;
      if (dr === dir && af <= 1) return true;
      if (df === 0 && r1 === startRank && dr === dir * 2) return true;
      return false;
    }
    case "n":
      return (af === 1 && ar === 2) || (af === 2 && ar === 1);
    case "b":
      return af === ar && af > 0;
    case "r":
      return (af === 0 || ar === 0) && af + ar > 0;
    case "q":
      return af === ar || af === 0 || ar === 0;
    case "k":
      return (af <= 1 && ar <= 1) || (ar === 0 && af === 2 && f1 === 4 && (r1 === 0 || r1 === 7));
    default:
      return false;
  }
}

function buildArrowGeometry(from: string, to: string, orientation: "w" | "b"): { path: string; isKnight: boolean } {
  const p1 = sqToCoords(from, orientation);
  const p2 = sqToCoords(to, orientation);
  const x1 = p1.col * 100 + 50;
  const y1 = p1.row * 100 + 50;
  const x2 = p2.col * 100 + 50;
  const y2 = p2.row * 100 + 50;
  const dx = p2.col - p1.col;
  const dy = p2.row - p1.row;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);

  if ((adx === 1 && ady === 2) || (adx === 2 && ady === 1)) {
    // Chess.com-style crisp L-shaped knight arrow along the long axis.
    const cornerX = adx > ady ? x2 : x1;
    const cornerY = adx > ady ? y1 : y2;
    const endX = x2 === cornerX ? x2 : x2 - Math.sign(x2 - cornerX) * 20;
    const endY = y2 === cornerY ? y2 : y2 - Math.sign(y2 - cornerY) * 20;
    return { path: `M ${x1} ${y1} L ${cornerX} ${cornerY} L ${endX} ${endY}`, isKnight: true };
  }

  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const endX = x2 - ((x2 - x1) / len) * 20;
  const endY = y2 - ((y2 - y1) / len) * 20;
  return { path: `M ${x1} ${y1} L ${endX} ${endY}`, isKnight: false };
}

interface TrackedPiece {
  id: number;
  sq: string;
  code: PieceCode;
  inFlightKey?: number;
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
  isMajorCapture: boolean;
}

interface BoardAnimState {
  fen: string;
  orientation: "w" | "b";
  board: Map<string, PieceCode>;
  tracked: TrackedPiece[];
  flights: FlightItem[];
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
    flights: [],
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
      })),
      flights: [],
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
      fresh.push({ id: nextId++, sq, code });
    }
    return {
      fen,
      orientation,
      board: pieces,
      tracked: fresh,
      flights: [],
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
  const pendingPairs: Array<{ rem: TrackedPiece; add: { sq: string; code: PieceCode }; wasDragged: boolean }> = [];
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
      if (!primaryMove) primaryMove = { from: rem.sq, to: add.sq };
      pendingPairs.push({ rem, add, wasDragged });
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
      if (!primaryMove) primaryMove = { from: rem.sq, to: add.sq };
      pendingPairs.push({ rem, add, wasDragged });
    }
  }

  // Remaining added squares get fresh IDs (e.g., undo restoring a captured piece).
  for (let ai = 0; ai < addedSquares.length; ai++) {
    if (usedAdded.has(ai)) continue;
    const add = addedSquares[ai];
    nextPieces.push({ id: nextId++, sq: add.sq, code: add.code });
  }

  // Collect captured pieces (normal captures & en passant) so the top-layer flight fades them on impact.
  const capturedList: TrackedPiece[] = [];
  for (let ri = 0; ri < removed.length; ri++) {
    if (usedRemoved.has(ri)) continue;
    capturedList.push(removed[ri]);
  }

  const newFlights: FlightItem[] = [];
  const holdMs = durationMs >= 400 ? 240 : durationMs > 0 ? 140 : 0;

  for (let pi = 0; pi < pendingPairs.length; pi++) {
    const { rem, add, wasDragged } = pendingPairs[pi];
    const fly = !wasDragged && durationMs > 0;
    const isKnight = rem.code[1] === "n";
    const flightDuration = fly ? (isKnight ? Math.round(durationMs * 1.22) : durationMs) : 0;
    const cap = pi === 0 ? capturedList[0] : undefined;

    if (fly) {
      const fKey = flightSeq++;
      newFlights.push({
        key: fKey,
        pieceId: rem.id,
        code: rem.code,
        from: rem.sq,
        to: add.sq,
        isKnight,
        isCapture: Boolean(cap),
        capturedSq: cap?.sq,
        capturedCode: cap?.code,
        durationMs: flightDuration,
        holdMs,
      });
      nextPieces.push({
        id: rem.id,
        sq: add.sq,
        code: add.code,
        inFlightKey: fKey,
      });
    } else {
      nextPieces.push({
        id: rem.id,
        sq: add.sq,
        code: add.code,
      });
    }
  }

  // Fallback ghost if drag-capture happened without a flight.
  const newGhosts: CaptureGhost[] = [];
  if (durationMs > 0 && newFlights.length === 0) {
    for (const cap of capturedList) {
      newGhosts.push({ key: ghostId++, sq: cap.sq, code: cap.code });
    }
  }

  const isMajorCapture = capturedList.some((g) => g.code[1] === "q" || g.code[1] === "r");
  const ripple: MoveRipple | null =
    durationMs > 0 && primaryMove
      ? {
          key: flightSeq++,
          from: primaryMove.from,
          to: primaryMove.to,
          isCapture: capturedList.length > 0,
          isMajorCapture,
        }
      : null;

  return {
    fen,
    orientation,
    board: pieces,
    tracked: nextPieces,
    flights: newFlights,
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
  playerColor = "w",
  canPremove = false,
  premove = null,
  onPremove,
  lastMove,
  checkSquare,
  hintArrow,
  reviewBadge = null,
  themeId,
  boardFinish = "clean",
  pieceSet = "chaturanga",
  animMode,
  blindfoldMode = "off",
  showHeatmap = false,
  showHoverThreats = false,
  allowShiftThreats = false,
  coordMode,
  highlightLastMove = true,
  showCoords = true,
  onMove,
}: ChessBoardProps) {
  const arrowIdPrefix = useId().replace(/:/g, "");
  const effectiveCoordMode: CoordMode = coordMode ?? (showCoords ? "inside" : "off");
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
    hoverSq: Square | null;
  } | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: "w" | "b" } | null>(null);
  const [userArrows, setUserArrows] = useState<Arrow[]>([]);
  const [markedSquares, setMarkedSquares] = useState<Set<string>>(new Set());
  const [hoverSq, setHoverSq] = useState<Square | null>(null);
  const [shiftHeld, setShiftHeld] = useState(false);

  const pieces = useMemo(() => parseBoard(fen), [fen]);
  const chess = useMemo(() => new Chess(fen), [fen]);
  const controlMap = useMemo(
    () => (showHeatmap ? computeControlMap(fen) : null),
    [showHeatmap, fen]
  );
  const hoverVectors = useMemo(() => {
    if (!hoverSq || (!showHoverThreats && !(allowShiftThreats && shiftHeld))) return [];
    return computeHoverVectors(fen, hoverSq);
  }, [hoverSq, showHoverThreats, allowShiftThreats, shiftHeld, fen]);

  const hoveredControl = hoverSq && controlMap ? controlMap.get(hoverSq) ?? null : null;

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShiftHeld(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShiftHeld(false);
    };
    const onBlur = () => setShiftHeld(false);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // Adjust piece animation state cleanly when FEN or orientation changes (no refs read during render).
  if (animState.fen !== fen || animState.orientation !== orientation) {
    setAnimState(reconcileBoardState(animState, pieces, fen, orientation, draggedFrom, durationMs));
    if (draggedFrom !== null) {
      setDraggedFrom(null);
    }
  }

  const { tracked, flights, ghosts, ripple } = animState;

  const handleFlightLanded = useCallback((flightKey: number) => {
    setAnimState((prev) => ({
      ...prev,
      tracked: prev.tracked.map((tp) =>
        tp.inFlightKey === flightKey ? { id: tp.id, sq: tp.sq, code: tp.code } : tp
      ),
    }));
  }, []);

  const handleFlightDone = useCallback((flightKey: number) => {
    setAnimState((prev) => ({
      ...prev,
      flights: prev.flights.filter((f) => f.key !== flightKey),
    }));
  }, []);

  const renderPieceGlyph = useCallback(
    (code: PieceCode, sizeClass: string) => {
      if (blindfoldMode === "full") {
        return null;
      }
      if (blindfoldMode === "discs") {
        const isWhite = code[0] === "w";
        return (
          <span
            aria-hidden="true"
            className={`block rounded-full shadow-[0_3px_6px_rgba(0,0,0,0.34)] ring-2 ${
              isWhite
                ? "bg-gradient-to-br from-[#fcfaf4] to-[#cfc4ac] ring-[#1e293b]/70"
                : "bg-gradient-to-br from-[#3b4a5e] to-[#0f172a] ring-white/45"
            } ${sizeClass === "h-[92%] w-[92%]" ? "h-[64%] w-[64%]" : "h-[60%] w-[60%]"}`}
          />
        );
      }
      return <ChessPiece code={code} pieceSet={pieceSet} className={sizeClass} />;
    },
    [blindfoldMode, pieceSet]
  );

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

  const canInteractNow = interactive || canPremove;
  const isPremoveMode = !interactive && canPremove;

  // Clear pointer origin ref if board cannot interact at all.
  useEffect(() => {
    if (!canInteractNow) {
      pointerOriginRef.current = null;
    }
  }, [canInteractNow]);

  const effectiveSelected = canInteractNow ? selected : null;
  const effectiveDragState = canInteractNow ? dragState : null;

  const legalTargets = useMemo(() => {
    if (!effectiveSelected) return new Map<string, boolean>();
    if (isPremoveMode) {
      const code = pieces.get(effectiveSelected);
      if (!code || code[0] !== playerColor) return new Map<string, boolean>();
      const map = new Map<string, boolean>();
      for (const f of FILES) {
        for (const r of RANKS) {
          const sq = `${f}${r}`;
          if (canPremoveShape(code, effectiveSelected, sq)) {
            map.set(sq, Boolean(pieces.get(sq)));
          }
        }
      }
      return map;
    }
    const moves = chess.moves({ square: effectiveSelected as Square, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, effectiveSelected, isPremoveMode, pieces, playerColor]);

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
    if (isPremoveMode) {
      const piece = pieces.get(from);
      if (!piece || piece[0] !== playerColor || !canPremoveShape(piece, from, to)) return false;
      const toRank = to[1];
      const promo = piece[1] === "p" && (toRank === "8" || toRank === "1") ? "q" : undefined;
      onPremove?.({ from, to, promotion: promo });
      setSelected(null);
      return true;
    }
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
      if (premove) onPremove?.(null);
      return;
    }

    if (pendingPromo) return;

    if (userArrows.length > 0 || markedSquares.size > 0) {
      setUserArrows([]);
      setMarkedSquares(new Set());
    }

    if (!canInteractNow) return;

    if (effectiveSelected && legalTargets.has(sq)) {
      tryMove(effectiveSelected, sq, false);
      return;
    }

    const code = pieces.get(sq);
    const selectableColor = isPremoveMode ? playerColor : chess.turn();
    if (code && code[0] === selectableColor) {
      setSelected(sq);
      e.currentTarget.setPointerCapture(e.pointerId);
      pointerOriginRef.current = { x: e.clientX, y: e.clientY, from: sq, code };
    } else {
      setSelected(null);
      if (premove) onPremove?.(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sqNow = getSquareFromPointer(e.clientX, e.clientY);
    if (sqNow !== hoverSq) setHoverSq(sqNow);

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
      hoverSq: getSquareFromPointer(e.clientX, e.clientY),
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
        const arrowColor = e.shiftKey
          ? "#10b981"
          : e.altKey
          ? "#0ea5e9"
          : e.ctrlKey || e.metaKey
          ? "#ef4444"
          : "#f59e0b";
        setUserArrows((prev) => {
          const exists = prev.findIndex((a) => a.from === from && a.to === to && a.color === arrowColor);
          if (exists >= 0) return prev.filter((_, i) => i !== exists);
          return [...prev, { from, to, color: arrowColor }];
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

  const threatArrows: Arrow[] = hoverVectors.map((v) => ({
    from: v.from,
    to: v.to,
    color: v.kind === "defend" ? "#10b981" : v.kind === "threat" ? "#ef4444" : "#f59e0b",
  }));
  const allArrows = [
    ...userArrows,
    ...threatArrows,
    ...(hintArrow ? [hintArrow] : []),
  ];

  const finishOverlayClass =
    boardFinish === "clean" ? "" : `board-finish-${boardFinish}`;

  const boardSurface = (
    <div
      ref={boardRef}
      role="grid"
      aria-label="Chessboard"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        pointerOriginRef.current = null;
        setDragState(null);
      }}
      onLostPointerCapture={() => {
        pointerOriginRef.current = null;
        setDragState(null);
      }}
      onPointerLeave={() => setHoverSq(null)}
      className="vyuha-board-touch relative aspect-square w-full select-none rounded-xl shadow-[0_14px_40px_-14px_rgba(0,0,0,0.45)] touch-none ring-1 ring-black/15 dark:ring-white/10"
    >
      {/* Clipped inner board plane (squares, finish, resting pieces, arrows, badges) */}
      <div className="relative h-full w-full overflow-hidden rounded-xl">
      {/* Layer 1: Static Board Squares & Highlights */}
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {Array.from({ length: 64 }).map((_, idx) => {
          const row = Math.floor(idx / 8);
          const col = idx % 8;
          const sq = coordsToSq(col, row, orientation)!;
          const isLight = (row + col) % 2 === 0;
          const code = pieces.get(sq);
          const isLast = Boolean(
            highlightLastMove && lastMove && (lastMove.from === sq || lastMove.to === sq)
          );
          const isReviewDest = Boolean(reviewBadge && lastMove && lastMove.to === sq);
          const isPremoveSq = Boolean(premove && (premove.from === sq || premove.to === sq));
          const isDragHover = Boolean(effectiveDragState && effectiveDragState.hoverSq === sq);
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
          const ctrl = controlMap?.get(sq);
          const ctrlDelta = ctrl ? ctrl.white - ctrl.black : 0;
          const heatBg =
            ctrl && (ctrl.white > 0 || ctrl.black > 0)
              ? ctrlDelta > 0
                ? `rgba(14, 165, 233, ${Math.min(0.56, 0.14 + ctrlDelta * 0.12)})`
                : ctrlDelta < 0
                ? `rgba(244, 63, 94, ${Math.min(0.56, 0.14 + Math.abs(ctrlDelta) * 0.12)})`
                : "rgba(245, 158, 11, 0.22)"
              : null;

          return (
            <div
              key={sq}
              role="gridcell"
              aria-label={`${sq}${code ? ` ${code}` : ""}`}
              className="relative flex items-center justify-center transition-colors duration-150"
              style={{ backgroundColor: squareColor }}
            >
              {heatBg && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: heatBg }}
                />
              )}
              {isSel && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: theme.select }}
                />
              )}
              {isReviewDest && reviewBadge && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: MOVE_BADGE_META[reviewBadge].tint }}
                />
              )}
              {isPremoveSq && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: "rgba(244, 63, 94, 0.36)" }}
                />
              )}
              {isDragHover && (
                <div className="pointer-events-none absolute inset-0 ring-[4px] ring-inset ring-white/70" />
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

              {/* Coordinates (Inside mode) */}
              {effectiveCoordMode === "inside" && col === 0 && (
                <span
                  className="pointer-events-none absolute left-[3px] top-[2px] z-[6] font-mono text-[10px] font-bold leading-none opacity-85"
                  style={{ color: labelColor }}
                >
                  {orientation === "w" ? RANKS[row] : RANKS[7 - row]}
                </span>
              )}
              {effectiveCoordMode === "inside" && row === 7 && (
                <span
                  className="pointer-events-none absolute bottom-[2px] right-[3px] z-[6] font-mono text-[10px] font-bold leading-none opacity-85"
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

      {/* Layer 1.5: Procedural Material Finish Overlay (Wood / Marble / Glass) */}
      {finishOverlayClass && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-[5] ${finishOverlayClass}`}
        />
      )}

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
              {renderPieceGlyph(g.code, "h-[88%] w-[88%]")}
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
            {ripple.isMajorCapture && (
              <div
                key={`maj-${ripple.key}`}
                className="absolute left-0 top-0 flex h-[12.5%] w-[12.5%] items-center justify-center"
                style={{ transform: `translate3d(${toC.col * 100}%, ${toC.row * 100}%, 0)` }}
              >
                <div className="anim-major-shockwave h-[96%] w-[96%] rounded-full border-2 border-amber-300" />
              </div>
            )}
          </div>
        );
      })()}

      {/* Layer 3: Resting Piece Layer (pieces currently flying above render hidden until exact landing) */}
      <div className="pointer-events-none absolute inset-0 z-20">
        {tracked.map((tp) => {
          const { col, row } = sqToCoords(tp.sq, orientation);
          const isBeingDragged = effectiveDragState?.from === tp.sq;
          const isHiddenWhileFlying = Boolean(tp.inFlightKey);
          const isMovingPiece = lastMove && lastMove.to === tp.sq;

          return (
            <div
              key={tp.id}
              className="absolute left-0 top-0 flex h-[12.5%] w-[12.5%] items-center justify-center"
              style={{
                transform: `translate3d(${col * 100}%, ${row * 100}%, 0)`,
                opacity: isBeingDragged || isHiddenWhileFlying ? 0 : 1,
                zIndex: isMovingPiece ? 28 : 20,
              }}
            >
              {renderPieceGlyph(
                tp.code,
                effectiveCoordMode === "inside"
                  ? "h-[84%] w-[84%] drop-shadow-[0_2px_2px_rgba(0,0,0,0.22)]"
                  : "h-[88%] w-[88%] drop-shadow-[0_2px_2px_rgba(0,0,0,0.22)]"
              )}
            </div>
          );
        })}
      </div>

      {/* Layer 4: Animated SVG Arrow Layer (with L-shaped Knight paths & modifier colors) */}
      {allArrows.length > 0 && (
        <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full" viewBox="0 0 800 800">
          <defs>
            <marker id={`${arrowIdPrefix}-amber`} viewBox="0 0 10 10" refX="4" refY="5" markerWidth="3.3" markerHeight="3.3" orient="auto">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b" fillOpacity="0.9" />
            </marker>
            <marker id={`${arrowIdPrefix}-emerald`} viewBox="0 0 10 10" refX="4" refY="5" markerWidth="3.3" markerHeight="3.3" orient="auto">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" fillOpacity="0.94" />
            </marker>
            <marker id={`${arrowIdPrefix}-sky`} viewBox="0 0 10 10" refX="4" refY="5" markerWidth="3.3" markerHeight="3.3" orient="auto">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#0ea5e9" fillOpacity="0.92" />
            </marker>
            <marker id={`${arrowIdPrefix}-red`} viewBox="0 0 10 10" refX="4" refY="5" markerWidth="3.3" markerHeight="3.3" orient="auto">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#ef4444" fillOpacity="0.92" />
            </marker>
          </defs>
          {allArrows.map((a, idx) => {
            const { path } = buildArrowGeometry(a.from, a.to, orientation);
            const col = a.color ?? "#f59e0b";
            const markerId =
              col === "#10b981"
                ? `url(#${arrowIdPrefix}-emerald)`
                : col === "#0ea5e9"
                ? `url(#${arrowIdPrefix}-sky)`
                : col === "#ef4444"
                ? `url(#${arrowIdPrefix}-red)`
                : `url(#${arrowIdPrefix}-amber)`;
            return (
              <path
                key={`${a.from}-${a.to}-${col}-${idx}`}
                d={path}
                fill="none"
                pathLength={1}
                className="anim-arrow-draw"
                stroke={col}
                strokeWidth="15"
                strokeLinecap="round"
                strokeLinejoin="round"
                markerEnd={markerId}
              />
            );
          })}
        </svg>
      )}

      {/* Layer 4.5: Game Review Corner Classification Badge */}
      {reviewBadge && lastMove && (() => {
        const dest = sqToCoords(lastMove.to, orientation);
        return (
          <div
            key={`badge-${lastMove.from}-${lastMove.to}-${reviewBadge}`}
            className="pointer-events-none absolute left-0 top-0 z-35 flex h-[12.5%] w-[12.5%] items-start justify-end p-0.5"
            style={{ transform: `translate3d(${dest.col * 100}%, ${dest.row * 100}%, 0)` }}
          >
            <MoveBadge classification={reviewBadge} size="board" className="anim-badge-pop" />
          </div>
        );
      })()}

      {/* Layer 5: Floating Dragged Piece */}
      {effectiveDragState && (
        <div
          className="pointer-events-none absolute left-0 top-0 z-40 flex h-[12.5%] w-[12.5%] items-center justify-center"
          style={{
            transform: `translate3d(${effectiveDragState.x}px, ${effectiveDragState.y}px, 0) translate(-50%, -50%) scale(1.09)`,
          }}
        >
          {renderPieceGlyph(
            effectiveDragState.code,
            "h-[92%] w-[92%] drop-shadow-[0_10px_14px_rgba(0,0,0,0.38)]"
          )}
        </div>
      )}

      {/* Square Control Heatmap Hover Readout */}
      {showHeatmap && hoverSq && hoveredControl && (hoveredControl.white > 0 || hoveredControl.black > 0) && (
        <div className="pointer-events-none absolute left-2 top-2 z-40 rounded-lg bg-[#0b1019]/85 px-2 py-1 font-mono text-[10px] font-semibold text-white shadow-lg backdrop-blur-sm">
          <span className="uppercase">{hoverSq}</span>{" "}
          <span className="text-sky-300">W {hoveredControl.white}</span>
          {hoveredControl.whiteAttackers.length > 0 && (
            <span className="text-sky-200/75"> ({hoveredControl.whiteAttackers.slice(0, 3).join(",")})</span>
          )}{" "}
          · <span className="text-rose-300">B {hoveredControl.black}</span>
          {hoveredControl.blackAttackers.length > 0 && (
            <span className="text-rose-200/75"> ({hoveredControl.blackAttackers.slice(0, 3).join(",")})</span>
          )}
        </div>
      )}

      {/* Layer 6: Promotion Picker Overlay */}
      {pendingPromo && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPendingPromo(null);
          }}
          className="anim-backdrop-in absolute inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div className="anim-modal-in flex items-center gap-2 rounded-2xl bg-white p-3 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.62)] ring-1 ring-black/10 dark:bg-[#161e2e] dark:ring-white/10">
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
                className="btn-tactile flex h-16 w-16 items-center justify-center rounded-xl border border-slate-200 bg-[#f4f0e6] hover:border-emerald-500 hover:bg-emerald-50 dark:border-slate-600 dark:bg-[#e8e3d5]"
              >
                <ChessPiece
                  code={`${pendingPromo.color}${promo}` as PieceCode}
                  pieceSet={pieceSet}
                  className="h-14 w-14"
                />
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

      {/* Unclipped Top-Most Guided Path & Piece Flight Layer (ABOVE ALL board sections!) */}
      <MoveFlightOverlay
        flights={flights}
        orientation={orientation}
        renderPieceGlyph={renderPieceGlyph}
        onFlightLanded={handleFlightLanded}
        onFlightDone={handleFlightDone}
      />
    </div>
  );

  if (effectiveCoordMode !== "outside") {
    return boardSurface;
  }

  const ranks = orientation === "w" ? RANKS : [...RANKS].reverse();
  const files = orientation === "w" ? FILES : [...FILES].reverse();

  return (
    <div className="flex w-full flex-col gap-0.5">
      <div className="flex items-stretch gap-1">
        <div className="grid w-3.5 shrink-0 grid-rows-8 select-none text-center font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          {ranks.map((r) => (
            <span key={r} className="flex items-center justify-center leading-none">
              {r}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">{boardSurface}</div>
      </div>
      <div className="flex items-center gap-1">
        <span className="w-3.5 shrink-0" aria-hidden="true" />
        <div className="grid flex-1 grid-cols-8 select-none text-center font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          {files.map((f) => (
            <span key={f} className="leading-none">
              {f}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
