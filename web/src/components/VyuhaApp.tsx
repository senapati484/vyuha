"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Handshake,
  History,
  Lightbulb,
  Moon,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  Upload,
} from "lucide-react";
import { Arrow, ChessBoard } from "./ChessBoard";
import { ChessPiece, PieceCode } from "./pieces";
import { TracePanel } from "./TracePanel";
import { AdaptiveChart } from "./AdaptiveChart";
import { EvalBar } from "./EvalBar";
import {
  LADDER_BOTS,
  ReasoningTrace,
  SearchInfoMsg,
  StrengthConfig,
  WorkerResponse,
} from "@/engine/protocol";
import {
  AdaptiveState,
  createAdaptiveState,
  knobsForAdaptiveElo,
  stepAdaptiveElo,
} from "@/lib/adaptive";
import { lookupOpening } from "@/lib/openings";
import {
  classifyMove,
  cpToWinPct,
  GameReviewSummary,
  MoveClass,
  PlyReview,
  summarizeReview,
  winLossToAccuracy,
} from "@/lib/review";
import { deleteGame, listGames, SavedGame, saveGame } from "@/lib/storage";
import { playSound } from "@/lib/sounds";

interface TimeControl {
  label: string;
  baseSec: number; // 0 = unlimited
  incSec: number;
}

const TIME_CONTROLS: TimeControl[] = [
  { label: "Unlimited", baseSec: 0, incSec: 0 },
  { label: "1+0 Bullet", baseSec: 60, incSec: 0 },
  { label: "3+2 Blitz", baseSec: 180, incSec: 2 },
  { label: "5+0 Blitz", baseSec: 300, incSec: 0 },
  { label: "10+0 Rapid", baseSec: 600, incSec: 0 },
  { label: "15+10 Rapid", baseSec: 900, incSec: 10 },
];

const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START_COUNTS: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function getCapturedPieces(fen: string) {
  const placement = fen.split(" ")[0];
  const counts: Record<string, number> = {
    wp: 0, wn: 0, wb: 0, wr: 0, wq: 0,
    bp: 0, bn: 0, bb: 0, br: 0, bq: 0,
  };
  for (const ch of placement) {
    if (ch >= "1" && ch <= "8" || ch === "/") continue;
    const key = `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toLowerCase()}`;
    if (key in counts) counts[key] += 1;
  }
  const order = ["q", "r", "b", "n", "p"];
  const whiteCaptured: PieceCode[] = []; // black pieces missing
  const blackCaptured: PieceCode[] = []; // white pieces missing
  let matWhite = 0;
  let matBlack = 0;
  for (const p of order) {
    const wCount = counts[`w${p}`];
    const bCount = counts[`b${p}`];
    matWhite += wCount * PIECE_VALUES[p];
    matBlack += bCount * PIECE_VALUES[p];
    for (let i = 0; i < Math.max(0, START_COUNTS[p] - bCount); i++) {
      whiteCaptured.push(`b${p}` as PieceCode);
    }
    for (let i = 0; i < Math.max(0, START_COUNTS[p] - wCount); i++) {
      blackCaptured.push(`w${p}` as PieceCode);
    }
  }
  return { whiteCaptured, blackCaptured, diff: matWhite - matBlack };
}

function findCheckSquare(chess: Chess): string | null {
  if (!chess.inCheck()) return null;
  const turn = chess.turn();
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (cell && cell.type === "k" && cell.color === turn) {
        return cell.square;
      }
    }
  }
  return null;
}

function formatScore(score: number, mate: number | null, sideToMove: "w" | "b"): string {
  if (mate !== null) {
    const whiteMate = sideToMove === "w" ? mate : -mate;
    return whiteMate > 0 ? `#${whiteMate}` : `-#${Math.abs(whiteMate)}`;
  }
  const whiteCp = sideToMove === "w" ? score : -score;
  const pawns = (whiteCp / 100).toFixed(2);
  return whiteCp > 0 ? `+${pawns}` : pawns;
}

export function VyuhaApp() {
  const [dark, setDark] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [engineReady, setEngineReady] = useState(false);
  const [engineLoadMs, setEngineLoadMs] = useState<number | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [orientation, setOrientation] = useState<"w" | "b">("w");
  const [bot, setBot] = useState<StrengthConfig>(() => LADDER_BOTS.find((b) => b.id === "ananya") ?? LADDER_BOTS[7] ?? LADDER_BOTS[0]);
  const [tc, setTc] = useState<TimeControl>(TIME_CONTROLS[4]);

  const [startFen, setStartFen] = useState<string>("startpos");
  const [uciMoves, setUciMoves] = useState<string[]>([]);
  const [sanMoves, setSanMoves] = useState<string[]>([]);
  const [fens, setFens] = useState<string[]>(() => [new Chess().fen()]);
  const [viewPly, setViewPly] = useState<number>(0);

  const [whiteSec, setWhiteSec] = useState<number>(TIME_CONTROLS[4].baseSec);
  const [blackSec, setBlackSec] = useState<number>(TIME_CONTROLS[4].baseSec);
  const [gameOverText, setGameOverText] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [liveInfo, setLiveInfo] = useState<SearchInfoMsg | null>(null);
  const [hintArrow, setHintArrow] = useState<Arrow | null>(null);

  const [showNewGame, setShowNewGame] = useState(false);
  const [modalColor, setModalColor] = useState<"w" | "b" | "random">("w");
  const [modalBot, setModalBot] = useState<StrengthConfig>(() => LADDER_BOTS.find((b) => b.id === "ananya") ?? LADDER_BOTS[0]);
  const [modalTc, setModalTc] = useState<TimeControl>(TIME_CONTROLS[4]);
  const [modalAdaptive, setModalAdaptive] = useState(false);

  const [trace, setTrace] = useState<ReasoningTrace | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [adaptive, setAdaptive] = useState<AdaptiveState>(() => createAdaptiveState(false, 1320));

  const [review, setReview] = useState<GameReviewSummary | null>(null);
  const [reviewProgress, setReviewProgress] = useState<{ cur: number; total: number } | null>(null);
  const [showSaved, setShowSaved] = useState(false);
  const [savedGames, setSavedGames] = useState<SavedGame[]>([]);
  const [announcement, setAnnouncement] = useState("");

  const [pgnInput, setPgnInput] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const reqPurposeRef = useRef<"bot" | "hint" | "review">("bot");
  const reviewStateRef = useRef<{
    active: boolean;
    plyIdx: number;
    prevWhiteCp: number;
    prevMate: number | null;
    prevBest: string;
    plies: PlyReview[];
  } | null>(null);
  const traceReqIdRef = useRef(0);
  const soundRef = useRef(soundOn);
  const startFenRef = useRef(startFen);
  const uciMovesRef = useRef(uciMoves);
  const playerColorRef = useRef(playerColor);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);
  useEffect(() => {
    startFenRef.current = startFen;
  }, [startFen]);
  useEffect(() => {
    uciMovesRef.current = uciMoves;
  }, [uciMoves]);
  useEffect(() => {
    playerColorRef.current = playerColor;
  }, [playerColor]);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2000);
  }, []);

  const currentFen = fens[fens.length - 1];
  const viewedFen = fens[viewPly] ?? currentFen;
  const chessNow = useMemo(() => new Chess(currentFen), [currentFen]);
  const chessViewed = useMemo(() => new Chess(viewedFen), [viewedFen]);
  const isAtLatest = viewPly === fens.length - 1;
  const isGameActive = !gameOverText && !chessNow.isGameOver();

  const lastMove = useMemo(() => {
    if (viewPly === 0) return null;
    const u = uciMoves[viewPly - 1];
    if (!u) return null;
    return { from: u.slice(0, 2), to: u.slice(2, 4) };
  }, [uciMoves, viewPly]);

  const opening = useMemo(() => lookupOpening(uciMoves.slice(0, Math.max(viewPly, 14))), [uciMoves, viewPly]);
  const currentPlyReview = useMemo(
    () => (review && viewPly > 0 ? review.plies.find((p) => p.ply === viewPly) ?? null : null),
    [review, viewPly]
  );

  const evalBarData = useMemo(() => {
    if (currentPlyReview) {
      return { whiteCp: currentPlyReview.evalAfterWhiteCp, mateWhite: currentPlyReview.mateWhite };
    }
    if (liveInfo) {
      const stmWhite = chessNow.turn() === "w";
      return {
        whiteCp: stmWhite ? liveInfo.score : -liveInfo.score,
        mateWhite: liveInfo.mate !== null ? (stmWhite ? liveInfo.mate : -liveInfo.mate) : null,
      };
    }
    return { whiteCp: 0, mateWhite: null };
  }, [currentPlyReview, liveInfo, chessNow]);

  const effectiveHintArrow = useMemo(() => {
    if (hintArrow) return hintArrow;
    if (currentPlyReview && currentPlyReview.bestUci.length >= 4 && currentPlyReview.bestUci !== currentPlyReview.uci) {
      return { from: currentPlyReview.bestUci.slice(0, 2), to: currentPlyReview.bestUci.slice(2, 4), color: "#10b981" };
    }
    return null;
  }, [hintArrow, currentPlyReview]);

  const captured = useMemo(() => getCapturedPieces(viewedFen), [viewedFen]);
  const checkSquare = useMemo(() => findCheckSquare(chessViewed), [chessViewed]);

  const applyMoveToState = useCallback(
    (from: string, to: string, promotion?: string, isBot = false): boolean => {
      const c = new Chess(fens[fens.length - 1]);
      let res;
      try {
        res = c.move({ from, to, promotion: promotion || undefined });
      } catch {
        return false;
      }
      if (!res) return false;

      const uci = `${res.from}${res.to}${res.promotion ?? ""}`;
      const nextUci = [...uciMoves, uci];
      const nextSan = [...sanMoves, res.san];
      const nextFens = [...fens, c.fen()];

      setUciMoves(nextUci);
      setSanMoves(nextSan);
      setFens(nextFens);
      setViewPly(nextFens.length - 1);
      setHintArrow(null);

      // Add clock increment to the side that just moved.
      if (tc.baseSec > 0 && tc.incSec > 0) {
        if (res.color === "w") setWhiteSec((s) => s + tc.incSec);
        else setBlackSec((s) => s + tc.incSec);
      }

      if (c.isGameOver()) {
        let resultText = "Draw by 50-move rule";
        if (c.isCheckmate()) {
          resultText = res.color === "w" ? "Checkmate — White wins!" : "Checkmate — Black wins!";
        } else if (c.isStalemate()) {
          resultText = "Draw by stalemate";
        } else if (c.isThreefoldRepetition()) {
          resultText = "Draw by threefold repetition";
        } else if (c.isInsufficientMaterial()) {
          resultText = "Draw by insufficient material";
        }
        setGameOverText(resultText);
        setAnnouncement(`${res.san}. ${resultText}`);
        const op = lookupOpening(nextUci);
        void saveGame({
          id: `${Date.now()}`,
          dateIso: new Date().toISOString(),
          opponentName: bot.name,
          opponentElo: bot.elo,
          playerColor,
          result: resultText,
          opening: op ? `${op.eco} ${op.name}` : undefined,
          pgn: c.pgn(),
          uciMoves: nextUci,
          sanMoves: nextSan,
          startFen,
        });
        playSound("gameover", soundRef.current);
      } else if (c.inCheck()) {
        setAnnouncement(`${res.san}, check.`);
        playSound("check", soundRef.current);
      } else if (res.promotion) {
        setAnnouncement(`${res.san}, promotion.`);
        playSound("promote", soundRef.current);
      } else if (res.flags.includes("k") || res.flags.includes("q")) {
        setAnnouncement(res.san);
        playSound("castle", soundRef.current);
      } else if (res.captured) {
        setAnnouncement(res.san);
        playSound("capture", soundRef.current);
      } else {
        setAnnouncement(res.san);
        playSound("move", soundRef.current);
      }

      if (isBot) {
        setThinking(false);
      }
      return true;
    },
    [fens, uciMoves, sanMoves, tc, bot.name, bot.elo, playerColor, startFen]
  );

  // Store latest callback in ref for Worker message handler.
  const applyRef = useRef(applyMoveToState);
  useEffect(() => {
    applyRef.current = applyMoveToState;
  }, [applyMoveToState]);

  // Boot Web Worker once.
  useEffect(() => {
    const worker = new Worker("/workers/engine-worker.js", { type: "module" });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === "ready") {
        setEngineReady(true);
        setEngineLoadMs(msg.loadMs);
      } else if (msg.type === "error") {
        setEngineError(msg.message);
        setThinking(false);
      } else if (msg.type === "info") {
        if (msg.reqId === reqIdRef.current) {
          setLiveInfo(msg);
        }
      } else if (msg.type === "trace") {
        if (msg.reqId === traceReqIdRef.current) {
          setTrace(msg.trace);
          setTraceLoading(false);
        }
      } else if (msg.type === "stopped") {
        setThinking(false);
      } else if (msg.type === "bestmove") {
        if (msg.reqId !== reqIdRef.current) return;
        setThinking(false);
        const bm = msg.bestMove;
        if (!bm || bm === "0000" || bm.length < 4) return;
        if (reqPurposeRef.current === "review" && reviewStateRef.current?.active) {
          const rs = reviewStateRef.current;
          const total = uciMovesRef.current.length;
          // Evaluate the position *after* ply `rs.plyIdx`.
          const stmWhite = (rs.plyIdx % 2) === 0;
          const whiteCp = stmWhite ? msg.score : -msg.score;
          const mateWhite = msg.mate !== null ? (stmWhite ? msg.mate : -msg.mate) : null;

          if (rs.plyIdx > 0) {
            const moveIdx = rs.plyIdx - 1;
            const mover: "w" | "b" = moveIdx % 2 === 0 ? "w" : "b";
            const wpBefore = cpToWinPct(rs.prevWhiteCp, rs.prevMate);
            const wpAfter = cpToWinPct(whiteCp, mateWhite);
            const winLoss = mover === "w" ? Math.max(0, wpBefore - wpAfter) : Math.max(0, wpAfter - wpBefore);
            const uciPlayed = uciMovesRef.current[moveIdx];
            const isTop = uciPlayed === rs.prevBest;
            rs.plies.push({
              ply: rs.plyIdx,
              san: "",
              uci: uciPlayed,
              color: mover,
              bestUci: rs.prevBest,
              evalBeforeWhiteCp: rs.prevWhiteCp,
              evalAfterWhiteCp: whiteCp,
              mateWhite,
              winPctLoss: Math.round(winLoss * 10) / 10,
              accuracy: winLossToAccuracy(winLoss),
              classification: classifyMove(winLoss, isTop),
            });
          }

          rs.prevWhiteCp = whiteCp;
          rs.prevMate = mateWhite;
          rs.prevBest = bm;

          if (rs.plyIdx < total) {
            rs.plyIdx += 1;
            setReviewProgress({ cur: rs.plyIdx, total });
            reqIdRef.current += 1;
            worker.postMessage({
              type: "go",
              reqId: reqIdRef.current,
              fen: startFenRef.current,
              moves: uciMovesRef.current.slice(0, rs.plyIdx),
              maxDepth: 5,
              maxNodes: 6000,
              thinkMs: 120,
            });
          } else {
            rs.active = false;
            setReviewProgress(null);
            setReview(summarizeReview(rs.plies));
            flashToast("Game review ready");
          }
          return;
        }

        if (reqPurposeRef.current === "hint") {
          setHintArrow({ from: bm.slice(0, 2), to: bm.slice(2, 4), color: "#10b981" });
          flashToast(`Hint: ${bm}`);
        } else {
          // Request verified reasoning trace for the bot's move before applying.
          const preMoves = [...uciMovesRef.current];
          const preFen = startFenRef.current;
          traceReqIdRef.current += 1;
          setTraceLoading(true);
          worker.postMessage({
            type: "explain",
            reqId: traceReqIdRef.current,
            fen: preFen,
            moves: preMoves,
            moveUci: bm,
            depth: 2,
          });
          // Update adaptive mode using score from *player's* perspective.
          const botEdgeCp = msg.mate !== null ? (msg.mate > 0 ? 800 : -800) : msg.score;
          setAdaptive((prev) => (prev.enabled ? stepAdaptiveElo(prev, -botEdgeCp) : prev));

          const from = bm.slice(0, 2);
          const to = bm.slice(2, 4);
          const promo = bm.length > 4 ? bm[4] : undefined;
          applyRef.current(from, to, promo, true);
        }
      }
    };

    worker.postMessage({ type: "init" });
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [flashToast]);

  // Trigger bot move whenever it's the bot's turn.
  useEffect(() => {
    if (!engineReady || !isGameActive) return;
    if (chessNow.turn() === playerColor) return;
    const worker = workerRef.current;
    if (!worker) return;

    reqIdRef.current += 1;
    reqPurposeRef.current = "bot";
    setThinking(true);
    const activeElo = adaptive.enabled ? adaptive.currentElo : bot.elo;
    const activeKnobs = adaptive.enabled ? knobsForAdaptiveElo(activeElo) : bot;
    worker.postMessage({
      type: "go",
      reqId: reqIdRef.current,
      fen: startFen,
      moves: uciMoves,
      maxDepth: activeKnobs.maxDepth,
      maxNodes: activeKnobs.maxNodes,
      thinkMs: activeKnobs.thinkMs,
      noiseCp: activeKnobs.noiseCp,
      multipv: activeKnobs.multipv,
      tempCp: activeKnobs.tempCp,
      mistakeElo: activeElo < 1900 ? activeElo : 0,
    });
  }, [engineReady, isGameActive, chessNow, playerColor, startFen, uciMoves, bot, adaptive]);

  // Clock ticking.
  useEffect(() => {
    if (!isGameActive || tc.baseSec === 0 || uciMoves.length === 0) return;
    const turn = chessNow.turn();
    const timer = setInterval(() => {
      if (turn === "w") {
        setWhiteSec((s) => {
          if (s <= 1) {
            setGameOverText("Time out — Black wins!");
            playSound("gameover", soundRef.current);
            workerRef.current?.postMessage({ type: "stop" });
            return 0;
          }
          return s - 1;
        });
      } else {
        setBlackSec((s) => {
          if (s <= 1) {
            setGameOverText("Time out — White wins!");
            playSound("gameover", soundRef.current);
            workerRef.current?.postMessage({ type: "stop" });
            return 0;
          }
          return s - 1;
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isGameActive, tc.baseSec, uciMoves.length, chessNow]);

  const stopSearch = () => {
    reqIdRef.current += 1;
    workerRef.current?.postMessage({ type: "stop" });
    setThinking(false);
  };

  const startNewGame = (
    colorChoice: "w" | "b" | "random",
    chosenBot: StrengthConfig,
    chosenTc: TimeControl,
    enableAdaptive = false
  ) => {
    stopSearch();
    const resolved: "w" | "b" = colorChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : colorChoice;
    setPlayerColor(resolved);
    setOrientation(resolved);
    setBot(chosenBot);
    setTc(chosenTc);
    setStartFen("startpos");
    setUciMoves([]);
    setSanMoves([]);
    setFens([new Chess().fen()]);
    setViewPly(0);
    setWhiteSec(chosenTc.baseSec);
    setBlackSec(chosenTc.baseSec);
    setGameOverText(null);
    setLiveInfo(null);
    setHintArrow(null);
    setTrace(null);
    setTraceLoading(false);
    setReview(null);
    setReviewProgress(null);
    reviewStateRef.current = null;
    setAdaptive(createAdaptiveState(enableAdaptive, chosenBot.elo));
    setShowNewGame(false);
    workerRef.current?.postMessage({ type: "newGame" });
  };

  const handlePlayerMove = (from: string, to: string, promotion?: string): boolean => {
    if (!isAtLatest || !isGameActive || chessNow.turn() !== playerColor) return false;
    return applyMoveToState(from, to, promotion, false);
  };

  const handleTakeback = () => {
    if (uciMoves.length === 0) return;
    stopSearch();
    const popCount = chessNow.turn() === playerColor && uciMoves.length >= 2 ? 2 : 1;
    const nextLen = Math.max(0, uciMoves.length - popCount);
    setUciMoves(uciMoves.slice(0, nextLen));
    setSanMoves(sanMoves.slice(0, nextLen));
    setFens(fens.slice(0, nextLen + 1));
    setViewPly(nextLen);
    setGameOverText(null);
    setHintArrow(null);
  };

  const handleHint = () => {
    if (!engineReady || !isGameActive || chessNow.turn() !== playerColor || !workerRef.current) return;
    reqIdRef.current += 1;
    reqPurposeRef.current = "hint";
    setThinking(true);
    workerRef.current.postMessage({
      type: "go",
      reqId: reqIdRef.current,
      fen: startFen,
      moves: uciMoves,
      maxDepth: 10,
      maxNodes: 150000,
      thinkMs: 900,
    });
  };

  const handleStartReview = () => {
    if (!engineReady || uciMoves.length === 0 || !workerRef.current) return;
    stopSearch();
    reviewStateRef.current = {
      active: true,
      plyIdx: 0,
      prevWhiteCp: 0,
      prevMate: null,
      prevBest: "",
      plies: [],
    };
    setReview(null);
    setReviewProgress({ cur: 0, total: uciMoves.length });
    reqIdRef.current += 1;
    reqPurposeRef.current = "review";
    workerRef.current.postMessage({
      type: "go",
      reqId: reqIdRef.current,
      fen: startFen,
      moves: [],
      maxDepth: 5,
      maxNodes: 6000,
      thinkMs: 120,
    });
  };

  const handleOpenSaved = async () => {
    const games = await listGames();
    setSavedGames(games);
    setShowSaved(true);
  };

  // Keyboard shortcuts (ignored while typing inside inputs).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft") setViewPly((p) => Math.max(0, p - 1));
      else if (e.key === "ArrowRight") setViewPly((p) => Math.min(fens.length - 1, p + 1));
      else if (e.key === "Home") setViewPly(0);
      else if (e.key === "End") setViewPly(fens.length - 1);
      else if (e.key.toLowerCase() === "f") setOrientation((o) => (o === "w" ? "b" : "w"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fens.length]);

  const classColor: Record<MoveClass, string> = {
    best: "text-emerald-600 dark:text-emerald-400",
    excellent: "text-teal-600 dark:text-teal-400",
    good: "text-sky-600 dark:text-sky-400",
    inaccuracy: "text-amber-600 dark:text-amber-400",
    mistake: "text-orange-600 dark:text-orange-400",
    blunder: "text-red-600 dark:text-red-400",
  };

  const handleCopyPgn = async () => {
    const c = startFen === "startpos" ? new Chess() : new Chess(startFen);
    for (const s of sanMoves) c.move(s);
    await navigator.clipboard.writeText(c.pgn());
    flashToast("PGN copied");
  };

  const handleCopyFen = async () => {
    await navigator.clipboard.writeText(viewedFen);
    flashToast("FEN copied");
  };

  const handleImport = () => {
    const text = pgnInput.trim();
    if (!text) return;
    try {
      const c = new Chess();
      if (text.includes("/") && text.split(" ").length >= 4) {
        c.load(text);
        stopSearch();
        setStartFen(c.fen());
        setUciMoves([]);
        setSanMoves([]);
        setFens([c.fen()]);
        setViewPly(0);
        setGameOverText(null);
        setHintArrow(null);
        flashToast("FEN loaded");
      } else {
        c.loadPgn(text);
        const hist = c.history({ verbose: true });
        const replay = new Chess();
        const nextFens = [replay.fen()];
        const nextUci: string[] = [];
        const nextSan: string[] = [];
        for (const m of hist) {
          replay.move(m);
          nextFens.push(replay.fen());
          nextUci.push(`${m.from}${m.to}${m.promotion ?? ""}`);
          nextSan.push(m.san);
        }
        stopSearch();
        setStartFen("startpos");
        setUciMoves(nextUci);
        setSanMoves(nextSan);
        setFens(nextFens);
        setViewPly(nextFens.length - 1);
        setGameOverText(null);
        setHintArrow(null);
        flashToast("PGN loaded");
      }
      setPgnInput("");
    } catch {
      flashToast("Invalid PGN or FEN");
    }
  };

  const moveRows = useMemo(() => {
    const rows: { num: number; w: string; b?: string; wPly: number; bPly?: number }[] = [];
    for (let i = 0; i < sanMoves.length; i += 2) {
      rows.push({
        num: Math.floor(i / 2) + 1,
        w: sanMoves[i],
        wPly: i + 1,
        b: sanMoves[i + 1],
        bPly: sanMoves[i + 1] ? i + 2 : undefined,
      });
    }
    return rows;
  }, [sanMoves]);

  const topColor: "w" | "b" = orientation === "w" ? "b" : "w";
  const bottomColor: "w" | "b" = orientation;
  const topIsBot = topColor !== playerColor;
  const bottomIsBot = bottomColor !== playerColor;

  const renderStrip = (side: "w" | "b", isBot: boolean) => {
    const pieces = side === "w" ? captured.whiteCaptured : captured.blackCaptured;
    const adv = side === "w" ? captured.diff : -captured.diff;
    const clock = side === "w" ? whiteSec : blackSec;
    const isTurn = isGameActive && chessNow.turn() === side;

    return (
      <div className="flex items-center justify-between rounded-lg bg-white/80 px-3 py-2 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900/90 dark:ring-slate-800">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
            style={{ backgroundColor: isBot ? bot.accent : "#475569" }}
          >
            {isBot ? bot.avatar : "Y"}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold leading-tight">
              <span className="truncate">{isBot ? bot.name : "You"}</span>
              {isBot && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  {adaptive.enabled ? `~${adaptive.currentElo}` : bot.elo}
                </span>
              )}
              {isBot && thinking && isTurn && (
                <span className="ml-1 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              )}
            </div>
            <div className="flex h-4 items-center gap-0.5">
              {pieces.slice(0, 12).map((p, idx) => (
                <ChessPiece key={`${p}-${idx}`} code={p} className="h-3.5 w-3.5" />
              ))}
              {adv > 0 && (
                <span className="ml-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  +{adv}
                </span>
              )}
            </div>
          </div>
        </div>
        {tc.baseSec > 0 && (
          <div
            className={`rounded-md px-2.5 py-1 font-mono text-sm font-bold tabular-nums ${
              isTurn
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {formatClock(clock)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={dark ? "dark" : ""}>
      <div className="min-h-screen bg-[#f4f5f7] text-slate-900 transition-colors dark:bg-[#0c1320] dark:text-slate-100">
        {/* Top Bar */}
        <header className="border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-950/70">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400" aria-hidden="true">
                व्यूह
              </span>
              <div className="leading-tight">
                <h1 className="text-base font-bold tracking-tight">Vyuha</h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {engineError
                    ? `Engine error`
                    : engineReady
                    ? `WASM Ready (${engineLoadMs}ms)`
                    : "Loading engine…"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Saved games"
                title="Saved games"
                onClick={() => void handleOpenSaved()}
                className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <History className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Toggle sound"
                onClick={() => setSoundOn((s) => !s)}
                className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 opacity-50" />}
              </button>
              <button
                type="button"
                aria-label="Toggle theme"
                onClick={() => setDark((d) => !d)}
                className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalColor(playerColor);
                  setModalBot(bot);
                  setModalTc(tc);
                  setShowNewGame(true);
                }}
                className="ml-1 flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                <Plus className="h-4 w-4" />
                New Game
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-3 py-4 lg:grid-cols-[minmax(0,620px)_360px] lg:justify-center lg:gap-6 lg:py-6">
          {/* Board Column */}
          <section className="flex flex-col gap-2.5">
            {renderStrip(topColor, topIsBot)}

            <div className="relative flex gap-2">
              <EvalBar
                whiteCp={evalBarData.whiteCp}
                mateWhite={evalBarData.mateWhite}
                orientation={orientation}
              />
              <div className="relative flex-1">
                <ChessBoard
                  fen={viewedFen}
                  orientation={orientation}
                  interactive={isAtLatest && isGameActive && chessNow.turn() === playerColor}
                  lastMove={lastMove}
                  checkSquare={checkSquare}
                  hintArrow={effectiveHintArrow}
                  onMove={handlePlayerMove}
                />

                {/* Result Banner */}
                {gameOverText && (
                  <div className="absolute inset-x-4 top-1/2 z-30 -translate-y-1/2 rounded-xl bg-white/95 p-4 text-center shadow-2xl ring-1 ring-slate-200 backdrop-blur dark:bg-slate-900/95 dark:ring-slate-700">
                    <p className="text-lg font-bold">{gameOverText}</p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => startNewGame(playerColor === "w" ? "b" : "w", bot, tc, adaptive.enabled)}
                        className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500"
                      >
                        Rematch
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGameOverText(null);
                          handleStartReview();
                        }}
                        className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-sky-500"
                      >
                        Review Game
                      </button>
                      <button
                        type="button"
                        onClick={() => setGameOverText(null)}
                        className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-100"
                      >
                        Board
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {renderStrip(bottomColor, bottomIsBot)}
          </section>

          {/* Right Sidebar */}
          <aside className="flex flex-col gap-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            {/* Engine Thinking Bar */}
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950/70">
              <div className="flex items-center justify-between font-mono">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {liveInfo ? formatScore(liveInfo.score, liveInfo.mate, chessNow.turn()) : "0.00"}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {liveInfo
                    ? `d${liveInfo.depth}/${liveInfo.seldepth} · ${(liveInfo.nps / 1000).toFixed(0)}k NPS`
                    : "Ready"}
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {liveInfo?.pv?.length ? liveInfo.pv.slice(0, 6).join(" ") : "No line yet"}
              </p>
            </div>

            {adaptive.enabled && (
              <AdaptiveChart
                history={adaptive.history}
                minElo={adaptive.minElo}
                maxElo={adaptive.maxElo}
              />
            )}

            <TracePanel
              trace={trace}
              loading={traceLoading}
              canExplain={engineReady && uciMoves.length > 0}
              onExplainLatest={() => {
                if (!workerRef.current || uciMoves.length === 0) return;
                traceReqIdRef.current += 1;
                setTraceLoading(true);
                workerRef.current.postMessage({
                  type: "explain",
                  reqId: traceReqIdRef.current,
                  fen: startFen,
                  moves: uciMoves.slice(0, -1),
                  moveUci: uciMoves[uciMoves.length - 1],
                  depth: 2,
                });
              }}
            />

            {/* Opening Badge & Screen Reader Announcer */}
            <div className="sr-only" aria-live="polite" aria-atomic="true">
              {announcement}
            </div>
            {opening && (
              <div className="flex items-center justify-between rounded-lg bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                <span className="truncate">{opening.name}</span>
                <span className="ml-2 font-mono opacity-80">{opening.eco}</span>
              </div>
            )}

            {/* Game Review Accuracy Summary */}
            {(review || reviewProgress) && (
              <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 px-2.5 py-2 text-xs">
                {reviewProgress ? (
                  <p className="font-medium text-sky-700 dark:text-sky-300">
                    Reviewing ply {reviewProgress.cur}/{reviewProgress.total}…
                  </p>
                ) : (
                  review && (
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sky-800 dark:text-sky-300">
                        Accuracy
                      </span>
                      <span className="font-mono text-[11px]">
                        W <b>{review.whiteAccuracy}%</b> · B <b>{review.blackAccuracy}%</b>
                      </span>
                    </div>
                  )
                )}
                {currentPlyReview && (
                  <p className={`mt-1 text-[11px] font-medium ${classColor[currentPlyReview.classification]}`}>
                    Ply {currentPlyReview.ply}: {currentPlyReview.classification}
                    {currentPlyReview.winPctLoss > 0.5 ? ` (−${currentPlyReview.winPctLoss}% win)` : ""}
                  </p>
                )}
              </div>
            )}

            {/* Move List */}
            <div className="flex max-h-64 min-h-40 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="flex-1 overflow-y-auto p-1.5">
                {moveRows.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Make a move to begin
                  </p>
                ) : (
                  <div className="grid grid-cols-[2.2rem_1fr_1fr] gap-y-0.5 text-sm">
                    {moveRows.map((row) => (
                      <React.Fragment key={row.num}>
                        <span className="px-1 py-0.5 text-right font-mono text-xs text-slate-400">
                          {row.num}.
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewPly(row.wPly)}
                          className={`rounded px-2 py-0.5 text-left font-medium ${
                            viewPly === row.wPly
                              ? "bg-emerald-600 text-white"
                              : review?.plies.find((p) => p.ply === row.wPly)
                              ? `${classColor[review.plies.find((p) => p.ply === row.wPly)!.classification]} hover:bg-slate-100 dark:hover:bg-slate-800`
                              : "hover:bg-slate-100 dark:hover:bg-slate-800"
                          }`}
                        >
                          {row.w}
                        </button>
                        {row.b && row.bPly ? (
                          <button
                            type="button"
                            onClick={() => setViewPly(row.bPly!)}
                            className={`rounded px-2 py-0.5 text-left font-medium ${
                              viewPly === row.bPly
                                ? "bg-emerald-600 text-white"
                                : review?.plies.find((p) => p.ply === row.bPly)
                                ? `${classColor[review.plies.find((p) => p.ply === row.bPly)!.classification]} hover:bg-slate-100 dark:hover:bg-slate-800`
                                : "hover:bg-slate-100 dark:hover:bg-slate-800"
                            }`}
                          >
                            {row.b}
                          </button>
                        ) : (
                          <span />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>

              {/* Navigation Controls */}
              <div className="flex items-center justify-around border-t border-slate-200 bg-slate-50 py-1 dark:border-slate-800 dark:bg-slate-950/60">
                <button type="button" aria-label="First move" onClick={() => setViewPly(0)} className="rounded p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800">
                  <ChevronFirst className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Previous move" onClick={() => setViewPly((p) => Math.max(0, p - 1))} className="rounded p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Next move" onClick={() => setViewPly((p) => Math.min(fens.length - 1, p + 1))} className="rounded p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800">
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Latest move" onClick={() => setViewPly(fens.length - 1)} className="rounded p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800">
                  <ChevronLast className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-5 gap-1.5">
              <button
                type="button"
                title="Hint"
                aria-label="Hint"
                onClick={handleHint}
                disabled={!engineReady || !isGameActive || chessNow.turn() !== playerColor}
                className="flex flex-col items-center rounded-lg bg-slate-100 py-2 text-[10px] font-medium hover:bg-slate-200 disabled:opacity-40 dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                <Lightbulb className="mb-0.5 h-4 w-4" />
                Hint
              </button>
              <button
                type="button"
                title="Takeback"
                aria-label="Takeback"
                onClick={handleTakeback}
                disabled={uciMoves.length === 0}
                className="flex flex-col items-center rounded-lg bg-slate-100 py-2 text-[10px] font-medium hover:bg-slate-200 disabled:opacity-40 dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                <Undo2 className="mb-0.5 h-4 w-4" />
                Undo
              </button>
              <button
                type="button"
                title="Flip board"
                aria-label="Flip board"
                onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
                className="flex flex-col items-center rounded-lg bg-slate-100 py-2 text-[10px] font-medium hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                <RotateCcw className="mb-0.5 h-4 w-4" />
                Flip
              </button>
              <button
                type="button"
                title="Offer draw"
                aria-label="Offer draw"
                onClick={() => {
                  if (!isGameActive) return;
                  stopSearch();
                  setGameOverText("Draw by agreement");
                  playSound("gameover", soundRef.current);
                }}
                disabled={!isGameActive}
                className="flex flex-col items-center rounded-lg bg-slate-100 py-2 text-[10px] font-medium hover:bg-slate-200 disabled:opacity-40 dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                <Handshake className="mb-0.5 h-4 w-4" />
                Draw
              </button>
              <button
                type="button"
                title="Resign"
                aria-label="Resign"
                onClick={() => {
                  if (!isGameActive) return;
                  stopSearch();
                  setGameOverText(playerColor === "w" ? "White resigned — Black wins!" : "Black resigned — White wins!");
                  playSound("gameover", soundRef.current);
                }}
                disabled={!isGameActive}
                className="flex flex-col items-center rounded-lg bg-red-50 py-2 text-[10px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-40 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-900/50"
              >
                <Flag className="mb-0.5 h-4 w-4" />
                Resign
              </button>
            </div>

            {/* PGN / FEN Copy & Import */}
            <div className="space-y-1.5 border-t border-slate-200 pt-2.5 dark:border-slate-800">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleStartReview}
                  disabled={!engineReady || uciMoves.length === 0 || Boolean(reviewProgress)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-sky-600/15 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-600/25 disabled:opacity-40 dark:text-sky-300"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Review
                </button>
                <button
                  type="button"
                  onClick={handleCopyPgn}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-100 py-1.5 text-xs font-medium hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  <Copy className="h-3.5 w-3.5" /> PGN
                </button>
                <button
                  type="button"
                  onClick={handleCopyFen}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-100 py-1.5 text-xs font-medium hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  <Copy className="h-3.5 w-3.5" /> FEN
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  value={pgnInput}
                  onChange={(e) => setPgnInput(e.target.value)}
                  placeholder="Paste FEN or PGN..."
                  aria-label="Import FEN or PGN"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-transparent px-2 py-1 text-xs outline-none focus:border-emerald-500 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={handleImport}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 dark:bg-slate-200 dark:text-slate-900"
                >
                  <Upload className="h-3 w-3" /> Load
                </button>
              </div>
            </div>

            {toast && (
              <p className="text-center text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {toast}
              </p>
            )}
            {engineError && (
              <p className="rounded bg-red-500/10 p-2 text-xs text-red-600 dark:text-red-400">
                {engineError}
              </p>
            )}
          </aside>
        </main>

        {/* Saved Games Modal (IndexedDB) */}
        {showSaved && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">Saved Games</h2>
                <button
                  type="button"
                  onClick={() => setShowSaved(false)}
                  className="rounded-lg px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Close
                </button>
              </div>
              <div className="mt-3 flex-1 space-y-2 overflow-y-auto">
                {savedGames.length === 0 ? (
                  <p className="py-8 text-center text-xs opacity-60">
                    Finished games are automatically saved here in IndexedDB.
                  </p>
                ) : (
                  savedGames.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          stopSearch();
                          const c = g.startFen === "startpos" ? new Chess() : new Chess(g.startFen);
                          const f = [c.fen()];
                          for (const s of g.sanMoves) {
                            c.move(s);
                            f.push(c.fen());
                          }
                          setStartFen(g.startFen);
                          setUciMoves(g.uciMoves);
                          setSanMoves(g.sanMoves);
                          setFens(f);
                          setViewPly(f.length - 1);
                          setGameOverText(null);
                          setReview(null);
                          setShowSaved(false);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate font-semibold">
                          vs {g.opponentName} ({g.opponentElo}) · {g.result}
                        </div>
                        <div className="truncate text-[10px] opacity-60">
                          {g.opening ? `${g.opening} · ` : ""}
                          {new Date(g.dateIso).toLocaleString()}
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label="Delete saved game"
                        onClick={async () => {
                          await deleteGame(g.id);
                          setSavedGames((prev) => prev.filter((x) => x.id !== g.id));
                        }}
                        className="ml-2 rounded p-1 text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* New Game Modal */}
        {showNewGame && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
              <h2 className="text-lg font-bold">New Game</h2>

              <div className="mt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Color</p>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {(["w", "random", "b"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setModalColor(c)}
                      className={`rounded-lg py-1.5 text-sm font-medium ring-1 ${
                        modalColor === c
                          ? "bg-emerald-600 text-white ring-emerald-600"
                          : "ring-slate-200 hover:bg-slate-100 dark:ring-slate-700 dark:hover:bg-slate-800"
                      }`}
                    >
                      {c === "w" ? "White" : c === "b" ? "Black" : "Random"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Time Control</p>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {TIME_CONTROLS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setModalTc(preset)}
                      className={`rounded-lg py-1.5 text-xs font-medium ring-1 ${
                        modalTc.label === preset.label
                          ? "bg-emerald-600 text-white ring-emerald-600"
                          : "ring-slate-200 hover:bg-slate-100 dark:ring-slate-700 dark:hover:bg-slate-800"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex min-h-0 flex-1 flex-col">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Choose Bot ({LADDER_BOTS.length} calibrated personalities)
                </p>
                <div className="mt-1.5 grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {LADDER_BOTS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setModalBot(b)}
                      className={`flex items-start gap-2.5 rounded-lg p-2 text-left text-xs ring-1 transition ${
                        modalBot.id === b.id
                          ? "bg-emerald-50 ring-2 ring-emerald-600 dark:bg-emerald-950/60"
                          : "ring-slate-200 hover:bg-slate-50 dark:ring-slate-700 dark:hover:bg-slate-800/70"
                      }`}
                    >
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
                        style={{ backgroundColor: b.accent }}
                      >
                        {b.avatar}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1 font-semibold">
                          <span className="truncate">{b.name}</span>
                          <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                            {b.elo}
                          </span>
                        </span>
                        <span className="block text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          {b.style}
                        </span>
                        <span className="mt-0.5 block line-clamp-2 text-[10px] opacity-70">
                          {b.description}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <label className="mt-3 flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
                <span>
                  <span className="font-semibold">Adaptive Mode</span>
                  <span className="block text-[10px] opacity-70">
                    Tracks game flow and shifts bot Elo ±50/move (±300 band)
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={modalAdaptive}
                  onChange={(e) => setModalAdaptive(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewGame(false)}
                  className="flex-1 rounded-lg bg-slate-100 py-2 text-sm font-medium hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => startNewGame(modalColor, modalBot, modalTc, modalAdaptive)}
                  className="flex-1 rounded-lg bg-emerald-600 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                >
                  Play {modalBot.name}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
