"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Chess } from "chess.js";
import {
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Handshake,
  History,
  Lightbulb,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
} from "lucide-react";
import { Arrow, ChessBoard, Premove } from "./ChessBoard";
import { MoveBadge, MOVE_BADGE_META } from "./MoveBadge";
import { ChessPiece, PieceCode } from "./pieces";
import { TracePanel } from "./TracePanel";
import { AdaptiveChart } from "./AdaptiveChart";
import { EvalBar } from "./EvalBar";
import { EvalChart } from "./EvalChart";
import { SettingsPopover } from "./SettingsPopover";
import { NewGameModal, TIME_CONTROLS, TimeControl } from "./NewGameModal";
import { SavedGamesModal } from "./SavedGamesModal";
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
import { BotMoment, pickBotLine } from "@/lib/botDialogue";
import {
  getPreferencesSnapshot,
  getServerPreferencesSnapshot,
  patchPreferences,
  subscribePreferences,
  UiPreferences,
} from "@/lib/preferences";
import {
  classifyMove,
  cpToWinPct,
  describeReviewedPly,
  GameReviewSummary,
  MoveClass,
  PlyReview,
  summarizeReview,
  winLossToAccuracy,
} from "@/lib/review";
import { deleteGame, listGames, SavedGame, saveGame } from "@/lib/storage";
import { playSound } from "@/lib/sounds";

type SidebarTab = "moves" | "why" | "review";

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
    if ((ch >= "1" && ch <= "8") || ch === "/") continue;
    const key = `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toLowerCase()}`;
    if (key in counts) counts[key] += 1;
  }
  const order = ["q", "r", "b", "n", "p"];
  const whiteCaptured: PieceCode[] = [];
  const blackCaptured: PieceCode[] = [];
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
    return whiteMate > 0 ? `M${whiteMate}` : `-M${Math.abs(whiteMate)}`;
  }
  const whiteCp = sideToMove === "w" ? score : -score;
  const pawns = (whiteCp / 100).toFixed(2);
  return whiteCp > 0 ? `+${pawns}` : pawns;
}

const CLASS_STYLE: Record<MoveClass, string> = {
  great: "text-sky-600 dark:text-sky-400",
  best: "text-emerald-700 dark:text-emerald-400",
  excellent: "text-teal-700 dark:text-teal-400",
  good: "text-slate-600 dark:text-slate-300",
  book: "text-amber-700 dark:text-amber-400",
  forced: "text-slate-500 dark:text-slate-400",
  inaccuracy: "text-amber-700 dark:text-amber-400",
  mistake: "text-orange-700 dark:text-orange-400",
  blunder: "text-red-700 dark:text-red-400",
};

const BREAKDOWN_ORDER: MoveClass[] = [
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "blunder",
];

const TABS: Array<{ id: SidebarTab; label: string }> = [
  { id: "moves", label: "Moves" },
  { id: "why", label: "Why?" },
  { id: "review", label: "Review" },
];

export function VyuhaApp() {
  const prefs = useSyncExternalStore(
    subscribePreferences,
    getPreferencesSnapshot,
    getServerPreferencesSnapshot
  );
  const [showSettings, setShowSettings] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>("moves");
  const [hasUnreadTrace, setHasUnreadTrace] = useState(false);
  const [showPgnTools, setShowPgnTools] = useState(false);
  const [premove, setPremove] = useState<Premove | null>(null);
  const [botSpeech, setBotSpeech] = useState<string | null>(() =>
    pickBotLine(LADDER_BOTS.find((b) => b.id === "ananya")?.elo ?? 1320, "start", 0)
  );

  const [engineReady, setEngineReady] = useState(false);
  const [engineLoadMs, setEngineLoadMs] = useState<number | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [orientation, setOrientation] = useState<"w" | "b">("w");
  const [bot, setBot] = useState<StrengthConfig>(() => LADDER_BOTS.find((b) => b.id === "ananya") ?? LADDER_BOTS[0]);
  const [tc, setTc] = useState<TimeControl>(TIME_CONTROLS[4]);

  const [startFen, setStartFen] = useState<string>("startpos");
  const [uciMoves, setUciMoves] = useState<string[]>([]);
  const [sanMoves, setSanMoves] = useState<string[]>([]);
  const [fens, setFens] = useState<string[]>(() => [new Chess().fen()]);
  const [viewPly, setViewPly] = useState<number>(0);

  const [whiteSec, setWhiteSec] = useState<number>(TIME_CONTROLS[4].baseSec);
  const [blackSec, setBlackSec] = useState<number>(TIME_CONTROLS[4].baseSec);
  const [gameResult, setGameResult] = useState<string | null>(null);
  const [showResultBanner, setShowResultBanner] = useState(false);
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
  const applyRef = useRef<((from: string, to: string, promotion?: string, isBot?: boolean) => boolean) | null>(null);
  const soundRef = useRef(prefs.soundOn);
  const animModeRef = useRef(prefs.animMode);
  const startFenRef = useRef(startFen);
  const uciMovesRef = useRef(uciMoves);
  const sanMovesRef = useRef(sanMoves);
  const fensRef = useRef(fens);
  const adaptiveRef = useRef(adaptive);
  const tcRef = useRef(tc);
  const premoveRef = useRef<Premove | null>(premove);
  const premoveTimerRef = useRef<number | null>(null);
  const botDelayTimerRef = useRef<number | null>(null);
  const lastPlayerMoveAtRef = useRef<number>(0);
  const activeTabRef = useRef(activeTab);
  const moveListScrollRef = useRef<HTMLDivElement>(null);

  const updatePrefs = useCallback((patch: Partial<UiPreferences>) => {
    patchPreferences(patch);
  }, []);

  useEffect(() => {
    soundRef.current = prefs.soundOn;
    animModeRef.current = prefs.animMode;
  }, [prefs.soundOn, prefs.animMode]);
  useEffect(() => {
    startFenRef.current = startFen;
  }, [startFen]);
  useEffect(() => {
    uciMovesRef.current = uciMoves;
  }, [uciMoves]);
  useEffect(() => {
    sanMovesRef.current = sanMoves;
  }, [sanMoves]);
  useEffect(() => {
    fensRef.current = fens;
  }, [fens]);
  useEffect(() => {
    adaptiveRef.current = adaptive;
  }, [adaptive]);
  useEffect(() => {
    tcRef.current = tc;
  }, [tc]);
  useEffect(() => {
    premoveRef.current = premove;
  }, [premove]);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const selectTab = useCallback((tab: SidebarTab) => {
    setActiveTab(tab);
    if (tab === "why") setHasUnreadTrace(false);
  }, []);

  // Auto-scroll move list to active ply.
  useEffect(() => {
    const el = moveListScrollRef.current;
    if (el && viewPly === fens.length - 1) {
      el.scrollTop = el.scrollHeight;
    }
  }, [viewPly, fens.length]);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2000);
  }, []);

  const currentFen = fens[fens.length - 1];
  const viewedFen = fens[viewPly] ?? currentFen;
  const chessNow = useMemo(() => new Chess(currentFen), [currentFen]);
  const chessViewed = useMemo(() => new Chess(viewedFen), [viewedFen]);
  const isAtLatest = viewPly === fens.length - 1;
  const isGameActive = !gameResult && !chessNow.isGameOver();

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

  const viewedTerminal = useMemo(() => {
    if (!chessViewed.isGameOver()) return null;
    if (chessViewed.isCheckmate()) {
      return chessViewed.turn() === "w"
        ? { whiteCp: -100000, label: "0-1" }
        : { whiteCp: 100000, label: "1-0" };
    }
    return { whiteCp: 0, label: "½-½" };
  }, [chessViewed]);

  const evalBarData = useMemo(() => {
    if (viewedTerminal) {
      return { whiteCp: viewedTerminal.whiteCp, mateWhite: null, terminalLabel: viewedTerminal.label };
    }
    if (currentPlyReview) {
      return {
        whiteCp: currentPlyReview.evalAfterWhiteCp,
        mateWhite: currentPlyReview.mateWhite,
        terminalLabel: null,
      };
    }
    if (isAtLatest && liveInfo) {
      const stmWhite = chessNow.turn() === "w";
      return {
        whiteCp: stmWhite ? liveInfo.score : -liveInfo.score,
        mateWhite: liveInfo.mate !== null ? (stmWhite ? liveInfo.mate : -liveInfo.mate) : null,
        terminalLabel: null,
      };
    }
    return { whiteCp: 0, mateWhite: null, terminalLabel: null };
  }, [viewedTerminal, currentPlyReview, isAtLatest, liveInfo, chessNow]);

  const persistFinishedGame = useCallback(
    (resultText: string, movesUci: string[], movesSan: string[], fenStart: string) => {
      if (movesUci.length === 0) return;
      const replay = fenStart === "startpos" ? new Chess() : new Chess(fenStart);
      for (const s of movesSan) {
        try {
          replay.move(s);
        } catch {
          break;
        }
      }
      const op = lookupOpening(movesUci);
      void saveGame({
        id: `${Date.now()}`,
        dateIso: new Date().toISOString(),
        opponentName: bot.name,
        opponentElo: bot.elo,
        playerColor,
        result: resultText,
        opening: op ? `${op.eco} ${op.name}` : undefined,
        pgn: replay.pgn(),
        uciMoves: movesUci,
        sanMoves: movesSan,
        startFen: fenStart,
      });
    },
    [bot.name, bot.elo, playerColor]
  );

  const persistRef = useRef(persistFinishedGame);
  useEffect(() => {
    persistRef.current = persistFinishedGame;
  }, [persistFinishedGame]);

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

      if (tc.baseSec > 0 && tc.incSec > 0) {
        if (res.color === "w") setWhiteSec((s) => s + tc.incSec);
        else setBlackSec((s) => s + tc.incSec);
      }

      if (!isBot) {
        lastPlayerMoveAtRef.current = performance.now();
      }

      // Align sound cue with landing beat of piece glide (normal 260ms, snappy 130ms, off 0ms).
      const soundDelay = animModeRef.current === "normal" ? 190 : animModeRef.current === "snappy" ? 90 : 0;
      const emitSound = (kind: Parameters<typeof playSound>[0]) => {
        if (soundDelay === 0) playSound(kind, soundRef.current);
        else setTimeout(() => playSound(kind, soundRef.current), soundDelay);
      };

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
        setGameResult(resultText);
        setShowResultBanner(true);
        setPremove(null);
        setAnnouncement(`${res.san}. ${resultText}`);
        const endMoment: BotMoment = c.isCheckmate()
          ? res.color === playerColor
            ? "player_won"
            : "bot_won"
          : "draw";
        setBotSpeech(pickBotLine(bot.elo, endMoment, nextUci.length));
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
        emitSound("gameover");
      } else if (c.inCheck()) {
        setAnnouncement(`${res.san}, check.`);
        setBotSpeech(pickBotLine(bot.elo, isBot ? "bot_check" : "player_check", nextUci.length));
        emitSound("check");
      } else if (res.promotion) {
        setAnnouncement(`${res.san}, promotion.`);
        setBotSpeech(pickBotLine(bot.elo, "promote", nextUci.length));
        emitSound("promote");
      } else if (res.flags.includes("k") || res.flags.includes("q")) {
        setAnnouncement(res.san);
        setBotSpeech(pickBotLine(bot.elo, "castle", nextUci.length));
        emitSound("castle");
      } else if (res.captured) {
        setAnnouncement(res.san);
        if (res.captured === "q" || res.captured === "r") {
          setBotSpeech(pickBotLine(bot.elo, isBot ? "bot_capture_big" : "player_capture_big", nextUci.length));
        }
        emitSound("capture");
      } else {
        setAnnouncement(res.san);
        emitSound("move");
      }

      if (isBot) {
        setThinking(false);
        const queued = premoveRef.current;
        if (queued && !c.isGameOver()) {
          if (premoveTimerRef.current !== null) window.clearTimeout(premoveTimerRef.current);
          const pmWait = animModeRef.current === "normal" ? 270 : animModeRef.current === "snappy" ? 135 : 0;
          premoveTimerRef.current = window.setTimeout(() => {
            premoveTimerRef.current = null;
            setPremove(null);
            applyRef.current?.(queued.from, queued.to, queued.promotion, false);
          }, pmWait);
        }
      }
      return true;
    },
    [fens, uciMoves, sanMoves, tc, bot.name, bot.elo, playerColor, startFen]
  );

  useEffect(() => {
    applyRef.current = applyMoveToState;
  }, [applyMoveToState]);

  // Boot single-threaded WASM Web Worker.
  useEffect(() => {
    const worker = new Worker("/workers/engine-worker.js", { type: "module" });
    workerRef.current = worker;

    worker.onerror = (err) => {
      setEngineError(err.message || "Engine worker crashed");
      setThinking(false);
      setTraceLoading(false);
      setReviewProgress(null);
      reviewStateRef.current = null;
    };

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === "ready") {
        setEngineReady(true);
        setEngineLoadMs(msg.loadMs);
      } else if (msg.type === "error") {
        setEngineError(msg.message);
        setThinking(false);
        setTraceLoading(false);
        setReviewProgress(null);
        reviewStateRef.current = null;
      } else if (msg.type === "info") {
        if (msg.reqId === reqIdRef.current && reqPurposeRef.current !== "review") {
          setLiveInfo(msg);
        }
      } else if (msg.type === "trace") {
        if (msg.reqId === traceReqIdRef.current) {
          setTrace(msg.trace);
          setTraceLoading(false);
          if (activeTabRef.current !== "why") setHasUnreadTrace(true);
        }
      } else if (msg.type === "stopped") {
        setThinking(false);
      } else if (msg.type === "bestmove") {
        if (msg.reqId !== reqIdRef.current) return;
        setThinking(false);
        const bm = msg.bestMove;

        // Handle game review BEFORE the "0000" guard so stalemate/checkmate final plies complete cleanly.
        if (reqPurposeRef.current === "review" && reviewStateRef.current?.active) {
          const rs = reviewStateRef.current;
          const total = uciMovesRef.current.length;
          const fenAtPly = fensRef.current[rs.plyIdx];
          const chessAtPly = fenAtPly ? new Chess(fenAtPly) : null;
          const stmWhite = chessAtPly ? chessAtPly.turn() === "w" : rs.plyIdx % 2 === 0;

          let whiteCp = stmWhite ? msg.score : -msg.score;
          let mateWhite = msg.mate !== null ? (stmWhite ? msg.mate : -msg.mate) : null;
          if (chessAtPly?.isGameOver()) {
            if (chessAtPly.isCheckmate()) {
              whiteCp = stmWhite ? -100000 : 100000;
              mateWhite = null;
            } else {
              whiteCp = 0;
              mateWhite = null;
            }
          }

          if (rs.plyIdx > 0) {
            const moveIdx = rs.plyIdx - 1;
            const prevFen = fensRef.current[moveIdx];
            const prevChess = prevFen ? new Chess(prevFen) : null;
            const mover: "w" | "b" = prevChess ? prevChess.turn() : moveIdx % 2 === 0 ? "w" : "b";
            const wpBefore =
              rs.prevWhiteCp >= 90000 ? 100 : rs.prevWhiteCp <= -90000 ? 0 : cpToWinPct(rs.prevWhiteCp, rs.prevMate);
            const wpAfter =
              whiteCp >= 90000 ? 100 : whiteCp <= -90000 ? 0 : cpToWinPct(whiteCp, mateWhite);
            const winLoss = mover === "w" ? Math.max(0, wpBefore - wpAfter) : Math.max(0, wpAfter - wpBefore);
            const evalGain = mover === "w" ? wpAfter - wpBefore : wpBefore - wpAfter;
            const uciPlayed = uciMovesRef.current[moveIdx];
            const isTop = uciPlayed === rs.prevBest;
            const isForced = Boolean(prevChess && prevChess.moves().length === 1);
            const isBook =
              startFenRef.current === "startpos" &&
              rs.plyIdx <= 8 &&
              Boolean(lookupOpening(uciMovesRef.current.slice(0, rs.plyIdx)));
            rs.plies.push({
              ply: rs.plyIdx,
              san: sanMovesRef.current[moveIdx] ?? uciPlayed,
              uci: uciPlayed,
              color: mover,
              bestUci: rs.prevBest,
              evalBeforeWhiteCp: rs.prevWhiteCp,
              evalAfterWhiteCp: whiteCp,
              mateWhite,
              winPctLoss: Math.round(winLoss * 10) / 10,
              accuracy: winLossToAccuracy(winLoss),
              classification: classifyMove(winLoss, isTop, {
                isBook,
                isForced,
                prevEvalSwing: evalGain,
              }),
            });
          }

          rs.prevWhiteCp = whiteCp;
          rs.prevMate = mateWhite;
          rs.prevBest = bm && bm !== "0000" ? bm : "";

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

        if (!bm || bm === "0000" || bm.length < 4) {
          if (reqPurposeRef.current === "hint") {
            flashToast("No legal moves");
          }
          return;
        }

        if (reqPurposeRef.current === "hint") {
          setHintArrow({ from: bm.slice(0, 2), to: bm.slice(2, 4), color: "#10b981" });
          flashToast(`Hint: ${bm}`);
        } else {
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
          const botEdgeCp = msg.mate !== null ? (msg.mate > 0 ? 800 : -800) : msg.score;
          setAdaptive((prev) => (prev.enabled ? stepAdaptiveElo(prev, -botEdgeCp) : prev));

          const from = bm.slice(0, 2);
          const to = bm.slice(2, 4);
          const promo = bm.length > 4 ? bm[4] : undefined;

          // Pace bot replies so your own piece finishes landing before the bot picks up & glides its piece.
          const curTc = tcRef.current;
          const minThinkBeat =
            curTc.baseSec === 0
              ? 420
              : curTc.baseSec <= 60
              ? 140
              : curTc.baseSec <= 180
              ? 280
              : 420;
          const sincePlayer =
            lastPlayerMoveAtRef.current > 0 ? performance.now() - lastPlayerMoveAtRef.current : 200;
          const waitMs =
            animModeRef.current === "off" ? 0 : Math.max(0, Math.round(minThinkBeat - sincePlayer));

          if (botDelayTimerRef.current !== null) {
            window.clearTimeout(botDelayTimerRef.current);
            botDelayTimerRef.current = null;
          }

          if (waitMs > 0) {
            setThinking(true);
            const expectedReqId = msg.reqId;
            botDelayTimerRef.current = window.setTimeout(() => {
              botDelayTimerRef.current = null;
              if (reqIdRef.current !== expectedReqId) return;
              applyRef.current?.(from, to, promo, true);
            }, waitMs);
          } else {
            applyRef.current?.(from, to, promo, true);
          }
        }
      }
    };

    worker.postMessage({ type: "init" });
    return () => {
      if (botDelayTimerRef.current !== null) {
        window.clearTimeout(botDelayTimerRef.current);
        botDelayTimerRef.current = null;
      }
      worker.terminate();
      workerRef.current = null;
    };
  }, [flashToast]);

  // Trigger bot move on bot's turn.
  useEffect(() => {
    if (!engineReady || !isGameActive) return;
    if (chessNow.turn() === playerColor) return;
    const worker = workerRef.current;
    if (!worker) return;

    reqIdRef.current += 1;
    reqPurposeRef.current = "bot";
    setThinking(true);
    const curAdaptive = adaptiveRef.current;
    const activeElo = curAdaptive.enabled ? curAdaptive.currentElo : bot.elo;
    const activeKnobs = curAdaptive.enabled ? knobsForAdaptiveElo(activeElo) : bot;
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
  }, [engineReady, isGameActive, chessNow, playerColor, startFen, uciMoves, bot]);

  // Clocks.
  useEffect(() => {
    if (!isGameActive || tc.baseSec === 0 || uciMoves.length === 0) return;
    const turn = chessNow.turn();
    const timer = setInterval(() => {
      if (turn === "w") {
        setWhiteSec((s) => {
          if (s <= 1) {
            const msg = "Time out — Black wins!";
            setGameResult(msg);
            setShowResultBanner(true);
            persistRef.current(msg, uciMovesRef.current, sanMovesRef.current, startFenRef.current);
            playSound("gameover", soundRef.current);
            workerRef.current?.postMessage({ type: "stop" });
            return 0;
          }
          return s - 1;
        });
      } else {
        setBlackSec((s) => {
          if (s <= 1) {
            const msg = "Time out — White wins!";
            setGameResult(msg);
            setShowResultBanner(true);
            persistRef.current(msg, uciMovesRef.current, sanMovesRef.current, startFenRef.current);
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

  const stopSearch = useCallback(() => {
    if (botDelayTimerRef.current !== null) {
      window.clearTimeout(botDelayTimerRef.current);
      botDelayTimerRef.current = null;
    }
    if (premoveTimerRef.current !== null) {
      window.clearTimeout(premoveTimerRef.current);
      premoveTimerRef.current = null;
    }
    reqIdRef.current += 1;
    reviewStateRef.current = null;
    setReviewProgress(null);
    setPremove(null);
    workerRef.current?.postMessage({ type: "stop" });
    setThinking(false);
  }, []);

  const startNewGame = useCallback(
    (
      colorChoice: "w" | "b" | "random",
      chosenBot: StrengthConfig,
      chosenTc: TimeControl,
      enableAdaptive = false
    ) => {
      stopSearch();
      lastPlayerMoveAtRef.current = 0;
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
      setGameResult(null);
      setShowResultBanner(false);
      setPremove(null);
      setBotSpeech(pickBotLine(chosenBot.elo, "start", Math.floor(Date.now() / 1000)));
      setLiveInfo(null);
      setHintArrow(null);
      setTrace(null);
      setTraceLoading(false);
      setHasUnreadTrace(false);
      setReview(null);
      setReviewProgress(null);
      reviewStateRef.current = null;
      setActiveTab("moves");
      setAdaptive(createAdaptiveState(enableAdaptive, chosenBot.elo));
      setShowNewGame(false);
      workerRef.current?.postMessage({ type: "newGame" });
    },
    [stopSearch]
  );

  const handlePlayerMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (!isAtLatest || !isGameActive || chessNow.turn() !== playerColor) return false;
      return applyMoveToState(from, to, promotion, false);
    },
    [isAtLatest, isGameActive, chessNow, playerColor, applyMoveToState]
  );

  const handleTakeback = useCallback(() => {
    if (uciMoves.length === 0) return;
    stopSearch();
    const popCount = chessNow.turn() === playerColor && uciMoves.length >= 2 ? 2 : 1;
    const nextLen = Math.max(0, uciMoves.length - popCount);
    setUciMoves(uciMoves.slice(0, nextLen));
    setSanMoves(sanMoves.slice(0, nextLen));
    setFens(fens.slice(0, nextLen + 1));
    setViewPly(nextLen);
    setGameResult(null);
    setShowResultBanner(false);
    setHintArrow(null);
    setReview(null);
  }, [uciMoves, sanMoves, fens, chessNow, playerColor, stopSearch]);

  const handleHint = useCallback(() => {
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
  }, [engineReady, isGameActive, chessNow, playerColor, startFen, uciMoves]);

  const handleStartReview = useCallback(() => {
    if (!engineReady || uciMoves.length === 0 || !workerRef.current) return;
    stopSearch();
    setActiveTab("review");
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
  }, [engineReady, uciMoves.length, startFen, stopSearch]);

  const handleOpenSaved = async () => {
    const games = await listGames();
    setSavedGames(games);
    setShowSaved(true);
  };

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (showNewGame || showSaved) return;
      if (e.key === "ArrowLeft") setViewPly((p) => Math.max(0, p - 1));
      else if (e.key === "ArrowRight") setViewPly((p) => Math.min(fens.length - 1, p + 1));
      else if (e.key === "Home") setViewPly(0);
      else if (e.key === "End") setViewPly(fens.length - 1);
      else if (e.key.toLowerCase() === "f") setOrientation((o) => (o === "w" ? "b" : "w"));
      else if (e.key.toLowerCase() === "u") handleTakeback();
      else if (e.key.toLowerCase() === "h") handleHint();
      else if (e.key.toLowerCase() === "z") setZenMode((z) => !z);
      else if (e.key === "Escape") setPremove(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fens.length, showNewGame, showSaved, handleTakeback, handleHint]);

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
        setGameResult(null);
        setShowResultBanner(false);
        setHintArrow(null);
        setReview(null);
        setTrace(null);
        setLiveInfo(null);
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
        setGameResult(null);
        setShowResultBanner(false);
        setHintArrow(null);
        setReview(null);
        setTrace(null);
        setLiveInfo(null);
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

  const activeTabIdx = TABS.findIndex((t) => t.id === activeTab);

  const renderStrip = (side: "w" | "b", isBot: boolean) => {
    const pieces = side === "w" ? captured.whiteCaptured : captured.blackCaptured;
    const adv = side === "w" ? captured.diff : -captured.diff;
    const clock = side === "w" ? whiteSec : blackSec;
    const isTurn = isGameActive && chessNow.turn() === side;

    return (
      <div
        className={`flex items-center justify-between rounded-xl px-3 py-2 transition-colors duration-200 ${
          isTurn
            ? "bg-[var(--surface-panel)] ring-1 ring-emerald-500/45 shadow-sm"
            : "bg-[var(--surface-panel)]/70 ring-1 ring-[var(--border-hairline)]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold tracking-tight text-white shadow-sm ring-1 ring-inset ring-white/15"
            style={{ backgroundColor: isBot ? bot.accent : "#475569" }}
          >
            {isBot ? bot.avatar : "Y"}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-bold leading-tight tracking-[-0.01em]">
              <span className="truncate">{isBot ? bot.name : "You"}</span>
              {isBot && (
                <span className="rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                  {adaptive.enabled ? `~${adaptive.currentElo}` : bot.elo}
                </span>
              )}
              {isBot && thinking && isTurn && (
                <span
                  aria-label="Engine thinking"
                  className="ml-0.5 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500"
                />
              )}
            </div>
            <div className="mt-0.5 flex h-4 items-center gap-0.5">
              {pieces.slice(0, 12).map((p, idx) => (
                <ChessPiece
                  key={`${p}-${idx}`}
                  code={p}
                  onDark={prefs.dark && p[0] === "b"}
                  className="h-3.5 w-3.5"
                />
              ))}
              {adv > 0 && (
                <span className="ml-1 font-mono text-[11px] font-semibold text-slate-600 tabular-nums dark:text-slate-300">
                  +{adv}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {isBot && prefs.botBanter && botSpeech && !zenMode && (
            <button
              type="button"
              onClick={() => setBotSpeech(null)}
              title="Dismiss message"
              className="anim-panel-reveal hidden max-w-[230px] truncate rounded-xl rounded-bl-sm bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-[var(--border-hairline)] hover:opacity-80 sm:block dark:text-slate-200"
            >
              “{botSpeech}”
            </button>
          )}
          {tc.baseSec > 0 && (
            <div
              className={`rounded-lg px-2.5 py-1 font-mono text-base font-bold tabular-nums transition-colors duration-200 ${
                clock > 0 && clock <= 20 && isTurn
                  ? "animate-pulse bg-red-600 text-white"
                  : isTurn
                  ? "bg-emerald-500/15 text-emerald-800 ring-1 ring-emerald-500/45 dark:bg-emerald-500/15 dark:text-emerald-200"
                  : "bg-[var(--surface-subtle)] text-slate-600 dark:text-slate-400"
              }`}
            >
              {formatClock(clock)}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={prefs.dark ? "dark" : ""}>
      <div className="vyuha-arena min-h-screen bg-[var(--surface-canvas)] pb-20 text-slate-900 transition-colors duration-200 lg:pb-6 dark:text-slate-100">
        {/* Screen reader live announcer */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>

        {/* Slim Header */}
        <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--surface-panel)]/90 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
            <div className="flex items-center gap-2.5">
              <span
                className="font-mark text-[26px] leading-none text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              >
                व्यूह
              </span>
              <div className="flex items-baseline gap-2">
                <h1 className="text-[17px] font-bold tracking-[-0.025em]">Vyuha</h1>
                <span className="hidden text-[11px] font-medium text-slate-500 sm:inline dark:text-slate-400">
                  {engineError
                    ? "Engine error"
                    : engineReady
                    ? `Ready · ${engineLoadMs}ms`
                    : "Loading…"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={zenMode ? "Exit focus mode" : "Focus mode"}
                title={zenMode ? "Exit focus mode (Z)" : "Focus mode (Z)"}
                onClick={() => setZenMode((z) => !z)}
                className="btn-tactile hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex dark:text-slate-300 dark:hover:bg-white/10"
              >
                {zenMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                aria-label="Saved games"
                title="Saved games"
                onClick={() => void handleOpenSaved()}
                className="btn-tactile rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <History className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Settings"
                title="Settings"
                aria-expanded={showSettings}
                data-settings-toggle="true"
                onClick={() => setShowSettings((s) => !s)}
                className="btn-tactile rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalColor(playerColor);
                  setModalBot(bot);
                  setModalTc(tc);
                  setModalAdaptive(adaptive.enabled);
                  setShowNewGame(true);
                }}
                className="btn-tactile ml-1.5 flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">New Game</span>
                <span className="sm:hidden">Play</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main
          className={`mx-auto grid max-w-6xl grid-cols-1 gap-4 px-3 py-3 sm:px-4 lg:justify-center lg:gap-7 lg:py-6 ${
            zenMode ? "lg:grid-cols-[minmax(0,720px)]" : "lg:grid-cols-[minmax(0,636px)_364px]"
          }`}
        >
          {/* Hero Board Stage */}
          <section className="flex flex-col gap-2.5">
            {renderStrip(topColor, topIsBot)}

            <div className="relative flex gap-2">
              <EvalBar
                whiteCp={evalBarData.whiteCp}
                mateWhite={evalBarData.mateWhite}
                orientation={orientation}
                terminalLabel={evalBarData.terminalLabel}
              />
              <div className="relative flex-1 rounded-2xl bg-[#e3dfd4] p-1.5 shadow-[0_22px_50px_-22px_rgba(0,0,0,0.42)] ring-1 ring-black/10 dark:bg-[#0e1522] dark:shadow-[0_26px_60px_-22px_rgba(0,0,0,0.78)] dark:ring-white/10">
                <ChessBoard
                  fen={viewedFen}
                  orientation={orientation}
                  interactive={isAtLatest && isGameActive && chessNow.turn() === playerColor}
                  playerColor={playerColor}
                  canPremove={prefs.premoves && isAtLatest && isGameActive && chessNow.turn() !== playerColor}
                  premove={premove}
                  onPremove={(pm) => {
                    setPremove(pm);
                    if (pm) playSound("premove", soundRef.current);
                  }}
                  lastMove={lastMove}
                  checkSquare={checkSquare}
                  hintArrow={effectiveHintArrow}
                  reviewBadge={currentPlyReview?.classification ?? null}
                  themeId={prefs.boardTheme}
                  animMode={prefs.animMode}
                  showCoords={prefs.showCoords}
                  onMove={handlePlayerMove}
                />

                {/* Result Banner */}
                {gameResult && showResultBanner && (
                  <div className="anim-modal-in absolute inset-x-4 top-1/2 z-40 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white/95 p-5 text-center shadow-2xl backdrop-blur-md dark:border-white/15 dark:bg-[#121826]/95">
                    <p className="text-lg font-bold tracking-tight">{gameResult}</p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => startNewGame(playerColor === "w" ? "b" : "w", bot, tc, adaptive.enabled)}
                        className="btn-tactile rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                      >
                        Rematch
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowResultBanner(false);
                          handleStartReview();
                        }}
                        className="btn-tactile rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
                      >
                        Review Game
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowResultBanner(false)}
                        className="btn-tactile rounded-xl bg-slate-200 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-300 dark:bg-white/10 dark:text-slate-100"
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

          {/* Streamlined Right Panel (3 Tabs) */}
          <aside className={`${zenMode ? "lg:hidden" : "flex"} flex-col gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-sm lg:max-h-[696px]`}>
            {/* Compact Engine / Result Status Row */}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-xs">
              {gameResult ? (
                <>
                  <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                    {gameResult}
                  </span>
                  <button
                    type="button"
                    onClick={() => startNewGame(playerColor === "w" ? "b" : "w", bot, tc, adaptive.enabled)}
                    className="btn-tactile shrink-0 rounded-md bg-emerald-600/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-600/25 dark:text-emerald-300"
                  >
                    Rematch
                  </button>
                </>
              ) : (
                <>
                  <div className="flex min-w-0 items-center gap-2 font-mono tabular-nums">
                    {thinking && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-500"
                      />
                    )}
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {evalBarData.terminalLabel
                        ? evalBarData.terminalLabel
                        : liveInfo
                        ? formatScore(liveInfo.score, liveInfo.mate, chessNow.turn())
                        : currentPlyReview
                        ? formatScore(currentPlyReview.evalAfterWhiteCp, currentPlyReview.mateWhite, "w")
                        : "0.00"}
                    </span>
                    <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {liveInfo?.pv?.length ? liveInfo.pv.slice(0, 4).join(" ") : "Ready to play"}
                    </span>
                  </div>
                  {liveInfo && (
                    <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                      d{liveInfo.depth} · {(liveInfo.nps / 1000).toFixed(0)}k
                    </span>
                  )}
                </>
              )}
            </div>

            {/* Adaptive Strength Curve */}
            {adaptive.enabled && (
              <AdaptiveChart
                history={adaptive.history}
                minElo={adaptive.minElo}
                maxElo={adaptive.maxElo}
              />
            )}

            {/* Sliding Tab Switcher */}
            <div
              role="tablist"
              aria-label="Analysis panel"
              className="relative grid grid-cols-3 rounded-xl bg-[var(--surface-subtle)] p-1 text-xs font-semibold"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(33.333%-2.67px)] rounded-lg bg-[var(--surface-elevated)] shadow-sm ring-1 ring-black/5 dark:ring-white/10"
                style={{
                  transform: `translate3d(${activeTabIdx * 100}%, 0, 0)`,
                  transition: "transform 190ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  onClick={() => selectTab(t.id)}
                  className={`relative z-10 flex items-center justify-center gap-1 rounded-lg py-1.5 transition-colors ${
                    activeTab === t.id
                      ? "text-slate-900 dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {t.label}
                  {t.id === "why" && hasUnreadTrace && activeTab !== "why" && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  )}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="flex min-h-[220px] flex-1 flex-col overflow-hidden">
              {activeTab === "moves" && (
                <div className="anim-panel-reveal flex flex-1 flex-col overflow-hidden">
                  {opening && (
                    <div className="mb-2 flex items-center justify-between rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                      <span className="truncate">{opening.name}</span>
                      <span className="ml-2 font-mono opacity-80">{opening.eco}</span>
                    </div>
                  )}

                  <div
                    ref={moveListScrollRef}
                    className="flex-1 overflow-y-auto rounded-xl border border-[var(--border-hairline)] p-1.5"
                  >
                    {moveRows.length === 0 ? (
                      <div className="flex h-full min-h-[150px] flex-col items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                        <p className="text-sm font-bold tracking-[-0.01em] text-slate-800 dark:text-slate-100">
                          Your move
                        </p>
                        <p className="mt-1 max-w-[200px] leading-relaxed">
                          Drag or click any {playerColor === "w" ? "White" : "Black"} piece to open the game.
                        </p>
                        <div className="mt-4 flex flex-wrap justify-center gap-2 text-[10px]">
                          <span className="flex items-center gap-1"><kbd className="kbd-chip">H</kbd> Hint</span>
                          <span className="flex items-center gap-1"><kbd className="kbd-chip">U</kbd> Undo</span>
                          <span className="flex items-center gap-1"><kbd className="kbd-chip">F</kbd> Flip</span>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-[2.2rem_1fr_1fr] gap-y-0.5 text-sm">
                        {moveRows.map((row) => {
                          const wRev = review?.plies.find((p) => p.ply === row.wPly);
                          const bRev = row.bPly ? review?.plies.find((p) => p.ply === row.bPly) : undefined;
                          const showBadge = (cls?: MoveClass) =>
                            cls && cls !== "good" && cls !== "excellent";
                          return (
                            <React.Fragment key={row.num}>
                              <span className="px-1 py-1 text-right font-mono text-xs text-slate-400 tabular-nums">
                                {row.num}.
                              </span>
                              <button
                                type="button"
                                onClick={() => setViewPly(row.wPly)}
                                className={`btn-tactile flex items-center justify-between gap-1 rounded-md px-2 py-1 text-left font-mono text-[13px] font-medium ${
                                  viewPly === row.wPly
                                    ? "bg-emerald-600 text-white"
                                    : wRev
                                    ? `${CLASS_STYLE[wRev.classification]} hover:bg-slate-100 dark:hover:bg-white/5`
                                    : "hover:bg-slate-100 dark:hover:bg-white/5"
                                }`}
                              >
                                <span>{row.w}</span>
                                {wRev && showBadge(wRev.classification) && viewPly !== row.wPly && (
                                  <MoveBadge classification={wRev.classification} size="sm" />
                                )}
                              </button>
                              {row.b && row.bPly ? (
                                <button
                                  type="button"
                                  onClick={() => setViewPly(row.bPly!)}
                                  className={`btn-tactile flex items-center justify-between gap-1 rounded-md px-2 py-1 text-left font-mono text-[13px] font-medium ${
                                    viewPly === row.bPly
                                      ? "bg-emerald-600 text-white"
                                      : bRev
                                      ? `${CLASS_STYLE[bRev.classification]} hover:bg-slate-100 dark:hover:bg-white/5`
                                      : "hover:bg-slate-100 dark:hover:bg-white/5"
                                  }`}
                                >
                                  <span>{row.b}</span>
                                  {bRev && showBadge(bRev.classification) && viewPly !== row.bPly && (
                                    <MoveBadge classification={bRev.classification} size="sm" />
                                  )}
                                </button>
                              ) : (
                                <span />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "why" && (
                <div className="flex-1 overflow-y-auto pr-0.5">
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
                </div>
              )}

              {activeTab === "review" && (
                <div className="anim-panel-reveal flex flex-1 flex-col gap-3 overflow-y-auto pr-0.5 text-xs">
                  {reviewProgress ? (
                    <div className="space-y-2 rounded-xl bg-[var(--surface-subtle)] p-4 text-center">
                      <p className="font-semibold">Analyzing game…</p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                        Ply {reviewProgress.cur} of {reviewProgress.total}
                      </p>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                        <div
                          className="h-full origin-left rounded-full bg-emerald-500 transition-transform duration-150"
                          style={{
                            transform: `scaleX(${Math.max(0.05, reviewProgress.cur / Math.max(1, reviewProgress.total))})`,
                          }}
                        />
                      </div>
                    </div>
                  ) : review ? (
                    <>
                      {/* Coach Verdict Card (Chess.com-style coaching + live Rust explain_move link) */}
                      {currentPlyReview && (
                        <div className="anim-panel-reveal rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-2.5">
                          <div className="flex items-start gap-2.5">
                            <MoveBadge classification={currentPlyReview.classification} size="md" className="mt-0.5" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className={`text-xs font-bold ${MOVE_BADGE_META[currentPlyReview.classification].textClass}`}>
                                  {MOVE_BADGE_META[currentPlyReview.classification].label} ·{" "}
                                  <span className="font-mono text-slate-900 dark:text-slate-100">
                                    {currentPlyReview.san}
                                  </span>
                                </span>
                                <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                                  {currentPlyReview.accuracy.toFixed(0)}%
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                                {describeReviewedPly(
                                  currentPlyReview,
                                  chessViewed.isStalemate()
                                )}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!workerRef.current) return;
                                    traceReqIdRef.current += 1;
                                    setTraceLoading(true);
                                    selectTab("why");
                                    workerRef.current.postMessage({
                                      type: "explain",
                                      reqId: traceReqIdRef.current,
                                      fen: startFen,
                                      moves: uciMoves.slice(0, currentPlyReview.ply - 1),
                                      moveUci: currentPlyReview.uci,
                                      depth: 2,
                                    });
                                  }}
                                  className="btn-tactile rounded-md bg-[var(--surface-elevated)] px-2 py-1 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-[var(--border-hairline)] hover:opacity-90 dark:text-emerald-300"
                                >
                                  Explain Why?
                                </button>
                                {(() => {
                                  const keyMoments = review.plies.filter(
                                    (p) =>
                                      p.classification === "blunder" ||
                                      p.classification === "mistake" ||
                                      p.classification === "inaccuracy"
                                  );
                                  const nextMoment =
                                    keyMoments.find((p) => p.ply > viewPly) ?? keyMoments[0];
                                  if (!nextMoment || nextMoment.ply === viewPly) return null;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setViewPly(nextMoment.ply)}
                                      className="btn-tactile rounded-md bg-[var(--surface-elevated)] px-2 py-1 text-[10.5px] font-semibold text-slate-700 ring-1 ring-[var(--border-hairline)] hover:opacity-90 dark:text-slate-200"
                                    >
                                      Next moment →
                                    </button>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-xl bg-[#f4f0e6] p-3 text-slate-900 ring-1 ring-black/10">
                          <div className="text-[11px] font-medium opacity-70">White accuracy</div>
                          <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums">
                            {review.whiteAccuracy}%
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#1e293b] p-3 text-white ring-1 ring-white/10">
                          <div className="text-[11px] font-medium opacity-70">Black accuracy</div>
                          <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums">
                            {review.blackAccuracy}%
                          </div>
                        </div>
                      </div>

                      <EvalChart
                        plies={review.plies}
                        viewPly={viewPly}
                        onSelectPly={(ply) => setViewPly(ply)}
                      />

                      {/* Full White vs Black Classification Breakdown */}
                      <div className="rounded-xl border border-[var(--border-hairline)] px-2.5 py-2">
                        <div className="mb-1 grid grid-cols-[1fr_2.5rem_2.5rem] text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          <span>Move quality</span>
                          <span className="text-center">W</span>
                          <span className="text-center">B</span>
                        </div>
                        <div className="space-y-1">
                          {BREAKDOWN_ORDER.filter(
                            (cls) =>
                              cls === "best" ||
                              cls === "inaccuracy" ||
                              cls === "mistake" ||
                              cls === "blunder" ||
                              review.counts.w[cls] + review.counts.b[cls] > 0
                          ).map((cls) => (
                            <div
                              key={cls}
                              className="grid grid-cols-[1fr_2.5rem_2.5rem] items-center text-[11px]"
                            >
                              <span className="flex items-center gap-1.5 font-medium">
                                <MoveBadge classification={cls} size="sm" />
                                <span className={MOVE_BADGE_META[cls].textClass}>
                                  {MOVE_BADGE_META[cls].label}
                                </span>
                              </span>
                              <span className="text-center font-mono font-semibold tabular-nums">
                                {review.counts.w[cls]}
                              </span>
                              <span className="text-center font-mono font-semibold tabular-nums">
                                {review.counts.b[cls]}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Key moments (click to inspect)
                        </p>
                        {review.plies.filter((p) => p.classification === "blunder" || p.classification === "mistake" || p.classification === "inaccuracy").length === 0 ? (
                          <p className="rounded-lg bg-emerald-500/10 p-2.5 text-emerald-700 dark:text-emerald-300">
                            Clean game — no inaccuracies, mistakes, or blunders detected.
                          </p>
                        ) : (
                          review.plies
                            .filter((p) => p.classification === "blunder" || p.classification === "mistake" || p.classification === "inaccuracy")
                            .map((p) => (
                              <button
                                key={p.ply}
                                type="button"
                                onClick={() => setViewPly(p.ply)}
                                className={`btn-tactile flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left ring-1 ${
                                  viewPly === p.ply
                                    ? "bg-emerald-500/10 ring-emerald-500/40"
                                    : "ring-slate-200 hover:bg-slate-50 dark:ring-white/10 dark:hover:bg-white/5"
                                }`}
                              >
                                <span className="font-mono font-semibold">
                                  {Math.ceil(p.ply / 2)}.{p.color === "b" ? ".." : ""} {p.san}
                                </span>
                                <span className={`font-medium capitalize ${CLASS_STYLE[p.classification]}`}>
                                  {p.classification} (−{p.winPctLoss}%)
                                </span>
                              </button>
                            ))
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-200 p-4 text-center dark:border-white/10">
                      <Sparkles className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                      <p className="leading-relaxed text-slate-600 dark:text-slate-400">
                        Compute win-probability accuracy and spot every inaccuracy, mistake, and blunder.
                      </p>
                      <button
                        type="button"
                        onClick={handleStartReview}
                        disabled={!engineReady || uciMoves.length === 0}
                        className="btn-tactile rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                      >
                        Run game review
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Always-Visible Playback Nav across Moves / Why? / Review */}
            <div className="flex items-center justify-around rounded-xl bg-[var(--surface-subtle)] py-1">
              <button
                type="button"
                aria-label="First move"
                disabled={viewPly === 0}
                onClick={() => setViewPly(0)}
                className="btn-tactile rounded-lg p-1.5 hover:bg-white disabled:opacity-35 dark:hover:bg-white/10"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Previous move"
                disabled={viewPly === 0}
                onClick={() => setViewPly((p) => Math.max(0, p - 1))}
                className="btn-tactile rounded-lg p-1.5 hover:bg-white disabled:opacity-35 dark:hover:bg-white/10"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[3.5rem] text-center font-mono text-[10px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {viewPly}/{fens.length - 1}
              </span>
              <button
                type="button"
                aria-label="Next move"
                disabled={viewPly >= fens.length - 1}
                onClick={() => setViewPly((p) => Math.min(fens.length - 1, p + 1))}
                className="btn-tactile rounded-lg p-1.5 hover:bg-white disabled:opacity-35 dark:hover:bg-white/10"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Latest move"
                disabled={viewPly >= fens.length - 1}
                onClick={() => setViewPly(fens.length - 1)}
                className="btn-tactile rounded-lg p-1.5 hover:bg-white disabled:opacity-35 dark:hover:bg-white/10"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>

            {/* Desktop Action Bar */}
            <div className="hidden grid-cols-5 gap-1.5 border-t border-[var(--border-hairline)] pt-2.5 lg:grid">
              <button
                type="button"
                title="Hint (H)"
                onClick={handleHint}
                disabled={!engineReady || !isGameActive || chessNow.turn() !== playerColor}
                className="btn-tactile flex flex-col items-center rounded-xl bg-[var(--surface-subtle)] py-2 text-[10px] font-semibold hover:bg-slate-200/80 disabled:opacity-40 dark:hover:bg-white/10"
              >
                <Lightbulb className="mb-0.5 h-4 w-4" />
                Hint
              </button>
              <button
                type="button"
                title="Takeback (U)"
                onClick={handleTakeback}
                disabled={uciMoves.length === 0}
                className="btn-tactile flex flex-col items-center rounded-xl bg-[var(--surface-subtle)] py-2 text-[10px] font-semibold hover:bg-slate-200/80 disabled:opacity-40 dark:hover:bg-white/10"
              >
                <Undo2 className="mb-0.5 h-4 w-4" />
                Undo
              </button>
              <button
                type="button"
                title="Flip board (F)"
                onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
                className="btn-tactile flex flex-col items-center rounded-xl bg-[var(--surface-subtle)] py-2 text-[10px] font-semibold hover:bg-slate-200/80 dark:hover:bg-white/10"
              >
                <RotateCcw className="mb-0.5 h-4 w-4" />
                Flip
              </button>
              <button
                type="button"
                title="Offer draw"
                onClick={() => {
                  if (!isGameActive) return;
                  stopSearch();
                  const msg = "Draw by agreement";
                  setGameResult(msg);
                  setShowResultBanner(true);
                  persistFinishedGame(msg, uciMoves, sanMoves, startFen);
                  playSound("gameover", soundRef.current);
                }}
                disabled={!isGameActive}
                className="btn-tactile flex flex-col items-center rounded-xl bg-[var(--surface-subtle)] py-2 text-[10px] font-semibold hover:bg-slate-200/80 disabled:opacity-40 dark:hover:bg-white/10"
              >
                <Handshake className="mb-0.5 h-4 w-4" />
                Draw
              </button>
              <button
                type="button"
                title="Resign"
                onClick={() => {
                  if (!isGameActive) return;
                  stopSearch();
                  const msg = playerColor === "w" ? "White resigned — Black wins!" : "Black resigned — White wins!";
                  setGameResult(msg);
                  setShowResultBanner(true);
                  persistFinishedGame(msg, uciMoves, sanMoves, startFen);
                  playSound("gameover", soundRef.current);
                }}
                disabled={!isGameActive}
                className="btn-tactile flex flex-col items-center rounded-xl bg-red-500/10 py-2 text-[10px] font-semibold text-red-700 hover:bg-red-500/20 disabled:opacity-40 dark:text-red-300"
              >
                <Flag className="mb-0.5 h-4 w-4" />
                Resign
              </button>
            </div>

            {/* Collapsible PGN / FEN Tools */}
            <div className="border-t border-[var(--border-hairline)] pt-2">
              <button
                type="button"
                onClick={() => setShowPgnTools((v) => !v)}
                className="btn-tactile flex w-full items-center justify-between rounded-lg px-1 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <span>Import / Export PGN & FEN</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${showPgnTools ? "rotate-180" : ""}`} />
              </button>
              {showPgnTools && (
                <div className="anim-panel-reveal mt-2 space-y-1.5">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyPgn}
                      className="btn-tactile flex flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--surface-subtle)] py-1.5 text-xs font-medium hover:bg-slate-200 dark:hover:bg-white/10"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy PGN
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyFen}
                      className="btn-tactile flex flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--surface-subtle)] py-1.5 text-xs font-medium hover:bg-slate-200 dark:hover:bg-white/10"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy FEN
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={pgnInput}
                      onChange={(e) => setPgnInput(e.target.value)}
                      placeholder="Paste FEN or PGN…"
                      aria-label="Import FEN or PGN"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-transparent px-2.5 py-1.5 text-xs dark:border-white/10"
                    />
                    <button
                      type="button"
                      onClick={handleImport}
                      className="btn-tactile flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-[#223047] dark:text-slate-100 dark:ring-1 dark:ring-white/10 dark:hover:bg-[#2c3d59]"
                    >
                      <Upload className="h-3 w-3" /> Load
                    </button>
                  </div>
                </div>
              )}
            </div>

            {toast && (
              <p className="anim-panel-reveal text-center text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {toast}
              </p>
            )}
            {engineError && (
              <p className="rounded-lg bg-red-500/10 p-2 text-xs text-red-600 dark:text-red-400">
                {engineError}
              </p>
            )}
          </aside>
        </main>

        {/* Mobile Bottom Thumb-Zone Dock */}
        <nav
          aria-label="Game actions"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-2 py-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
        >
          <button
            type="button"
            onClick={handleHint}
            disabled={!engineReady || !isGameActive || chessNow.turn() !== playerColor}
            className="btn-tactile flex flex-col items-center py-1 text-[10px] font-semibold disabled:opacity-40"
          >
            <Lightbulb className="mb-0.5 h-4 w-4" />
            Hint
          </button>
          <button
            type="button"
            onClick={handleTakeback}
            disabled={uciMoves.length === 0}
            className="btn-tactile flex flex-col items-center py-1 text-[10px] font-semibold disabled:opacity-40"
          >
            <Undo2 className="mb-0.5 h-4 w-4" />
            Undo
          </button>
          <button
            type="button"
            onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
            className="btn-tactile flex flex-col items-center py-1 text-[10px] font-semibold"
          >
            <RotateCcw className="mb-0.5 h-4 w-4" />
            Flip
          </button>
          <button
            type="button"
            onClick={() => selectTab("why")}
            className="btn-tactile relative flex flex-col items-center py-1 text-[10px] font-semibold"
          >
            <Sparkles className="mb-0.5 h-4 w-4" />
            Why?
            {hasUnreadTrace && (
              <span className="absolute left-1/2 top-1 h-1.5 w-1.5 translate-x-2 rounded-full bg-emerald-500" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setModalColor(playerColor);
              setModalBot(bot);
              setModalTc(tc);
              setModalAdaptive(adaptive.enabled);
              setShowNewGame(true);
            }}
            className="btn-tactile flex flex-col items-center py-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400"
          >
            <Plus className="mb-0.5 h-4 w-4" />
            New
          </button>
        </nav>

        <SettingsPopover
          open={showSettings}
          prefs={prefs}
          onChange={updatePrefs}
          onClose={() => setShowSettings(false)}
        />

        <NewGameModal
          open={showNewGame}
          color={modalColor}
          bot={modalBot}
          tc={modalTc}
          adaptive={modalAdaptive}
          onColor={setModalColor}
          onBot={setModalBot}
          onTc={setModalTc}
          onAdaptive={setModalAdaptive}
          onClose={() => setShowNewGame(false)}
          onStart={() => startNewGame(modalColor, modalBot, modalTc, modalAdaptive)}
        />

        <SavedGamesModal
          open={showSaved}
          games={savedGames}
          onClose={() => setShowSaved(false)}
          onLoad={(g) => {
            try {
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
              setGameResult(g.result);
              setShowResultBanner(false);
              setLiveInfo(null);
              setHintArrow(null);
              setTrace(null);
              setTraceLoading(false);
              setHasUnreadTrace(false);
              setReview(null);
              setActiveTab("moves");
              setShowSaved(false);
            } catch {
              flashToast("Could not load saved game");
            }
          }}
          onDelete={async (id) => {
            await deleteGame(id);
            setSavedGames((prev) => prev.filter((x) => x.id !== id));
          }}
        />
      </div>
    </div>
  );
}
