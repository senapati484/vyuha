"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Chess } from "chess.js";
import {
  Bell,
  Bot,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  GraduationCap,
  Grid3x3,
  Handshake,
  History,
  Lightbulb,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Undo2,
  Upload,
  User as UserIcon,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { EngineClient, createEngineClient } from "@/engine/client";
import { isMacTauri, syncAppTheme } from "@/lib/platform";
import { Arrow, ChessBoard, Premove } from "./ChessBoard";
import { CharacterAvatar } from "./CharacterAvatar";
import { ChooseCoachModal } from "./ChooseCoachModal";
import { CustomizeModal } from "./CustomizeModal";
import { DmPeer } from "./MessagesPopover";
import { MoveBadge, MOVE_BADGE_META } from "./MoveBadge";
import { NavRail, RailPopover } from "./NavRail";
import { OnlineChatTab } from "./OnlineChatTab";
import { OnlineLobbyModal } from "./OnlineLobbyModal";
import { PlayBotsPanel } from "./PlayBotsPanel";
import { PlayCoachPanel } from "./PlayCoachPanel";
import { PlayHubCard } from "./PlayHubCard";
import { ProfileView } from "./ProfileView";
import { ChessPiece, PieceCode } from "./pieces";
import { TracePanel } from "./TracePanel";
import { AdaptiveChart } from "./AdaptiveChart";
import { EvalBar } from "./EvalBar";
import { EvalChart } from "./EvalChart";
import { NewGameModal, TIME_CONTROLS, TimeControl } from "./NewGameModal";
import { SavedGameListItem, SavedGamesModal } from "./SavedGamesModal";
import {
  COACH_LEVELS,
  CoachLevel,
  CoachProfile,
  CoachVerbosity,
  VoiceEngineMode,
  VYUHA_COACHES,
} from "@/data/coaches";
import { coachVoiceEngine, webSpeechProvider } from "@/lib/coachVoice";
import {
  buildCoachReplyNote,
  buildPlayerMoveFeedback,
  CoachFeedback,
  uciToSan,
} from "@/lib/coachCommentary";
import { chooseStyledCandidate, pickLegendOpeningMove } from "@/lib/coachStyle";
import {
  fetchGameArchive,
  loadLocalBotProgress,
  recordBotMastery,
  saveCachedReview,
  saveDetailedGame,
  saveLocalBotProgress,
  deleteDetailedGame,
} from "@/lib/historyService";
import {
  acceptFriendRequest,
  cancelFriendRequest,
  challengeFriend,
  declineChallenge,
  dismissChallenge,
  fetchPublicProfile,
  saveCoachPrefs,
  sendFriendRequest,
  subscribeFriendRequests,
  subscribeFriends,
  subscribeInbox,
  subscribeIncomingChallenges,
  subscribeNotifications,
  subscribePresenceMap,
  subscribeSentRequests,
} from "@/lib/socialService";
import {
  CUSTOM_VYUHA_BOT_ID,
  LADDER_BOTS,
  ReasoningTrace,
  StrengthConfig,
  WorkerResponse,
  createCustomVyuhaBot,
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
import { deleteGame, listGames, saveGame } from "@/lib/storage";
import {
  acceptOnlineDraw,
  cacheUserProfile,
  claimOnlineTimeout,
  declineOnlineDraw,
  ensureUserProfile,
  fallbackProfileFromAuthUser,
  joinInviteByCode,
  listCloudGames,
  loadCachedUserProfile,
  offerOnlineDraw,
  requestOrAcceptRematch,
  resignOnlineGame,
  sendChatMessage,
  settleMyOnlineGame,
  signInWithGoogle,
  signOutUser,
  startPresence,
  submitOnlineMove,
  subscribeAuth,
  subscribeChat,
  subscribeGame,
  subscribeOnlineCount,
  subscribeOpponentPresence,
  subscribeServerTimeOffset,
  subscribeUserProfile,
  updatePresenceStatus,
} from "@/lib/onlineService";
import {
  BotProgressEntry,
  ChallengeEntry,
  ChatMessage,
  CloudSavedGame,
  DmInboxItem,
  FriendEntry,
  FriendRequestEntry,
  NotificationItem,
  OnlineGame,
  SentFriendRequestEntry,
  UserProfile,
  categoryForTimeControl,
  tcKeyFor,
} from "@/lib/onlineTypes";
import { playSound } from "@/lib/sounds";

type SidebarTab = "moves" | "why" | "review";
type RightPanelMode = "hub" | "bots" | "coach" | "game";

function coachToStrength(coach: CoachProfile, level: CoachLevel): StrengthConfig {
  const lvl = COACH_LEVELS.find((l) => l.id === level) ?? COACH_LEVELS[1];
  const knobs = knobsForAdaptiveElo(lvl.elo);
  return {
    id: `coach_${coach.id}_${level}`,
    name: coach.name,
    elo: lvl.elo,
    measuredElo: lvl.elo,
    calibrationSource: "internal_anchor",
    style: coach.title,
    description: coach.focus,
    avatar: coach.name.slice(0, 1).toUpperCase(),
    accent: coach.accent,
    maxDepth: knobs.maxDepth,
    maxNodes: knobs.maxNodes,
    thinkMs: knobs.thinkMs,
    noiseCp: knobs.noiseCp,
    multipv: knobs.multipv,
    tempCp: knobs.tempCp,
    bookPly: lvl.elo >= 1200 ? 6 : 2,
  };
}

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

interface LiveEvalSnapshot {
  ply: number;
  fen: string;
  whiteCp: number;
  mateWhite: number | null;
  depth: number;
  nps: number;
  pvSan: string[];
  source: "live" | "hint" | "eval";
}

function toWhiteEval(
  score: number,
  mate: number | null,
  sideToMove: "w" | "b"
): { whiteCp: number; mateWhite: number | null } {
  return {
    whiteCp: sideToMove === "w" ? score : -score,
    mateWhite: mate !== null ? (sideToMove === "w" ? mate : -mate) : null,
  };
}

function pvToSan(fen: string, pvUci: string[], maxPlies = 5): string[] {
  if (!pvUci.length) return [];
  const out: string[] = [];
  try {
    const replay = new Chess(fen);
    for (const u of pvUci.slice(0, maxPlies)) {
      if (!u || u.length < 4 || u === "0000") break;
      const m = replay.move({
        from: u.slice(0, 2),
        to: u.slice(2, 4),
        promotion: u.length > 4 ? u[4] : undefined,
      });
      if (!m) break;
      out.push(m.san);
    }
  } catch {
    return [];
  }
  return out;
}

function formatScore(score: number, mate: number | null, sideToMove: "w" | "b"): string {
  const { whiteCp, mateWhite } = toWhiteEval(score, mate, sideToMove);
  if (mateWhite !== null) {
    return mateWhite > 0 ? `M${mateWhite}` : `-M${Math.abs(mateWhite)}`;
  }
  if (Math.abs(whiteCp) < 5) return "0.00";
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
  const macDesktop = useSyncExternalStore(
    () => () => {},
    isMacTauri,
    () => false
  );

  // Sync theme with <html>, <body>, <meta name="theme-color">, and native Tauri window chrome.
  useEffect(() => {
    syncAppTheme(prefs.dark);
  }, [prefs.dark]);
  const [showCustomize, setShowCustomize] = useState(false);
  const [mainView, setMainView] = useState<"board" | "profile">("board");
  const [viewedProfile, setViewedProfile] = useState<UserProfile | null>(null);
  const [localProfileGames, setLocalProfileGames] = useState<CloudSavedGame[]>([]);
  const [rightMode, setRightMode] = useState<RightPanelMode>("hub");
  const [railPopover, setRailPopover] = useState<RailPopover>(null);
  const [dmPeer, setDmPeer] = useState<DmPeer | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [onlineLobbyTab, setOnlineLobbyTab] = useState<"quick" | "friend" | "leaders">("quick");
  const [zenMode, setZenMode] = useState(false);

  // Voice Coach state
  const [selectedCoach, setSelectedCoach] = useState<CoachProfile>(VYUHA_COACHES[0]);
  const [coachLevel, setCoachLevel] = useState<CoachLevel>("balanced");
  const [coachColor, setCoachColor] = useState<"w" | "b" | "random">("w");
  const [coachVoiceEnabled, setCoachVoiceEnabled] = useState(true);
  const [coachVoiceEngineMode, setCoachVoiceEngineMode] = useState<VoiceEngineMode>("auto");
  const [coachVerbosity, setCoachVerbosity] = useState<CoachVerbosity>("every");
  const [coachPauseOnBlunder, setCoachPauseOnBlunder] = useState(true);
  const [coachSpeechRate, setCoachSpeechRate] = useState(1.0);
  const [coachSystemVoice, setCoachSystemVoice] = useState<string | null>(null);
  const [coachSpeaking, setCoachSpeaking] = useState(false);
  const [coachModeActive, setCoachModeActive] = useState(false);
  const [coachMessage, setCoachMessage] = useState<string>(VYUHA_COACHES[0].intro);
  const [coachFeedback, setCoachFeedback] = useState<CoachFeedback | null>(null);
  const [coachEvalPending, setCoachEvalPending] = useState(false);
  const [coachPendingTakeback, setCoachPendingTakeback] = useState(false);
  const [showChooseCoach, setShowChooseCoach] = useState(false);

  // Social Hub state
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequestEntry[]>([]);
  const [sentRequests, setSentRequests] = useState<SentFriendRequestEntry[]>([]);
  const [inbox, setInbox] = useState<DmInboxItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [challenges, setChallenges] = useState<ChallengeEntry[]>([]);
  const [presenceMap, setPresenceMap] = useState<Record<string, boolean>>({});
  const [localBotProgress, setLocalBotProgress] = useState<Record<string, BotProgressEntry>>({});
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
  const [evalByPly, setEvalByPly] = useState<Record<number, LiveEvalSnapshot>>({});
  const [hintArrow, setHintArrow] = useState<Arrow | null>(null);

  const [showNewGame, setShowNewGame] = useState(false);
  const [modalColor, setModalColor] = useState<"w" | "b" | "random">("w");
  const [modalBot, setModalBot] = useState<StrengthConfig>(() => LADDER_BOTS.find((b) => b.id === "ananya") ?? LADDER_BOTS[0]);
  const [customVyuhaElo, setCustomVyuhaElo] = useState<number>(() => {
    if (typeof window === "undefined") return 1200;
    const raw = Number(window.localStorage.getItem("vyuha_custom_elo"));
    return Number.isFinite(raw) ? Math.max(100, Math.min(3000, Math.round(raw / 50) * 50)) : 1200;
  });
  const handleCustomVyuhaElo = useCallback((next: number) => {
    const clamped = Math.max(100, Math.min(3000, Math.round(next / 50) * 50));
    setCustomVyuhaElo(clamped);
    try {
      window.localStorage.setItem("vyuha_custom_elo", String(clamped));
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }, []);
  const [modalTc, setModalTc] = useState<TimeControl>(TIME_CONTROLS[4]);
  const [modalAdaptive, setModalAdaptive] = useState(false);

  const [trace, setTrace] = useState<ReasoningTrace | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [adaptive, setAdaptive] = useState<AdaptiveState>(() => createAdaptiveState(false, 1320));

  const [review, setReview] = useState<GameReviewSummary | null>(null);
  const [reviewProgress, setReviewProgress] = useState<{ cur: number; total: number } | null>(null);
  const [showSaved, setShowSaved] = useState(false);
  const [savedGames, setSavedGames] = useState<SavedGameListItem[]>([]);
  const [announcement, setAnnouncement] = useState("");

  // Firebase Auth & Online Multiplayer state
  const [authLoading, setAuthLoading] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [onlineCount, setOnlineCount] = useState(0);
  const [showOnlineLobby, setShowOnlineLobby] = useState(false);
  const [onlineGameId, setOnlineGameId] = useState<string | null>(null);
  const [onlineGame, setOnlineGame] = useState<OnlineGame | null>(null);
  const [onlineOppOnline, setOnlineOppOnline] = useState(false);
  const [onlineChat, setOnlineChat] = useState<ChatMessage[]>([]);
  const [onlineRatingDelta, setOnlineRatingDelta] = useState<number | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const [pgnInput, setPgnInput] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const workerRef = useRef<EngineClient | null>(null);
  const reqIdRef = useRef(0);
  const reqPurposeRef = useRef<"bot" | "hint" | "review" | "coach_after" | "eval">("bot");
  const reqTurnRef = useRef<"w" | "b">("w");
  const reqPlyRef = useRef<number>(0);
  const reqFenRef = useRef<string>("");
  const evalByPlyRef = useRef<Record<number, LiveEvalSnapshot>>({});
  const botSpeechPlyRef = useRef<number | null>(null);
  const evalTimerRef = useRef<number | null>(null);
  const reviewStateRef = useRef<{
    active: boolean;
    plyIdx: number;
    prevWhiteCp: number;
    prevMate: number | null;
    prevBest: string;
    plies: PlyReview[];
  } | null>(null);
  const traceReqIdRef = useRef(0);
  const tracePurposeRef = useRef<"why" | "coach" | "coach_before">("why");
  const assistsUsedRef = useRef<{ hints: number; undos: number }>({ hints: 0, undos: 0 });
  const gameStartedAtRef = useRef<number>(0);
  const activeSavedGameIdRef = useRef<string | null>(null);
  const activeSavedOwnerUidRef = useRef<string | null>(null);
  const coachModeActiveRef = useRef(false);
  const coachVoiceEnabledRef = useRef(true);
  const coachVoiceEngineRef = useRef<VoiceEngineMode>("auto");
  const coachVerbosityRef = useRef<CoachVerbosity>("every");
  const coachPauseOnBlunderRef = useRef(true);
  const coachSpeechRateRef = useRef(1.0);
  const coachSystemVoiceRef = useRef<string | null>(null);
  const coachEvalPendingRef = useRef(false);
  const coachPendingTakebackRef = useRef(false);
  const coachFeedbackIdRef = useRef(0);
  const coachEvalRef = useRef<{
    id: number;
    ply: number;
    fenBefore: string;
    fenAfter: string;
    moveUci: string;
    moveSan: string;
    uciHistoryAfter: string[];
    beforeTrace: ReasoningTrace | null;
  } | null>(null);
  const selectedCoachRef = useRef<CoachProfile>(VYUHA_COACHES[0]);
  const coachLevelRef = useRef<CoachLevel>("balanced");
  const coachPrefsHydratedRef = useRef<string | null>(null);
  const botRef = useRef<StrengthConfig>(bot);
  const playerColorRef = useRef<"w" | "b">(playerColor);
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
  const profileRef = useRef<UserProfile | null>(profile);
  const onlineGameRef = useRef<OnlineGame | null>(onlineGame);
  const serverOffsetRef = useRef(0);
  const lastOnlinePlyRef = useRef(-1);
  const settledGameIdRef = useRef<string | null>(null);
  const timeoutClaimedRef = useRef<string | null>(null);
  const autoJoinHandledRef = useRef(false);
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
    profileRef.current = profile;
  }, [profile]);
  useEffect(() => {
    onlineGameRef.current = onlineGame;
  }, [onlineGame]);
  useEffect(() => {
    serverOffsetRef.current = serverOffsetMs;
  }, [serverOffsetMs]);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  useEffect(() => {
    coachModeActiveRef.current = coachModeActive;
  }, [coachModeActive]);
  useEffect(() => {
    coachVoiceEnabledRef.current = coachVoiceEnabled;
  }, [coachVoiceEnabled]);
  useEffect(() => {
    coachVoiceEngineRef.current = coachVoiceEngineMode;
  }, [coachVoiceEngineMode]);
  useEffect(() => {
    coachVerbosityRef.current = coachVerbosity;
  }, [coachVerbosity]);
  useEffect(() => {
    coachPauseOnBlunderRef.current = coachPauseOnBlunder;
  }, [coachPauseOnBlunder]);
  useEffect(() => {
    coachSpeechRateRef.current = coachSpeechRate;
  }, [coachSpeechRate]);
  useEffect(() => {
    coachSystemVoiceRef.current = coachSystemVoice;
  }, [coachSystemVoice]);
  useEffect(() => {
    coachEvalPendingRef.current = coachEvalPending;
  }, [coachEvalPending]);
  useEffect(() => {
    coachPendingTakebackRef.current = coachPendingTakeback;
  }, [coachPendingTakeback]);
  useEffect(() => {
    selectedCoachRef.current = selectedCoach;
  }, [selectedCoach]);
  useEffect(() => {
    coachLevelRef.current = coachLevel;
  }, [coachLevel]);
  useEffect(() => {
    botRef.current = bot;
  }, [bot]);
  useEffect(() => {
    playerColorRef.current = playerColor;
  }, [playerColor]);

  // Hydrate guest bot mastery progress once on client mount.
  useEffect(() => {
    const loaded = loadLocalBotProgress();
    if (Object.keys(loaded).length > 0) {
      queueMicrotask(() => setLocalBotProgress(loaded));
    }
    gameStartedAtRef.current = Date.now();
  }, []);

  const speakCoach = useCallback(
    (text: string, coachOverride?: CoachProfile, force = false) => {
      const target = coachOverride ?? selectedCoachRef.current;
      setCoachMessage(text);
      if (!force && !coachVoiceEnabledRef.current) return;
      coachVoiceEngine.speak(text, target, {
        engine: coachVoiceEngineRef.current,
        rateMultiplier: coachSpeechRateRef.current,
        overrideVoiceName: coachSystemVoiceRef.current,
        onStart: () => setCoachSpeaking(true),
        onEnd: () => setCoachSpeaking(false),
      });
    },
    []
  );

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
  const isOnlineMode = Boolean(onlineGameId && onlineGame);
  const isOnlineWaiting = isOnlineMode && onlineGame?.status === "waiting";
  const isOnlineActive = isOnlineMode && onlineGame?.status === "active";
  const isOnlineFairPlayLock = isOnlineWaiting || isOnlineActive;
  const effectiveMyColor: "w" | "b" =
    isOnlineMode && onlineGame && profile
      ? onlineGame.white?.uid === profile.uid
        ? "w"
        : "b"
      : playerColor;
  const isAtLatest = viewPly === fens.length - 1;
  const isGameActive = isOnlineMode ? isOnlineActive : !gameResult && !chessNow.isGameOver();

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
      return {
        whiteCp: viewedTerminal.whiteCp,
        mateWhite: null as number | null,
        terminalLabel: viewedTerminal.label,
        hasEval: true,
        depth: null as number | null,
        nps: 0,
        pvSan: [] as string[],
      };
    }
    if (currentPlyReview) {
      return {
        whiteCp: currentPlyReview.evalAfterWhiteCp,
        mateWhite: currentPlyReview.mateWhite,
        terminalLabel: null as string | null,
        hasEval: true,
        depth: null as number | null,
        nps: 0,
        pvSan: currentPlyReview.bestUci
          ? pvToSan(fens[Math.max(0, viewPly - 1)] ?? viewedFen, [currentPlyReview.bestUci], 1)
          : [],
      };
    }
    const cached = evalByPly[viewPly];
    if (cached && cached.fen === viewedFen) {
      return {
        whiteCp: cached.whiteCp,
        mateWhite: cached.mateWhite,
        terminalLabel: null as string | null,
        hasEval: true,
        depth: cached.depth,
        nps: cached.nps,
        pvSan: cached.pvSan,
      };
    }
    return {
      whiteCp: 0,
      mateWhite: null as number | null,
      terminalLabel: null as string | null,
      hasEval: false,
      depth: null as number | null,
      nps: 0,
      pvSan: [] as string[],
    };
  }, [viewedTerminal, currentPlyReview, evalByPly, viewPly, viewedFen, fens]);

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
      const id = `${Date.now()}`;
      const openingStr = op ? `${op.eco} ${op.name}` : undefined;
      const curProfile = profileRef.current;
      const curTc = tcRef.current;
      const isCoach = coachModeActiveRef.current;
      const curCoach = selectedCoachRef.current;
      const curCoachLvl = coachLevelRef.current;
      const curBot = botRef.current;
      const lower = resultText.toLowerCase();
      const isDraw =
        lower === "1/2-1/2" ||
        lower.includes("draw") ||
        lower.includes("stalemate") ||
        lower.includes("insufficient") ||
        lower.includes("repetition") ||
        lower.includes("50-move");
      const whiteWon = lower === "1-0" || lower.includes("white wins");
      const score: 1 | 0.5 | 0 = isDraw
        ? 0.5
        : (whiteWon && playerColor === "w") || (!whiteWon && playerColor === "b")
        ? 1
        : 0;
      const durationSec = Math.max(
        1,
        Math.round((Date.now() - (gameStartedAtRef.current || Date.now())) / 1000)
      );
      const assists = { ...assistsUsedRef.current };
      const category = curTc.baseSec > 0 ? categoryForTimeControl(curTc.baseSec, curTc.incSec) : "unlimited";
      const meSide = {
        uid: curProfile?.uid,
        name: curProfile?.displayName ?? "You",
        handle: curProfile?.handle,
        photoURL: curProfile?.photoURL ?? null,
        rating: curProfile ? curProfile.ratings[category === "unlimited" ? "rapid" : category] : 1200,
      };
      const oppSide = {
        name: isCoach ? `${curCoach.name} (Coach)` : curBot.name,
        rating: curBot.elo,
        isBot: true,
        botId: curBot.id,
      };

      activeSavedGameIdRef.current = id;
      activeSavedOwnerUidRef.current = curProfile?.uid ?? null;

      void saveGame({
        id,
        dateIso: new Date().toISOString(),
        opponentName: isCoach ? `${curCoach.name} (Coach)` : curBot.name,
        opponentElo: curBot.elo,
        playerColor,
        result: resultText,
        opening: openingStr,
        pgn: replay.pgn(),
        uciMoves: movesUci,
        sanMoves: movesSan,
        startFen: fenStart,
      });

      if (curProfile) {
        const summary: CloudSavedGame = {
          gameId: id,
          kind: isCoach ? "coach" : "bot",
          rated: false,
          opponentName: isCoach ? `${curCoach.name} (Coach)` : curBot.name,
          opponentRating: curBot.elo,
          white: playerColor === "w" ? meSide : oppSide,
          black: playerColor === "b" ? meSide : oppSide,
          playerColor,
          score,
          result: resultText,
          opening: openingStr,
          openingEco: op?.eco,
          openingName: op?.name,
          tcKey: curTc.baseSec > 0 ? tcKeyFor(curTc.baseSec, curTc.incSec) : "∞",
          category,
          movesCount: Math.ceil(movesUci.length / 2),
          plyCount: movesUci.length,
          durationSec,
          coachId: isCoach ? curCoach.id : undefined,
          coachLevel: isCoach ? curCoachLvl : undefined,
          assistsUsed: assists,
          dateMs: Date.now(),
        };
        void saveDetailedGame(curProfile.uid, summary, {
          startFen: fenStart,
          finalFen: replay.fen(),
          pgn: replay.pgn(),
          uciMoves: movesUci.join(" "),
          sanMoves: movesSan.join(" "),
        });
      }

      // Award 1–2 stars immediately on defeating a ladder bot/legend (3 stars unlocked after >=80% Review).
      if (score === 1 && !isCoach && curBot.id !== CUSTOM_VYUHA_BOT_ID) {
        const stars: 1 | 2 = assists.hints === 0 && assists.undos === 0 ? 2 : 1;
        const updatedLocal = saveLocalBotProgress(curBot.id, stars);
        setLocalBotProgress(updatedLocal);
        if (curProfile) {
          void recordBotMastery(curProfile.uid, curBot.id, stars);
        }
      }
    },
    [playerColor]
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

      // Align sound cue with placement/touchdown beat of guided flight (normal 460ms, snappy 240ms, off 0ms).
      const soundDelay = animModeRef.current === "normal" ? 410 : animModeRef.current === "snappy" ? 210 : 0;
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
        botSpeechPlyRef.current = null;
        persistRef.current(resultText, nextUci, nextSan, startFen);
        if (coachModeActiveRef.current) {
          speakCoach(
            endMoment === "player_won"
              ? `Well played! ${resultText} Run Review to check your accuracy.`
              : `Good game! ${resultText} Let's inspect the turning points together.`
          );
        }
        emitSound("gameover");
      } else if (c.inCheck()) {
        setAnnouncement(`${res.san}, check.`);
        setBotSpeech(pickBotLine(bot.elo, isBot ? "bot_check" : "player_check", nextUci.length));
        botSpeechPlyRef.current = nextUci.length;
        emitSound("check");
      } else if (res.promotion) {
        setAnnouncement(`${res.san}, promotion.`);
        setBotSpeech(pickBotLine(bot.elo, "promote", nextUci.length));
        botSpeechPlyRef.current = nextUci.length;
        emitSound("promote");
      } else if (res.flags.includes("k") || res.flags.includes("q")) {
        setAnnouncement(res.san);
        setBotSpeech(pickBotLine(bot.elo, "castle", nextUci.length));
        botSpeechPlyRef.current = nextUci.length;
        emitSound("castle");
      } else if (res.captured) {
        setAnnouncement(res.san);
        if (res.captured === "q" || res.captured === "r") {
          setBotSpeech(pickBotLine(bot.elo, isBot ? "bot_capture_big" : "player_capture_big", nextUci.length));
          botSpeechPlyRef.current = nextUci.length;
        } else if (
          botSpeechPlyRef.current !== null &&
          nextUci.length - botSpeechPlyRef.current >= 2
        ) {
          setBotSpeech(null);
          botSpeechPlyRef.current = null;
        }
        emitSound("capture");
      } else {
        setAnnouncement(res.san);
        if (
          botSpeechPlyRef.current !== null &&
          nextUci.length - botSpeechPlyRef.current >= 2
        ) {
          setBotSpeech(null);
          botSpeechPlyRef.current = null;
        }
        emitSound("move");
      }

      if (isBot) {
        setThinking(false);
        if (coachModeActiveRef.current && !c.isGameOver() && !coachPendingTakebackRef.current) {
          const curCoach = selectedCoachRef.current;
          const opInfo = nextUci.length <= 10 ? lookupOpening(nextUci) : null;
          const replyNote = buildCoachReplyNote({
            id: ++coachFeedbackIdRef.current,
            coach: curCoach,
            ply: nextUci.length,
            fenBefore: fens[fens.length - 1],
            moveUci: `${from}${to}${promotion ?? ""}`,
            moveSan: res.san,
            openingName: opInfo?.name ?? null,
          });
          setCoachFeedback(replyNote);
          setCoachMessage(replyNote.text);
          if (
            coachVoiceEnabledRef.current &&
            (coachVerbosityRef.current === "every" || c.inCheck() || Boolean(opInfo && nextUci.length <= 4))
          ) {
            coachVoiceEngine.speak(replyNote.text, curCoach, {
              engine: coachVoiceEngineRef.current,
              rateMultiplier: coachSpeechRateRef.current,
              overrideVoiceName: coachSystemVoiceRef.current,
              onStart: () => setCoachSpeaking(true),
              onEnd: () => setCoachSpeaking(false),
            });
          }
        }
        const queued = premoveRef.current;
        if (queued && !c.isGameOver()) {
          if (premoveTimerRef.current !== null) window.clearTimeout(premoveTimerRef.current);
          const pmWait = animModeRef.current === "normal" ? 560 : animModeRef.current === "snappy" ? 300 : 0;
          premoveTimerRef.current = window.setTimeout(() => {
            premoveTimerRef.current = null;
            setPremove(null);
            applyRef.current?.(queued.from, queued.to, queued.promotion, false);
          }, pmWait);
        }
      }
      return true;
    },
    [fens, uciMoves, sanMoves, tc, bot.elo, playerColor, startFen, speakCoach]
  );

  useEffect(() => {
    applyRef.current = applyMoveToState;
  }, [applyMoveToState]);

  // Boot engine backend: native Rust IPC thread inside Tauri v2, or WASM Web Worker in browsers.
  useEffect(() => {
    const worker = createEngineClient();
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
        setCoachEvalPending(false);
        coachEvalRef.current = null;
        reviewStateRef.current = null;
      } else if (msg.type === "info") {
        const purpose = reqPurposeRef.current;
        if (msg.reqId === reqIdRef.current && purpose !== "review") {
          const curAdaptive = adaptiveRef.current;
          const activeBotElo = curAdaptive.enabled ? curAdaptive.currentElo : botRef.current.elo;
          const skipNoisyBotInfo = purpose === "bot" && activeBotElo < 1100;
          if (!skipNoisyBotInfo && reqFenRef.current) {
            const { whiteCp, mateWhite } = toWhiteEval(msg.score, msg.mate, reqTurnRef.current);
            const snap: LiveEvalSnapshot = {
              ply: reqPlyRef.current,
              fen: reqFenRef.current,
              whiteCp,
              mateWhite,
              depth: msg.depth,
              nps: msg.nps,
              pvSan: pvToSan(reqFenRef.current, msg.pv, 5),
              source: purpose === "hint" ? "hint" : purpose === "eval" ? "eval" : "live",
            };
            const prevSnap = evalByPlyRef.current[snap.ply];
            if (!prevSnap || prevSnap.fen !== snap.fen || snap.depth >= prevSnap.depth) {
              evalByPlyRef.current = { ...evalByPlyRef.current, [snap.ply]: snap };
              setEvalByPly(evalByPlyRef.current);
            }
          }
        }
      } else if (msg.type === "trace") {
        if (msg.reqId === traceReqIdRef.current) {
          setTrace(msg.trace);
          setTraceLoading(false);
          if (activeTabRef.current !== "why") setHasUnreadTrace(true);
          if (tracePurposeRef.current === "coach_before" && coachModeActiveRef.current && coachEvalRef.current) {
            tracePurposeRef.current = "why";
            coachEvalRef.current.beforeTrace = msg.trace;
            reqIdRef.current += 1;
            reqPurposeRef.current = "coach_after";
            try {
              const afterBoard = new Chess(coachEvalRef.current.fenAfter);
              reqTurnRef.current = afterBoard.turn();
              reqFenRef.current = coachEvalRef.current.fenAfter;
              reqPlyRef.current = coachEvalRef.current.ply;
            } catch {
              reqTurnRef.current = coachEvalRef.current.ply % 2 === 0 ? "w" : "b";
              reqFenRef.current = coachEvalRef.current.fenAfter;
              reqPlyRef.current = coachEvalRef.current.ply;
            }
            worker.postMessage({
              type: "go",
              reqId: reqIdRef.current,
              fen: startFenRef.current,
              moves: coachEvalRef.current.uciHistoryAfter,
              maxDepth: 4,
              maxNodes: 12000,
              thinkMs: 140,
            });
          } else if (tracePurposeRef.current === "coach" && coachModeActiveRef.current) {
            tracePurposeRef.current = "why";
            const threatText = msg.trace.threats?.[0]?.description;
            const curSan = sanMovesRef.current[sanMovesRef.current.length - 1] ?? "that move";
            const spoken = threatText
              ? `After ${curSan}, ${threatText}`
              : `${curSan} focuses on ${msg.trace.planLabel.toLowerCase()}.`;
            speakCoach(spoken);
          }
        }
      } else if (msg.type === "stopped") {
        setThinking(false);
      } else if (msg.type === "bestmove") {
        if (msg.reqId !== reqIdRef.current) return;
        const purposeAtDone = reqPurposeRef.current;
        if (purposeAtDone === "eval") {
          if (reqFenRef.current) {
            const { whiteCp, mateWhite } = toWhiteEval(msg.score, msg.mate, reqTurnRef.current);
            const prevSnap = evalByPlyRef.current[reqPlyRef.current];
            const snap: LiveEvalSnapshot = {
              ply: reqPlyRef.current,
              fen: reqFenRef.current,
              whiteCp,
              mateWhite,
              depth: msg.depth,
              nps: prevSnap?.fen === reqFenRef.current ? prevSnap.nps : 0,
              pvSan: pvToSan(reqFenRef.current, msg.pv, 5),
              source: "eval",
            };
            if (!prevSnap || prevSnap.fen !== snap.fen || snap.depth >= prevSnap.depth) {
              evalByPlyRef.current = { ...evalByPlyRef.current, [snap.ply]: snap };
              setEvalByPly(evalByPlyRef.current);
            }
          }
          return;
        }
        setThinking(false);
        const bm = msg.bestMove;

        // Live Coach post-move evaluation: grade user move, offer Take Back on mistakes/blunders.
        if (purposeAtDone === "coach_after" && coachModeActiveRef.current) {
          reqPurposeRef.current = "bot";
          const pending = coachEvalRef.current;
          coachEvalRef.current = null;
          if (!pending) {
            setCoachEvalPending(false);
            return;
          }
          if (reqFenRef.current) {
            const { whiteCp, mateWhite } = toWhiteEval(msg.score, msg.mate, reqTurnRef.current);
            const prevSnap = evalByPlyRef.current[pending.ply];
            const snap: LiveEvalSnapshot = {
              ply: pending.ply,
              fen: pending.fenAfter,
              whiteCp,
              mateWhite,
              depth: msg.depth,
              nps: prevSnap?.fen === pending.fenAfter ? prevSnap.nps : 0,
              pvSan: pvToSan(pending.fenAfter, msg.pv, 5),
              source: "eval",
            };
            evalByPlyRef.current = { ...evalByPlyRef.current, [snap.ply]: snap };
            setEvalByPly(evalByPlyRef.current);
          }
          const afterTraceShim: ReasoningTrace = {
            bestMove: bm && bm !== "0000" ? bm : "",
            score: msg.score,
            mate: msg.mate,
            planLabel: "",
            topLines: bm && bm !== "0000" ? [{ move: bm, score: msg.score }] : [],
            threats: [],
            evalDelta: {
              material: 0,
              pst: 0,
              passedPawns: 0,
              pawnStructure: 0,
              bishopPair: 0,
              rookFiles: 0,
              mobility: 0,
              kingSafety: 0,
              total: 0,
            },
            summary: "",
          };
          const curCoach = selectedCoachRef.current;
          const fb = buildPlayerMoveFeedback({
            id: pending.id,
            coach: curCoach,
            ply: pending.ply,
            uciHistoryAfter: pending.uciHistoryAfter,
            fenBefore: pending.fenBefore,
            fenAfter: pending.fenAfter,
            moveUci: pending.moveUci,
            moveSan: pending.moveSan,
            beforeTrace: pending.beforeTrace,
            afterTrace: afterTraceShim,
          });
          setCoachFeedback(fb);
          setCoachMessage(fb.text);
          const shouldSpeak =
            coachVoiceEnabledRef.current &&
            (coachVerbosityRef.current === "every" ||
              fb.verdict === "blunder" ||
              fb.verdict === "mistake" ||
              fb.verdict === "great" ||
              fb.verdict === "book");
          if (shouldSpeak) {
            coachVoiceEngine.speak(fb.text, curCoach, {
              engine: coachVoiceEngineRef.current,
              rateMultiplier: coachSpeechRateRef.current,
              overrideVoiceName: coachSystemVoiceRef.current,
              onStart: () => setCoachSpeaking(true),
              onEnd: () => setCoachSpeaking(false),
            });
          }
          if (coachPauseOnBlunderRef.current && fb.suggestTakeback && fb.canRetry) {
            setCoachPendingTakeback(true);
            setCoachEvalPending(false);
          } else {
            setCoachPendingTakeback(false);
            setCoachEvalPending(false);
          }
          return;
        }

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
              maxDepth: 7,
              maxNodes: 20000,
              thinkMs: 180,
            });
          } else {
            rs.active = false;
            setReviewProgress(null);
            if (rs.plies.length === 0) {
              flashToast("Could not analyze game — please retry review");
              return;
            }
            const summary = summarizeReview(rs.plies);
            setReview(summary);
            flashToast("Game review ready");
            if (activeSavedGameIdRef.current && activeSavedOwnerUidRef.current) {
              void saveCachedReview(
                activeSavedOwnerUidRef.current,
                activeSavedGameIdRef.current,
                summary
              );
            }
            const curBot = botRef.current;
            const myAcc =
              playerColorRef.current === "w" ? summary.whiteAccuracy : summary.blackAccuracy;
            const assists = assistsUsedRef.current;
            if (
              !coachModeActiveRef.current &&
              curBot.id !== CUSTOM_VYUHA_BOT_ID &&
              assists.hints === 0 &&
              assists.undos === 0 &&
              myAcc >= 80 &&
              activeSavedGameIdRef.current
            ) {
              const finalFen = fensRef.current[fensRef.current.length - 1];
              const fc = finalFen ? new Chess(finalFen) : null;
              const playerMatedBot =
                Boolean(fc?.isCheckmate()) && fc?.turn() !== playerColorRef.current;
              if (playerMatedBot) {
                setLocalBotProgress(saveLocalBotProgress(curBot.id, 3, myAcc));
                if (profileRef.current) {
                  void recordBotMastery(profileRef.current.uid, curBot.id, 3, myAcc);
                }
              }
            }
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
          const from = bm.slice(0, 2);
          const to = bm.slice(2, 4);
          setHintArrow({ from, to, color: "#10b981" });
          const curFen = fensRef.current[fensRef.current.length - 1] ?? "startpos";
          if (reqFenRef.current) {
            const { whiteCp, mateWhite } = toWhiteEval(msg.score, msg.mate, reqTurnRef.current);
            const prevSnap = evalByPlyRef.current[reqPlyRef.current];
            const snap: LiveEvalSnapshot = {
              ply: reqPlyRef.current,
              fen: reqFenRef.current,
              whiteCp,
              mateWhite,
              depth: msg.depth,
              nps: prevSnap?.fen === reqFenRef.current ? prevSnap.nps : 0,
              pvSan: pvToSan(reqFenRef.current, msg.pv, 5),
              source: "hint",
            };
            evalByPlyRef.current = { ...evalByPlyRef.current, [snap.ply]: snap };
            setEvalByPly(evalByPlyRef.current);
          }
          const sanHint = uciToSan(curFen, bm) ?? bm;
          flashToast(`Hint: ${sanHint}`);
          if (coachModeActiveRef.current) {
            speakCoach(`Take a look at ${sanHint} — it activates your position nicely.`);
          }
        } else {
          // Signature middlegame style selection for Legend Coaches & Play Bots legends.
          let chosenMove = bm;
          const curFenNow = fensRef.current[fensRef.current.length - 1] ?? "startpos";
          const curBot = botRef.current;
          const activeCoach = coachModeActiveRef.current
            ? selectedCoachRef.current
            : curBot.id.startsWith("legend_")
            ? VYUHA_COACHES.find((c) => c.id === curBot.id.slice("legend_".length)) ?? null
            : null;
          const curAdaptive = adaptiveRef.current;
          const curElo = curAdaptive.enabled ? curAdaptive.currentElo : curBot.elo;
          if (activeCoach && curElo >= 1100 && msg.topLines && msg.topLines.length > 1) {
            const styled = chooseStyledCandidate(activeCoach, curFenNow, msg.topLines);
            if (styled && styled.length >= 4) {
              try {
                const probe = new Chess(curFenNow);
                const legal = probe.move({
                  from: styled.slice(0, 2),
                  to: styled.slice(2, 4),
                  promotion: styled.length > 4 ? styled[4] : undefined,
                });
                if (legal) chosenMove = styled;
              } catch {
                // Keep engine's raw bestMove on any invalid candidate.
              }
            }
          }

          const preMoves = [...uciMovesRef.current];
          const preFen = startFenRef.current;
          traceReqIdRef.current += 1;
          setTraceLoading(true);
          worker.postMessage({
            type: "explain",
            reqId: traceReqIdRef.current,
            fen: preFen,
            moves: preMoves,
            moveUci: chosenMove,
            depth: 2,
          });
          const botEdgeCp = msg.mate !== null ? (msg.mate > 0 ? 800 : -800) : msg.score;
          setAdaptive((prev) => (prev.enabled ? stepAdaptiveElo(prev, -botEdgeCp) : prev));

          const from = chosenMove.slice(0, 2);
          const to = chosenMove.slice(2, 4);
          const promo = chosenMove.length > 4 ? chosenMove[4] : undefined;

          // Natural human-like bot thinking delay (subtracts real search time so deep positions don't double-wait).
          const curTc = tcRef.current;
          const jitter =
            ((msg.reqId * 137 + chosenMove.charCodeAt(0) * 31 + chosenMove.charCodeAt(2) * 17) %
              100) /
            100;
          const minThinkBeat =
            curTc.baseSec === 0 || curTc.baseSec >= 600
              ? Math.round(480 + jitter * 370) // 0.48s – 0.85s crisp rapid/casual pause
              : curTc.baseSec <= 60
              ? Math.round(120 + jitter * 120) // 0.12s – 0.24s bullet tempo
              : Math.round(280 + jitter * 220); // 0.28s – 0.50s blitz tempo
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
  }, [flashToast, speakCoach]);

  // Trigger bot / coach move on bot's turn (paused while Coach evaluates or awaits Take Back).
  useEffect(() => {
    if (isOnlineMode) return;
    if (!engineReady || !isGameActive) return;
    if (chessNow.turn() === playerColor) return;
    if (coachModeActive && (coachEvalPending || coachPendingTakeback)) return;
    const worker = workerRef.current;
    if (!worker) return;

    // Signature opening repertoire for Legend Coaches (in both Coach Mode & Play Bots!)
    const legendId = coachModeActive
      ? selectedCoach.id
      : bot.id.startsWith("legend_")
      ? bot.id.slice("legend_".length)
      : null;
    const curAdaptive = adaptiveRef.current;
    const activeElo = curAdaptive.enabled ? curAdaptive.currentElo : bot.elo;
    if (legendId && activeElo >= 1100 && uciMoves.length < 10) {
      const bookPick = pickLegendOpeningMove(
        legendId,
        chessNow.fen(),
        uciMoves,
        uciMoves.length + legendId.charCodeAt(0)
      );
      if (bookPick) {
        const from = bookPick.uci.slice(0, 2);
        const to = bookPick.uci.slice(2, 4);
        const promo = bookPick.uci.length > 4 ? bookPick.uci[4] : undefined;
        const bookJitter = ((uciMoves.length * 97 + legendId.charCodeAt(0) * 19) % 100) / 100;
        const bookPause =
          tc.baseSec > 0 && tc.baseSec <= 60
            ? Math.round(120 + bookJitter * 100)
            : tc.baseSec > 0 && tc.baseSec <= 180
            ? Math.round(260 + bookJitter * 180)
            : Math.round(420 + bookJitter * 230);
        const waitMs = animModeRef.current === "off" ? 0 : bookPause;
        if (botDelayTimerRef.current !== null) window.clearTimeout(botDelayTimerRef.current);
        botDelayTimerRef.current = window.setTimeout(() => {
          botDelayTimerRef.current = null;
          applyRef.current?.(from, to, promo, true);
        }, waitMs);
        return () => {
          if (botDelayTimerRef.current !== null) {
            window.clearTimeout(botDelayTimerRef.current);
            botDelayTimerRef.current = null;
          }
        };
      }
    }

    reqIdRef.current += 1;
    reqPurposeRef.current = "bot";
    reqTurnRef.current = chessNow.turn();
    reqPlyRef.current = uciMoves.length;
    reqFenRef.current = chessNow.fen();
    setThinking(true);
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
      elo: activeElo,
      useEloCurve: true,
      wantTopLines: Boolean(legendId && activeElo >= 1100),
    });
  }, [
    isOnlineMode,
    engineReady,
    isGameActive,
    chessNow,
    playerColor,
    startFen,
    uciMoves,
    bot,
    tc.baseSec,
    coachModeActive,
    selectedCoach.id,
    coachEvalPending,
    coachPendingTakeback,
  ]);

  // Silent background evaluation for the viewed position (keeps EvalBar accurate even after weak-bot moves or stepping through history).
  useEffect(() => {
    if (evalTimerRef.current !== null) {
      window.clearTimeout(evalTimerRef.current);
      evalTimerRef.current = null;
    }
    if (isOnlineFairPlayLock || !engineReady || thinking || coachEvalPending) return;
    if (reviewStateRef.current?.active || currentPlyReview || chessViewed.isGameOver()) return;
    // Let the bot-turn trigger run immediately without competing for the engine worker.
    if (!isOnlineMode && isAtLatest && isGameActive && chessNow.turn() !== playerColor) return;
    if (evalByPlyRef.current[viewPly]?.fen === viewedFen && evalByPlyRef.current[viewPly].depth >= 5) {
      return;
    }
    const worker = workerRef.current;
    if (!worker) return;
    evalTimerRef.current = window.setTimeout(() => {
      evalTimerRef.current = null;
      if (reviewStateRef.current?.active || thinking || coachEvalPending) return;
      reqIdRef.current += 1;
      reqPurposeRef.current = "eval";
      reqTurnRef.current = chessViewed.turn();
      reqPlyRef.current = viewPly;
      reqFenRef.current = viewedFen;
      worker.postMessage({
        type: "go",
        reqId: reqIdRef.current,
        fen: isAtLatest ? startFen : viewedFen,
        moves: isAtLatest ? uciMoves : [],
        maxDepth: 7,
        maxNodes: 30000,
        thinkMs: 140,
      });
    }, 110);
    return () => {
      if (evalTimerRef.current !== null) {
        window.clearTimeout(evalTimerRef.current);
        evalTimerRef.current = null;
      }
    };
  }, [
    isOnlineFairPlayLock,
    isOnlineMode,
    engineReady,
    thinking,
    coachEvalPending,
    currentPlyReview,
    chessViewed,
    chessNow,
    playerColor,
    isAtLatest,
    isGameActive,
    viewPly,
    viewedFen,
    startFen,
    uciMoves,
  ]);

  // Firebase Auth & User Profile subscription.
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubOffset: (() => void) | null = null;
    let unsubCount: (() => void) | null = null;
    let authSeq = 0;

    const cleanupInner = () => {
      unsubProfile?.();
      unsubProfile = null;
      unsubOffset?.();
      unsubOffset = null;
      unsubCount?.();
      unsubCount = null;
    };

    const unsubAuth = subscribeAuth((user) => {
      const mySeq = ++authSeq;
      cleanupInner();
      if (!user) {
        setProfile(null);
        setAuthLoading(false);
        return;
      }
      // Show cached profile immediately so signed-in sessions never flash to guest_player
      // or disappear if offline during cold launch.
      const cached = loadCachedUserProfile(user.uid);
      setProfile(cached ?? fallbackProfileFromAuthUser(user));
      setAuthLoading(true);
      void ensureUserProfile(user)
        .then((p) => {
          if (mySeq !== authSeq) return;
          cacheUserProfile(p);
          setProfile(p);
          setAuthLoading(false);
          unsubProfile = subscribeUserProfile(user.uid, (next) => {
            if (mySeq === authSeq && next) {
              cacheUserProfile(next);
              setProfile(next);
            }
          });
          unsubOffset = subscribeServerTimeOffset(setServerOffsetMs);
          unsubCount = subscribeOnlineCount(setOnlineCount);
        })
        .catch(() => {
          if (mySeq === authSeq) setAuthLoading(false);
        });
    });

    return () => {
      authSeq += 1;
      unsubAuth();
      cleanupInner();
    };
  }, []);

  // Presence heartbeat with onDisconnect cleanup.
  useEffect(() => {
    if (!profile) return;
    return startPresence(profile, onlineGameId ? "playing" : "idle");
    // Intentionally keyed on uid + game presence state only so rating updates don't flap presence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid, Boolean(onlineGameId)]);

  // Real-time Social Hub subscriptions + one-time coachPrefs hydration.
  const myUidForSocial = profile?.uid ?? null;
  useEffect(() => {
    if (!myUidForSocial) {
      queueMicrotask(() => {
        setFriends([]);
        setFriendRequests([]);
        setSentRequests([]);
        setInbox([]);
        setNotifications([]);
        setChallenges([]);
        setPresenceMap({});
      });
      coachPrefsHydratedRef.current = null;
      return;
    }
    const unsubs = [
      subscribeFriends(myUidForSocial, setFriends),
      subscribeFriendRequests(myUidForSocial, setFriendRequests),
      subscribeSentRequests(myUidForSocial, setSentRequests),
      subscribeInbox(myUidForSocial, setInbox),
      subscribeNotifications(myUidForSocial, setNotifications),
      subscribeIncomingChallenges(myUidForSocial, setChallenges),
      subscribePresenceMap(setPresenceMap),
    ];
    return () => {
      for (const u of unsubs) u();
    };
  }, [myUidForSocial]);

  useEffect(() => {
    if (!profile?.coachPrefs || coachPrefsHydratedRef.current === profile.uid) return;
    coachPrefsHydratedRef.current = profile.uid;
    const saved = VYUHA_COACHES.find((c) => c.id === profile.coachPrefs?.coachId);
    queueMicrotask(() => {
      if (saved) {
        setSelectedCoach(saved);
        setCoachMessage(saved.intro);
      }
      if (profile.coachPrefs?.level) setCoachLevel(profile.coachPrefs.level);
      if (typeof profile.coachPrefs?.voiceEnabled === "boolean") {
        setCoachVoiceEnabled(profile.coachPrefs.voiceEnabled);
      }
      if (profile.coachPrefs?.voiceEngine) {
        setCoachVoiceEngineMode(profile.coachPrefs.voiceEngine);
      }
      if (profile.coachPrefs?.verbosity) {
        setCoachVerbosity(profile.coachPrefs.verbosity);
      }
      if (typeof profile.coachPrefs?.pauseOnBlunder === "boolean") {
        setCoachPauseOnBlunder(profile.coachPrefs.pauseOnBlunder);
      }
      if (typeof profile.coachPrefs?.speechRate === "number") {
        setCoachSpeechRate(profile.coachPrefs.speechRate);
      }
      if (typeof profile.coachPrefs?.systemVoiceName === "string") {
        setCoachSystemVoice(profile.coachPrefs.systemVoiceName);
      }
    });
  }, [profile?.uid, profile?.coachPrefs]);

  const stopSearch = useCallback(() => {
    if (botDelayTimerRef.current !== null) {
      window.clearTimeout(botDelayTimerRef.current);
      botDelayTimerRef.current = null;
    }
    if (premoveTimerRef.current !== null) {
      window.clearTimeout(premoveTimerRef.current);
      premoveTimerRef.current = null;
    }
    if (evalTimerRef.current !== null) {
      window.clearTimeout(evalTimerRef.current);
      evalTimerRef.current = null;
    }
    reqIdRef.current += 1;
    traceReqIdRef.current += 1;
    tracePurposeRef.current = "why";
    reviewStateRef.current = null;
    coachEvalRef.current = null;
    setTraceLoading(false);
    setCoachEvalPending(false);
    setReviewProgress(null);
    setPremove(null);
    workerRef.current?.postMessage({ type: "stop" });
    setThinking(false);
  }, []);

  const handleBackToHub = useCallback(() => {
    stopSearch();
    coachVoiceEngine.stop();
    setShowResultBanner(false);
    setCoachModeActive(false);
    setCoachPendingTakeback(false);
    setCoachEvalPending(false);
    setCoachFeedback(null);
    coachEvalRef.current = null;
    if (onlineGameId) {
      setOnlineGameId(null);
      setOnlineGame(null);
      setOnlineRatingDelta(null);
      setOnlineChat([]);
      if (profileRef.current) {
        void updatePresenceStatus(profileRef.current.uid, "idle");
      }
    }
    setStartFen("startpos");
    setUciMoves([]);
    setSanMoves([]);
    setFens([new Chess().fen()]);
    setViewPly(0);
    setWhiteSec(tc.baseSec);
    setBlackSec(tc.baseSec);
    setGameResult(null);
    evalByPlyRef.current = {};
    setEvalByPly({});
    setBotSpeech(null);
    botSpeechPlyRef.current = null;
    setHintArrow(null);
    setTrace(null);
    setTraceLoading(false);
    setHasUnreadTrace(false);
    setReview(null);
    setReviewProgress(null);
    setActiveTab("moves");
    setMainView("board");
    setRightMode("hub");
  }, [stopSearch, onlineGameId, tc.baseSec]);

  const enterOnlineGame = useCallback(
    (gameId: string) => {
      stopSearch();
      setShowOnlineLobby(false);
      setShowNewGame(false);
      setShowSaved(false);
      setMainView("board");
      setCoachModeActive(false);
      setRightMode("game");
      webSpeechProvider.stop();
      setOnlineGameId(gameId);
      setOnlineGame(null);
      setOnlineChat([]);
      setOnlineRatingDelta(null);
      setGameResult(null);
      setShowResultBanner(false);
      evalByPlyRef.current = {};
      setEvalByPly({});
      botSpeechPlyRef.current = null;
      setHintArrow(null);
      setTrace(null);
      setTraceLoading(false);
      setHasUnreadTrace(false);
      setReview(null);
      setActiveTab("moves");
      lastOnlinePlyRef.current = -1;
      settledGameIdRef.current = null;
      timeoutClaimedRef.current = null;
      if (profileRef.current) {
        void updatePresenceStatus(profileRef.current.uid, "playing");
      }
    },
    [stopSearch]
  );

  // Auto-join private friend room from `?game=CODE` URL parameter once signed in.
  useEffect(() => {
    if (!profile || autoJoinHandledRef.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("game");
    if (!code) return;
    autoJoinHandledRef.current = true;
    void joinInviteByCode(profile, code)
      .then((gameId) => {
        window.history.replaceState({}, "", window.location.pathname);
        enterOnlineGame(gameId);
      })
      .catch((err) => {
        flashToast(err instanceof Error ? err.message : "Could not join invite");
      });
  }, [profile, enterOnlineGame, flashToast]);

  // Live RTDB Online Game + Chat + Opponent Presence subscription.
  useEffect(() => {
    if (!onlineGameId) return;
    let unsubOpp: (() => void) | null = null;
    let currentOppUid: string | null = null;

    const unsubGame = subscribeGame(onlineGameId, (game) => {
      if (!game) {
        flashToast("Online game ended or removed");
        setOnlineGameId(null);
        setOnlineGame(null);
        return;
      }
      setOnlineGame(game);

      const myUid = profileRef.current?.uid;
      const myColor: "w" | "b" = game.white?.uid === myUid ? "w" : "b";
      const opp = myColor === "w" ? game.black : game.white;
      if (opp?.uid && opp.uid !== currentOppUid) {
        currentOppUid = opp.uid;
        unsubOpp?.();
        unsubOpp = subscribeOpponentPresence(opp.uid, setOnlineOppOnline);
      }

      if (game.status === "finished" && game.result && profileRef.current && settledGameIdRef.current !== game.id) {
        settledGameIdRef.current = game.id;
        void settleMyOnlineGame(game, profileRef.current).then((delta) => {
          if (typeof delta === "number") setOnlineRatingDelta(delta);
        });
      }

      if (game.rematchGameId && game.rematchGameId !== onlineGameId) {
        enterOnlineGame(game.rematchGameId);
        return;
      }

      // Replay deterministic move list from RTDB into board state.
      const entries = game.moves
        ? Object.keys(game.moves)
            .sort((a, b) => Number(a) - Number(b))
            .map((k) => game.moves![k])
        : [];
      const replay = game.startFen === "startpos" ? new Chess() : new Chess(game.startFen);
      const nextFens = [replay.fen()];
      const nextUci: string[] = [];
      const nextSan: string[] = [];
      for (const m of entries) {
        try {
          replay.move(m.s);
          nextFens.push(replay.fen());
          nextUci.push(m.u);
          nextSan.push(m.s);
        } catch {
          break;
        }
      }

      const prevPly = lastOnlinePlyRef.current;
      const isInitialLoad = prevPly === -1;
      lastOnlinePlyRef.current = nextUci.length;

      if (isInitialLoad) {
        setPlayerColor(myColor);
        setOrientation(myColor);
        setTc({ label: game.tcKey, baseSec: game.baseSec, incSec: game.incSec });
        setStartFen(game.startFen);
      }

      setUciMoves(nextUci);
      setSanMoves(nextSan);
      setFens(nextFens);
      if (isInitialLoad || nextUci.length > prevPly) {
        setViewPly(nextFens.length - 1);
      }
      setWhiteSec(game.whiteMs / 1000);
      setBlackSec(game.blackMs / 1000);

      if (!isInitialLoad && nextUci.length > prevPly) {
        const lastSan = nextSan[nextSan.length - 1] ?? "";
        if (game.status === "finished") playSound("gameover", soundRef.current);
        else if (replay.inCheck()) playSound("check", soundRef.current);
        else if (lastSan.includes("=")) playSound("promote", soundRef.current);
        else if (lastSan.startsWith("O-O")) playSound("castle", soundRef.current);
        else if (lastSan.includes("x")) playSound("capture", soundRef.current);
        else playSound("move", soundRef.current);

        // Execute queued premove if it just became our turn.
        const queued = premoveRef.current;
        if (queued && game.status === "active" && game.turn === myColor && myUid) {
          if (premoveTimerRef.current !== null) window.clearTimeout(premoveTimerRef.current);
          const pmWait = animModeRef.current === "normal" ? 560 : animModeRef.current === "snappy" ? 300 : 0;
          premoveTimerRef.current = window.setTimeout(() => {
            premoveTimerRef.current = null;
            setPremove(null);
            void submitOnlineMove(game, myUid, queued.from, queued.to, queued.promotion, serverOffsetRef.current)
              .then((ok) => {
                if (!ok) flashToast("Premove rejected — move not submitted.");
              })
              .catch(() => flashToast("Network error submitting premove."));
          }, pmWait);
        }
      }

      if (game.status === "finished" && game.result) {
        const label =
          game.result === "1/2-1/2"
            ? `Draw (${(game.resultReason ?? "draw").replace("_", " ")})`
            : game.result === "1-0"
            ? `White wins (${(game.resultReason ?? "finished").replace("_", " ")})`
            : `Black wins (${(game.resultReason ?? "finished").replace("_", " ")})`;
        setGameResult(label);
        if (!isInitialLoad) setShowResultBanner(true);

        if (profileRef.current && settledGameIdRef.current !== game.id) {
          settledGameIdRef.current = game.id;
          void settleMyOnlineGame(game, profileRef.current).then((delta) => {
            if (typeof delta === "number") setOnlineRatingDelta(delta);
          });
        }
      } else if (game.status === "aborted") {
        setGameResult("Game aborted");
        setShowResultBanner(true);
      }
    });

    const unsubChat = subscribeChat(onlineGameId, setOnlineChat);

    return () => {
      unsubGame();
      unsubChat();
      unsubOpp?.();
    };
  }, [onlineGameId, enterOnlineGame, flashToast]);

  // Synchronized live clock tick for Online Multiplayer (using RTDB serverTimeOffset).
  useEffect(() => {
    if (!onlineGame || onlineGame.status !== "active" || onlineGame.ply === 0 || !onlineGame.lastMoveAt) return;
    const timer = window.setInterval(() => {
      const nowServer = Date.now() + serverOffsetRef.current;
      const elapsed = Math.max(0, nowServer - (onlineGame.lastMoveAt ?? nowServer));
      if (onlineGame.turn === "w") {
        const rem = Math.max(0, onlineGame.whiteMs - elapsed);
        setWhiteSec(rem / 1000);
        setBlackSec(onlineGame.blackMs / 1000);
        if (rem <= 0 && timeoutClaimedRef.current !== onlineGame.id) {
          timeoutClaimedRef.current = onlineGame.id;
          void claimOnlineTimeout(onlineGame, "w").then((ok) => {
            if (!ok && timeoutClaimedRef.current === onlineGame.id) timeoutClaimedRef.current = null;
          });
        }
      } else {
        const rem = Math.max(0, onlineGame.blackMs - elapsed);
        setBlackSec(rem / 1000);
        setWhiteSec(onlineGame.whiteMs / 1000);
        if (rem <= 0 && timeoutClaimedRef.current !== onlineGame.id) {
          timeoutClaimedRef.current = onlineGame.id;
          void claimOnlineTimeout(onlineGame, "b").then((ok) => {
            if (!ok && timeoutClaimedRef.current === onlineGame.id) timeoutClaimedRef.current = null;
          });
        }
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [onlineGame]);

  // Clocks (Bot mode only).
  useEffect(() => {
    if (isOnlineMode) return;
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
  }, [isOnlineMode, isGameActive, tc.baseSec, uciMoves.length, chessNow]);

  const startNewGame = useCallback(
    (
      colorChoice: "w" | "b" | "random",
      chosenBot: StrengthConfig,
      chosenTc: TimeControl,
      enableAdaptive = false,
      asCoach?: CoachProfile
    ) => {
      stopSearch();
      webSpeechProvider.stop();
      if (onlineGameId) {
        setOnlineGameId(null);
        setOnlineGame(null);
        setOnlineRatingDelta(null);
        setOnlineChat([]);
        if (profileRef.current) {
          void updatePresenceStatus(profileRef.current.uid, "idle");
        }
      }
      lastPlayerMoveAtRef.current = 0;
      assistsUsedRef.current = { hints: 0, undos: 0 };
      gameStartedAtRef.current = Date.now();
      activeSavedGameIdRef.current = null;
      activeSavedOwnerUidRef.current = null;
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
      botSpeechPlyRef.current = null;
      evalByPlyRef.current = {};
      setEvalByPly({});
      setHintArrow(null);
      setTrace(null);
      setTraceLoading(false);
      setHasUnreadTrace(false);
      setReview(null);
      setReviewProgress(null);
      reviewStateRef.current = null;
      setActiveTab("moves");
      setMainView("board");
      setAdaptive(createAdaptiveState(enableAdaptive && !asCoach, chosenBot.elo));
      setShowNewGame(false);
      setCoachFeedback(null);
      setCoachPendingTakeback(false);
      setCoachEvalPending(false);
      coachEvalRef.current = null;
      if (asCoach) {
        setCoachModeActive(true);
        setRightMode("game");
        speakCoach(asCoach.intro, asCoach);
      } else {
        setCoachModeActive(false);
        setRightMode("game");
      }
      workerRef.current?.postMessage({ type: "newGame" });
    },
    [stopSearch, onlineGameId, speakCoach]
  );

  const handlePlayerMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (!isAtLatest || !isGameActive || chessNow.turn() !== effectiveMyColor) return false;
      if (isOnlineMode && onlineGameRef.current && profileRef.current) {
        // Optimistically check legality synchronously before writing to RTDB.
        const test = new Chess(onlineGameRef.current.fen);
        try {
          const mv = test.move({ from, to, promotion: promotion || undefined });
          if (!mv) return false;
        } catch {
          return false;
        }
        void submitOnlineMove(
          onlineGameRef.current,
          profileRef.current.uid,
          from,
          to,
          promotion,
          serverOffsetRef.current
        )
          .then((ok) => {
            if (!ok) flashToast("Could not play move — sync refreshed.");
          })
          .catch(() => flashToast("Network error — please retry your move."));
        return true;
      }
      const prevMoves = [...uciMoves];
      const fenBeforeMove = fens[prevMoves.length] ?? chessNow.fen();
      const ok = applyMoveToState(from, to, promotion, false);
      if (ok && coachModeActiveRef.current && workerRef.current) {
        const playedUci = `${from}${to}${promotion ?? ""}`;
        let playedSan = playedUci;
        let fenAfterMove = fenBeforeMove;
        try {
          const check = new Chess(fenBeforeMove);
          const mv = check.move({ from, to, promotion: promotion || undefined });
          if (mv) {
            playedSan = mv.san;
            fenAfterMove = check.fen();
          }
        } catch {
          // ignore
        }
        const uciAfter = [...prevMoves, playedUci];
        coachEvalRef.current = {
          id: ++coachFeedbackIdRef.current,
          ply: uciAfter.length,
          fenBefore: fenBeforeMove,
          fenAfter: fenAfterMove,
          moveUci: playedUci,
          moveSan: playedSan,
          uciHistoryAfter: uciAfter,
          beforeTrace: null,
        };
        setCoachPendingTakeback(false);
        setCoachEvalPending(true);
        traceReqIdRef.current += 1;
        tracePurposeRef.current = "coach_before";
        setTraceLoading(true);
        workerRef.current.postMessage({
          type: "explain",
          reqId: traceReqIdRef.current,
          fen: startFen,
          moves: prevMoves,
          moveUci: playedUci,
          depth: 2,
        });
      }
      return ok;
    },
    [isAtLatest, isGameActive, chessNow, effectiveMyColor, isOnlineMode, applyMoveToState, uciMoves, fens, startFen, flashToast]
  );

  const handleTakeback = useCallback(() => {
    if (isOnlineFairPlayLock || uciMoves.length === 0) return;
    assistsUsedRef.current.undos += 1;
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
    if (nextLen === 0) {
      setBotSpeech(null);
      botSpeechPlyRef.current = null;
    }
    const pruned: Record<number, LiveEvalSnapshot> = {};
    for (const [k, v] of Object.entries(evalByPlyRef.current)) {
      const n = Number(k);
      if (n <= nextLen) pruned[n] = v;
    }
    evalByPlyRef.current = pruned;
    setEvalByPly(pruned);
    setCoachPendingTakeback(false);
    setCoachEvalPending(false);
    setCoachFeedback(null);
    coachEvalRef.current = null;
    if (coachModeActiveRef.current) {
      const pool = selectedCoachRef.current.phrases.takebackEncouragement;
      speakCoach(pool[uciMoves.length % pool.length]);
    }
  }, [isOnlineFairPlayLock, uciMoves, sanMoves, fens, chessNow, playerColor, stopSearch, speakCoach]);

  const handleHint = useCallback(() => {
    if (isOnlineFairPlayLock) return;
    if (!engineReady || !isGameActive || chessNow.turn() !== playerColor || !workerRef.current) return;
    assistsUsedRef.current.hints += 1;
    reqIdRef.current += 1;
    reqPurposeRef.current = "hint";
    reqTurnRef.current = chessNow.turn();
    reqPlyRef.current = uciMoves.length;
    reqFenRef.current = chessNow.fen();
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
  }, [isOnlineFairPlayLock, engineReady, isGameActive, chessNow, playerColor, startFen, uciMoves]);

  const handleStartReview = useCallback(() => {
    if (isOnlineFairPlayLock || !engineReady || uciMoves.length === 0 || !workerRef.current) return;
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
      maxDepth: 7,
      maxNodes: 20000,
      thinkMs: 180,
    });
  }, [isOnlineFairPlayLock, engineReady, uciMoves.length, startFen, stopSearch]);

  const loadMergedGames = useCallback(async (): Promise<SavedGameListItem[]> => {
    const local = await listGames();
    const combined = new Map<string, SavedGameListItem>();
    for (const g of local) {
      combined.set(g.id, { ...g, source: "local", kind: "bot" });
    }
    if (profileRef.current) {
      const cloud = await listCloudGames(profileRef.current.uid);
      for (const cg of cloud) {
        if (!combined.has(cg.gameId)) {
          combined.set(cg.gameId, {
            id: cg.gameId,
            dateIso: new Date(cg.dateMs).toISOString(),
            opponentName: cg.opponentName,
            opponentElo: cg.opponentRating,
            playerColor: cg.playerColor,
            result: cg.result,
            opening: cg.opening,
            pgn: "",
            uciMoves: cg.uciMoves ? cg.uciMoves.split(" ").filter(Boolean) : [],
            sanMoves: cg.sanMoves ? cg.sanMoves.split(" ").filter(Boolean) : [],
            startFen: cg.startFen || "startpos",
            source: "cloud",
            kind: cg.kind,
            ratingDelta: cg.ratingDelta,
            plyCount: cg.plyCount,
          });
        }
      }
    }
    return Array.from(combined.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, []);

  const handleOpenSaved = async () => {
    setSavedGames(await loadMergedGames());
    setShowSaved(true);
  };

  const handleOpenProfile = useCallback(async (targetUid?: string) => {
    const local = await listGames();
    setLocalProfileGames(
      local.map((g) => {
        const lower = g.result.toLowerCase();
        const isDraw =
          lower === "1/2-1/2" ||
          lower.includes("draw") ||
          lower.includes("stalemate") ||
          lower.includes("insufficient") ||
          lower.includes("repetition") ||
          lower.includes("50-move");
        const whiteWon = lower === "1-0" || lower.includes("white wins");
        const score: 1 | 0.5 | 0 = isDraw
          ? 0.5
          : (whiteWon && g.playerColor === "w") || (!whiteWon && g.playerColor === "b")
          ? 1
          : 0;
        const matchedBot =
          g.opponentName.toLowerCase() === "vyuha"
            ? createCustomVyuhaBot(g.opponentElo)
            : LADDER_BOTS.find(
                (b) => b.name.toLowerCase() === g.opponentName.toLowerCase()
              );
        const isCoachGame = g.opponentName.toLowerCase().includes("(coach)");
        return {
          gameId: g.id,
          kind: isCoachGame ? "coach" : "bot",
          opponentName: g.opponentName,
          opponentRating: g.opponentElo,
          playerColor: g.playerColor,
          score,
          result: g.result,
          opening: g.opening,
          white:
            g.playerColor === "b" && matchedBot
              ? { name: matchedBot.name, rating: matchedBot.elo, isBot: true, botId: matchedBot.id }
              : undefined,
          black:
            g.playerColor === "w" && matchedBot
              ? { name: matchedBot.name, rating: matchedBot.elo, isBot: true, botId: matchedBot.id }
              : undefined,
          plyCount: g.sanMoves.length,
          movesCount: Math.ceil(g.sanMoves.length / 2),
          dateMs: new Date(g.dateIso).getTime() || Date.now(),
          sanMoves: g.sanMoves.join(" "),
          uciMoves: g.uciMoves.join(" "),
          startFen: g.startFen,
        };
      })
    );
    if (targetUid && targetUid !== profileRef.current?.uid) {
      const pub = await fetchPublicProfile(targetUid);
      setViewedProfile(pub);
    } else {
      setViewedProfile(null);
    }
    setMainView("profile");
  }, []);

  const handleChallengeFriend = useCallback(
    async (friendUid: string) => {
      if (!profileRef.current) {
        flashToast("Sign in first to challenge friends");
        return;
      }
      try {
        const { gameId } = await challengeFriend(profileRef.current, friendUid, 300, 0);
        enterOnlineGame(gameId);
        flashToast("Challenge sent!");
      } catch (err) {
        flashToast(err instanceof Error ? err.message : "Could not send challenge");
      }
    },
    [enterOnlineGame, flashToast]
  );

  const handleAcceptChallenge = useCallback(
    async (inviteCode: string, challengeId?: string, notifId?: string) => {
      if (!profileRef.current) {
        flashToast("Sign in first to accept challenges");
        return;
      }
      const myUid = profileRef.current.uid;
      // Single-use invite link: immediately remove pending card & matching notifications.
      setChallenges((prev) =>
        prev.filter((c) => c.inviteCode !== inviteCode && c.id !== challengeId)
      );
      setNotifications((prev) =>
        prev.filter(
          (n) =>
            n.id !== notifId && !(n.type === "challenge" && n.inviteCode === inviteCode)
        )
      );
      void dismissChallenge(myUid, inviteCode, challengeId, notifId);
      try {
        const gameId = await joinInviteByCode(profileRef.current, inviteCode);
        enterOnlineGame(gameId);
      } catch (err) {
        flashToast(err instanceof Error ? err.message : "Challenge expired or already played");
      }
    },
    [enterOnlineGame, flashToast]
  );

  const handleDeclineChallenge = useCallback(
    async (challenge: ChallengeEntry) => {
      if (!profileRef.current) return;
      const myUid = profileRef.current.uid;
      setChallenges((prev) => prev.filter((c) => c.id !== challenge.id));
      setNotifications((prev) =>
        prev.filter(
          (n) => !(n.type === "challenge" && n.inviteCode === challenge.inviteCode)
        )
      );
      await declineChallenge(myUid, challenge);
      flashToast("Challenge declined");
    },
    [flashToast]
  );

  const handleMessageFriend = useCallback((friend: FriendEntry) => {
    setDmPeer({
      uid: friend.uid,
      displayName: friend.displayName,
      handle: friend.handle,
      photoURL: friend.photoURL,
    });
    setRailPopover("messages");
  }, []);

  const handleAddFriendByUid = useCallback(
    async (targetUid: string) => {
      if (!profileRef.current) return;
      const target = await fetchPublicProfile(targetUid);
      if (!target) {
        flashToast("Player not found");
        return;
      }
      try {
        const outcome = await sendFriendRequest(profileRef.current, {
          uid: target.uid,
          displayName: target.displayName,
          handle: target.handle,
          photoURL: target.photoURL,
          rapid: target.ratings.rapid,
          blitz: target.ratings.blitz,
          bullet: target.ratings.bullet,
        });
        if (outcome === "accepted") flashToast(`You and ${target.displayName} are now friends!`);
        else if (outcome === "already_friends") flashToast(`Already friends with @${target.handle}`);
        else flashToast(`Friend request sent to @${target.handle}`);
      } catch (err) {
        flashToast(err instanceof Error ? err.message : "Could not send friend request");
      }
    },
    [flashToast]
  );

  const persistCoachPrefs = useCallback(
    (
      nextCoach: CoachProfile,
      nextLevel: CoachLevel,
      nextVoice: boolean,
      extras?: {
        voiceEngine?: VoiceEngineMode;
        verbosity?: CoachVerbosity;
        pauseOnBlunder?: boolean;
        speechRate?: number;
        systemVoiceName?: string | null;
      }
    ) => {
      if (!profileRef.current) return;
      void saveCoachPrefs(profileRef.current.uid, {
        coachId: nextCoach.id,
        level: nextLevel,
        voiceEnabled: nextVoice,
        speechRate: extras?.speechRate ?? coachSpeechRateRef.current,
        voiceEngine: extras?.voiceEngine ?? coachVoiceEngineRef.current,
        verbosity: extras?.verbosity ?? coachVerbosityRef.current,
        pauseOnBlunder: extras?.pauseOnBlunder ?? coachPauseOnBlunderRef.current,
        systemVoiceName:
          extras && "systemVoiceName" in extras
            ? extras.systemVoiceName
            : coachSystemVoiceRef.current,
      });
    },
    []
  );

  const loadGameRecord = (
    g: SavedGameListItem,
    autoReview = false,
    cachedReview?: GameReviewSummary | null,
    ownerUid?: string
  ) => {
    try {
      stopSearch();
      webSpeechProvider.stop();
      setCoachModeActive(false);
      setRightMode("game");
      setMainView("board");
      setOnlineGameId(null);
      setOnlineGame(null);
      setOnlineRatingDelta(null);
      setOnlineChat([]);
      const c = g.startFen === "startpos" ? new Chess() : new Chess(g.startFen);
      const f = [c.fen()];
      for (const s of g.sanMoves) {
        c.move(s);
        f.push(c.fen());
      }
      activeSavedGameIdRef.current = g.id;
      activeSavedOwnerUidRef.current = ownerUid ?? profileRef.current?.uid ?? null;
      startFenRef.current = g.startFen;
      uciMovesRef.current = g.uciMoves;
      sanMovesRef.current = g.sanMoves;
      fensRef.current = f;
      setStartFen(g.startFen);
      setUciMoves(g.uciMoves);
      setSanMoves(g.sanMoves);
      setFens(f);
      setViewPly(f.length - 1);
      setGameResult(g.result);
      setShowResultBanner(false);
      evalByPlyRef.current = {};
      setEvalByPly({});
      botSpeechPlyRef.current = null;
      setHintArrow(null);
      setTrace(null);
      setTraceLoading(false);
      setHasUnreadTrace(false);
      setShowSaved(false);
      if (cachedReview) {
        setReview(cachedReview);
        setActiveTab("review");
        flashToast("Loaded cached review");
      } else {
        setReview(null);
        if (autoReview && engineReady && g.uciMoves.length > 0 && workerRef.current) {
          setActiveTab("review");
          reviewStateRef.current = {
            active: true,
            plyIdx: 0,
            prevWhiteCp: 0,
            prevMate: null,
            prevBest: "",
            plies: [],
          };
          setReviewProgress({ cur: 0, total: g.uciMoves.length });
          reqIdRef.current += 1;
          reqPurposeRef.current = "review";
          workerRef.current.postMessage({
            type: "go",
            reqId: reqIdRef.current,
            fen: g.startFen,
            moves: [],
            maxDepth: 7,
            maxNodes: 20000,
            thinkMs: 180,
          });
        } else {
          setActiveTab("moves");
        }
      }
    } catch {
      flashToast("Could not load saved game");
    }
  };

  const handleReviewFromProfile = async (g: CloudSavedGame, ownerUid?: string) => {
    const uid = ownerUid ?? profileRef.current?.uid;
    let sanList = g.sanMoves ? g.sanMoves.split(" ").filter(Boolean) : [];
    let uciList = g.uciMoves ? g.uciMoves.split(" ").filter(Boolean) : [];
    let fenStart = g.startFen || "startpos";
    let cachedReview: GameReviewSummary | null = null;

    if (uid) {
      const archive = await fetchGameArchive(uid, g.gameId);
      if (archive) {
        fenStart = archive.startFen || "startpos";
        sanList = archive.sanMoves ? archive.sanMoves.split(" ").filter(Boolean) : sanList;
        uciList = archive.uciMoves ? archive.uciMoves.split(" ").filter(Boolean) : uciList;
        if (archive.review) cachedReview = archive.review;
      }
    }

    if (sanList.length === 0) {
      flashToast("Game moves unavailable");
      return;
    }

    loadGameRecord(
      {
        id: g.gameId,
        dateIso: new Date(g.dateMs).toISOString(),
        opponentName: g.opponentName,
        opponentElo: g.opponentRating,
        playerColor: g.playerColor,
        result: g.result,
        opening: g.opening,
        pgn: "",
        uciMoves: uciList,
        sanMoves: sanList,
        startFen: fenStart,
      },
      true,
      cachedReview,
      uid
    );
  };

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (
        mainView === "profile" ||
        showNewGame ||
        showSaved ||
        showCustomize ||
        showOnlineLobby ||
        showChooseCoach ||
        showShortcuts
      ) {
        return;
      }
      if (e.key === "ArrowLeft") setViewPly((p) => Math.max(0, p - 1));
      else if (e.key === "ArrowRight") setViewPly((p) => Math.min(fens.length - 1, p + 1));
      else if (e.key === "Home") setViewPly(0);
      else if (e.key === "End") setViewPly(fens.length - 1);
      else if (e.key.toLowerCase() === "f") setOrientation((o) => (o === "w" ? "b" : "w"));
      else if (e.key.toLowerCase() === "u") handleTakeback();
      else if (e.key.toLowerCase() === "h") handleHint();
      else if (e.key.toLowerCase() === "m" && !isOnlineFairPlayLock) {
        updatePrefs({ showHeatmap: !prefs.showHeatmap });
      } else if (e.key.toLowerCase() === "z") setZenMode((z) => !z);
      else if (e.key === "Escape") setPremove(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    fens.length,
    mainView,
    showNewGame,
    showSaved,
    showCustomize,
    showOnlineLobby,
    showChooseCoach,
    showShortcuts,
    isOnlineFairPlayLock,
    prefs.showHeatmap,
    updatePrefs,
    handleTakeback,
    handleHint,
  ]);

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
        evalByPlyRef.current = {};
        setEvalByPly({});
        botSpeechPlyRef.current = null;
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
        evalByPlyRef.current = {};
        setEvalByPly({});
        botSpeechPlyRef.current = null;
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
  const topIsBot = !isOnlineMode && topColor !== playerColor;
  const bottomIsBot = !isOnlineMode && bottomColor !== playerColor;

  const activeTabIdx = TABS.findIndex((t) => t.id === activeTab);

  const renderStrip = (side: "w" | "b", isBot: boolean) => {
    const pieces = side === "w" ? captured.whiteCaptured : captured.blackCaptured;
    const adv = side === "w" ? captured.diff : -captured.diff;
    const clock = side === "w" ? whiteSec : blackSec;
    const isTurn = isGameActive && chessNow.turn() === side;
    const seat = isOnlineMode && onlineGame ? (side === "w" ? onlineGame.white : onlineGame.black) : null;
    const isOnlineOpponent = isOnlineMode && side !== effectiveMyColor;
    const displayName = isOnlineMode
      ? seat?.displayName ?? (isOnlineWaiting ? "Waiting for friend…" : "Opponent")
      : isBot
      ? bot.name
      : profile?.displayName ?? "You";
    const avatarPhoto = isOnlineMode ? seat?.photoURL ?? null : isBot ? null : profile?.photoURL ?? null;
    const avatarLetter = isOnlineMode
      ? (seat?.displayName ?? "?").slice(0, 1).toUpperCase()
      : isBot
      ? bot.avatar
      : profile?.displayName
      ? profile.displayName.slice(0, 1).toUpperCase()
      : null;
    const ratingBadge = isOnlineMode
      ? seat?.rating ?? null
      : isBot
      ? adaptive.enabled
        ? `~${adaptive.currentElo}`
        : bot.elo
      : null;

    return (
      <div
        className={`flex items-center justify-between rounded-xl px-3 py-2 transition-colors duration-200 ${
          isTurn && uciMoves.length > 0
            ? "bg-[var(--surface-panel)] ring-1 ring-emerald-500/35 shadow-sm"
            : "bg-[var(--surface-panel)]/70 ring-1 ring-[var(--border-hairline)]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative shrink-0">
            {avatarPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarPhoto}
                alt=""
                className="h-8 w-8 rounded-xl object-cover shadow-sm ring-1 ring-white/15"
                referrerPolicy="no-referrer"
              />
            ) : isBot ? (
              <CharacterAvatar
                seed={coachModeActive ? selectedCoach.id : bot.id}
                accent={coachModeActive ? selectedCoach.accent : bot.accent}
                skin={coachModeActive ? selectedCoach.skin : undefined}
                hair={coachModeActive ? selectedCoach.hair : undefined}
                outfit={coachModeActive ? selectedCoach.outfit : undefined}
                glasses={coachModeActive ? selectedCoach.glasses : undefined}
                beard={coachModeActive ? selectedCoach.beard : undefined}
                size="sm"
                className={coachModeActive && coachSpeaking ? "ring-2 ring-emerald-400" : ""}
              />
            ) : (
              <div
                className="flex h-8 w-8 items-center justify-center rounded-xl text-xs font-bold tracking-tight text-white shadow-sm ring-1 ring-inset ring-white/15"
                style={{ backgroundColor: isOnlineOpponent ? "#0284c7" : "#475569" }}
              >
                {avatarLetter ?? <UserIcon className="h-4 w-4" aria-hidden="true" />}
              </div>
            )}
            {isOnlineMode && seat && (
              <span
                title={isOnlineOpponent ? (onlineOppOnline ? "Online" : "Offline") : "You"}
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--surface-panel)] ${
                  !isOnlineOpponent || onlineOppOnline ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-bold leading-tight tracking-[-0.01em]">
              <span className="truncate">{displayName}</span>
              {ratingBadge !== null && (
                <span className="rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                  {ratingBadge}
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
                  pieceSet={prefs.pieceSet}
                  onDark={prefs.dark && p[0] === "b"}
                  className={`h-3.5 w-3.5 ${
                    !prefs.dark && p[0] === "w" ? "drop-shadow-[0_0_0.9px_rgba(15,23,42,0.72)]" : ""
                  }`}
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
          {isBot && !coachModeActive && prefs.botBanter && botSpeech && !zenMode && (
            <button
              type="button"
              onClick={() => setBotSpeech(null)}
              title={botSpeech}
              className="anim-panel-reveal hidden max-w-[260px] rounded-xl rounded-bl-sm bg-[var(--surface-subtle)] px-2.5 py-1 text-left text-[11px] font-medium leading-tight text-slate-700 ring-1 ring-[var(--border-hairline)] hover:opacity-80 sm:line-clamp-2 dark:text-slate-200"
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
      <div className="vyuha-arena flex min-h-[100dvh] bg-[var(--surface-canvas)] text-slate-900 transition-colors duration-200 dark:text-slate-100">
        {/* Screen reader live announcer */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>

        {/* Desktop Left Navigation Rail */}
        <NavRail
          engineReady={engineReady}
          engineLoadMs={engineLoadMs}
          engineError={engineError}
          zenMode={zenMode}
          dark={prefs.dark}
          macInset={macDesktop}
          profile={profile}
          onlineCount={onlineCount}
          activeView={mainView}
          activeGameId={onlineGameId}
          onlineChat={onlineChat}
          onSendGameChat={async (text) => {
            if (onlineGame && profile) {
              await sendChatMessage(onlineGame.id, profile, text);
            }
          }}
          openPopover={railPopover}
          onSetPopover={setRailPopover}
          dmPeer={dmPeer}
          onClearDmPeer={() => setDmPeer(null)}
          friends={friends}
          friendRequests={friendRequests}
          sentRequests={sentRequests}
          inbox={inbox}
          notifications={notifications}
          challenges={challenges}
          presenceMap={presenceMap}
          onSignIn={async () => {
            try {
              const p = await signInWithGoogle();
              setProfile(p);
              flashToast(`Signed in as ${p.displayName}`);
            } catch (e) {
              flashToast(e instanceof Error ? e.message : "Google sign-in failed");
              throw e;
            }
          }}
          onSignOut={() => {
            void signOutUser(profile?.uid).then(() => {
              setProfile(null);
              setMainView("board");
            });
          }}
          onPlayHub={() => {
            setMainView("board");
            setRightMode("hub");
            setActiveTab("moves");
            if (isOnlineMode && !isOnlineActive) {
              setOnlineGameId(null);
              setOnlineGame(null);
            }
          }}
          onOnline={() => {
            setMainView("board");
            setOnlineLobbyTab("quick");
            setShowOnlineLobby(true);
          }}
          onBots={() => {
            setMainView("board");
            setModalBot(bot);
            setModalColor(playerColor);
            setModalTc(tc);
            setModalAdaptive(adaptive.enabled);
            setRightMode("bots");
            setActiveTab("moves");
          }}
          onCoach={() => {
            setMainView("board");
            setRightMode("coach");
            setActiveTab("moves");
          }}
          onHistory={() => void handleOpenSaved()}
          onProfile={() => void handleOpenProfile()}
          onViewProfile={(uid) => void handleOpenProfile(uid)}
          onCustomize={() => setShowCustomize(true)}
          onToggleZen={() => setZenMode((z) => !z)}
          onToggleDark={() => updatePrefs({ dark: !prefs.dark })}
          onShowShortcuts={() => setShowShortcuts(true)}
          onChallengeFriend={(uid) => void handleChallengeFriend(uid)}
          onMessageFriend={handleMessageFriend}
          onAcceptChallenge={(code, cid, nid) => void handleAcceptChallenge(code, cid, nid)}
          onDeclineChallenge={(ch) => void handleDeclineChallenge(ch)}
        />

        {/* Right Workspace Column */}
        <div className="flex min-w-0 flex-1 flex-col pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-4">
          {/* Seamless macOS Overlay Titlebar Drag Strip (matches active theme) */}
          {macDesktop && (
            <div
              data-tauri-drag-region
              aria-hidden="true"
              className="sticky top-0 z-30 hidden h-7 w-full shrink-0 select-none bg-[var(--surface-canvas)]/92 backdrop-blur-md transition-colors duration-200 lg:block"
            />
          )}
          {/* Mobile / Tablet Slim Header */}
          <header
            data-tauri-drag-region={macDesktop ? "" : undefined}
            className={`sticky top-0 z-40 select-none border-b border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden ${
              macDesktop ? "pl-[72px]" : ""
            }`}
          >
            <div className="mx-auto flex h-14 items-center justify-between gap-2 px-3">
              <button
                type="button"
                onClick={() => {
                  setMainView("board");
                  setRightMode("hub");
                  setActiveTab("moves");
                }}
                className="flex shrink-0 items-center gap-1.5 text-left"
              >
                <span
                  className="font-mark text-[24px] leading-none text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                >
                  व्यूह
                </span>
                <span className="text-[15px] font-bold tracking-[-0.025em]">Vyuha</span>
              </button>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  data-popover-trigger="true"
                  onClick={() => setRailPopover(railPopover === "friends" ? null : "friends")}
                  aria-label="Friends"
                  className="btn-tactile relative flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 sm:h-9 sm:w-9 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <Users className="h-4 w-4" />
                  {friendRequests.length > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500" />
                  )}
                </button>
                <button
                  type="button"
                  data-popover-trigger="true"
                  onClick={() => setRailPopover(railPopover === "messages" ? null : "messages")}
                  aria-label="Messages"
                  className="btn-tactile relative flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 sm:h-9 sm:w-9 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <MessageSquare className="h-4 w-4" />
                  {inbox.some((i) => (i.unread || 0) > 0) && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500" />
                  )}
                </button>
                <button
                  type="button"
                  data-popover-trigger="true"
                  onClick={() => setRailPopover(railPopover === "notifications" ? null : "notifications")}
                  aria-label="Notifications"
                  className="btn-tactile relative flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 sm:h-9 sm:w-9 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <Bell className="h-4 w-4" />
                  {notifications.some((n) => !n.read) || challenges.length > 0 ? (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500" />
                  ) : null}
                </button>
                <button
                  type="button"
                  aria-label="Saved games"
                  onClick={() => void handleOpenSaved()}
                  className="btn-tactile flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 sm:h-9 sm:w-9 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <History className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Customize board and pieces"
                  onClick={() => setShowCustomize(true)}
                  className="btn-tactile flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 sm:h-9 sm:w-9 dark:text-slate-300 dark:hover:bg-white/10"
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
                  aria-label="New game"
                  className="instrument-cta ml-1 flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New
                </button>
              </div>
            </div>
          </header>

          {/* Main Workspace */}
          {mainView === "profile" ? (
            <ProfileView
              myProfile={profile}
              viewedProfile={viewedProfile}
              isOwnProfile={!viewedProfile || viewedProfile.uid === profile?.uid}
              localGames={localProfileGames}
              friends={friends}
              friendRequests={friendRequests}
              sentRequests={sentRequests}
              presenceMap={presenceMap}
              prefs={prefs}
              localBotProgress={localBotProgress}
              onBack={() => setMainView("board")}
              onSignIn={async () => {
                try {
                  const p = await signInWithGoogle();
                  setProfile(p);
                  flashToast(`Signed in as ${p.displayName}`);
                } catch (e) {
                  flashToast(e instanceof Error ? e.message : "Google sign-in failed");
                  throw e;
                }
              }}
              onProfileUpdated={(next) => setProfile(next)}
              onOpenCustomize={() => setShowCustomize(true)}
              onReviewGame={(g, ownerUid) => void handleReviewFromProfile(g, ownerUid)}
              onOpenFriendProfile={(uid) => void handleOpenProfile(uid)}
              onAddFriend={(uid) => void handleAddFriendByUid(uid)}
              onAcceptFriendRequest={(req) => {
                if (!profileRef.current) return;
                void acceptFriendRequest(profileRef.current, req)
                  .then(() => flashToast(`Added ${req.fromName}!`))
                  .catch((e) => flashToast(e instanceof Error ? e.message : "Failed to accept"));
              }}
              onCancelFriendRequest={(toUid) => {
                if (!profileRef.current) return;
                void cancelFriendRequest(profileRef.current.uid, toUid)
                  .then(() => flashToast("Friend request canceled"))
                  .catch((e) => flashToast(e instanceof Error ? e.message : "Failed to cancel"));
              }}
              onChallengeFriend={(uid) => void handleChallengeFriend(uid)}
              onMessageFriend={handleMessageFriend}
              onPlayBot={(botId) => {
                const chosen =
                  botId === CUSTOM_VYUHA_BOT_ID
                    ? createCustomVyuhaBot(customVyuhaElo)
                    : LADDER_BOTS.find((b) => b.id === botId);
                if (chosen) {
                  setModalBot(chosen);
                  startNewGame(playerColor, chosen, tc, false);
                }
              }}
            />
          ) : (
          <main
            className={`mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-start gap-4 px-3 py-3 sm:px-5 lg:items-stretch lg:justify-center lg:gap-6 ${
              macDesktop ? "lg:py-2.5" : "lg:py-4"
            } ${
              zenMode
                ? "lg:grid-cols-[minmax(0,min(720px,calc(100dvh-208px)))]"
                : "lg:grid-cols-[minmax(0,min(636px,calc(100dvh-216px)))_380px]"
            }`}
          >
          {/* Hero Board Stage */}
          <section className="flex min-w-0 flex-col gap-2.5">
            {renderStrip(topColor, topIsBot)}

            <div className="relative z-20 flex gap-1.5 sm:gap-2">
              <EvalBar
                whiteCp={isOnlineFairPlayLock ? 0 : evalBarData.whiteCp}
                mateWhite={isOnlineFairPlayLock ? null : evalBarData.mateWhite}
                orientation={orientation}
                terminalLabel={isOnlineFairPlayLock ? "Live" : evalBarData.terminalLabel}
                neutral={!isOnlineFairPlayLock && !evalBarData.hasEval}
              />
              <div
                className={`relative flex-1 rounded-2xl p-1.5 transition-colors ${
                  prefs.boardFinish === "wood"
                    ? "bg-[#6b442a] shadow-[0_24px_54px_-20px_rgba(32,16,6,0.68)] ring-1 ring-amber-200/25"
                    : prefs.boardFinish === "marble" || prefs.boardFinish === "stone" || prefs.boardFinish === "ceramic"
                    ? "bg-[#cbd5e1] shadow-[0_24px_54px_-20px_rgba(15,23,42,0.52)] ring-1 ring-white/40 dark:bg-[#1f2937] dark:ring-white/15"
                    : prefs.boardFinish === "glass"
                    ? "bg-white/25 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.42)] ring-1 ring-white/40 backdrop-blur-md dark:bg-white/[0.07] dark:ring-white/25"
                    : prefs.boardFinish === "carbon" || prefs.boardFinish === "blueprint"
                    ? "bg-[#1a1f28] shadow-[0_24px_56px_-18px_rgba(0,0,0,0.75)] ring-1 ring-white/15"
                    : prefs.boardFinish === "brass"
                    ? "bg-[#7a6134] shadow-[0_24px_54px_-20px_rgba(52,38,14,0.62)] ring-1 ring-amber-200/35"
                    : prefs.boardFinish === "leather"
                    ? "bg-[#4d3528] shadow-[0_24px_54px_-20px_rgba(24,14,8,0.68)] ring-1 ring-amber-100/20"
                    : prefs.boardFinish === "bamboo"
                    ? "bg-[#9e8456] shadow-[0_22px_50px_-22px_rgba(52,38,14,0.52)] ring-1 ring-amber-100/25"
                    : prefs.boardFinish === "parchment" || prefs.boardFinish === "engraving"
                    ? "bg-[#8a5d3b] shadow-[0_24px_54px_-20px_rgba(68,38,14,0.55)] ring-1 ring-amber-100/25"
                    : prefs.boardFinish === "linen"
                    ? "bg-[#d4cbb8] shadow-[0_22px_50px_-22px_rgba(0,0,0,0.4)] ring-1 ring-black/15 dark:bg-[#1b2230] dark:ring-white/10"
                    : "bg-[#e3dfd4] shadow-[0_22px_50px_-22px_rgba(0,0,0,0.42)] ring-1 ring-black/10 dark:bg-[#0e1522] dark:shadow-[0_26px_60px_-22px_rgba(0,0,0,0.78)] dark:ring-white/10"
                }`}
              >
                <ChessBoard
                  fen={viewedFen}
                  orientation={orientation}
                  interactive={isAtLatest && isGameActive && chessNow.turn() === effectiveMyColor}
                  playerColor={effectiveMyColor}
                  canPremove={prefs.premoves && isAtLatest && isGameActive && chessNow.turn() !== effectiveMyColor}
                  premove={premove}
                  onPremove={(pm) => {
                    setPremove(pm);
                    if (pm) playSound("premove", soundRef.current);
                  }}
                  lastMove={lastMove}
                  checkSquare={checkSquare}
                  hintArrow={isOnlineFairPlayLock ? null : effectiveHintArrow}
                  reviewBadge={isOnlineFairPlayLock ? null : currentPlyReview?.classification ?? null}
                  themeId={prefs.boardTheme}
                  boardFinish={prefs.boardFinish}
                  pieceSet={prefs.pieceSet}
                  animMode={prefs.animMode}
                  blindfoldMode={prefs.blindfoldMode}
                  showHeatmap={!isOnlineFairPlayLock && prefs.showHeatmap}
                  showHoverThreats={!isOnlineFairPlayLock && prefs.showHoverThreats}
                  allowShiftThreats={!isOnlineFairPlayLock}
                  coordMode={prefs.coordMode}
                  highlightLastMove={prefs.highlightLastMove}
                  onMove={handlePlayerMove}
                />

                {/* Waiting for Friend Invite Banner */}
                {isOnlineWaiting && onlineGame?.inviteCode && (
                  <div className="anim-modal-in absolute inset-x-4 top-1/2 z-40 -translate-y-1/2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 p-5 text-center shadow-[0_28px_70px_-20px_rgba(0,0,0,0.68)] backdrop-blur-md">
                    <p className="text-sm font-bold">Waiting for your opponent…</p>
                    <p className="mt-1 font-mono text-2xl font-extrabold tracking-widest text-emerald-700 dark:text-emerald-400">
                      {onlineGame.inviteCode}
                    </p>
                    <div className="mt-3 flex justify-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(`${window.location.origin}/?game=${onlineGame.inviteCode}`);
                          flashToast("Invite link copied!");
                        }}
                        className="instrument-cta rounded-xl px-4 py-2 text-xs font-bold"
                      >
                        Copy Invite Link
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (onlineGame && profile) void resignOnlineGame(onlineGame, profile.uid);
                          setOnlineGameId(null);
                          setOnlineGame(null);
                        }}
                        className="instrument-ghost rounded-xl px-3 py-2 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Result Banner */}
                {gameResult && showResultBanner && (
                  <div className="anim-modal-in absolute inset-x-4 top-1/2 z-40 -translate-y-1/2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 p-5 text-center shadow-[0_28px_70px_-20px_rgba(0,0,0,0.68)] backdrop-blur-md">
                    <p className="text-lg font-bold tracking-[-0.02em]">{gameResult}</p>
                    {isOnlineMode && onlineRatingDelta !== null && (
                      <p
                        className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                          onlineRatingDelta >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        Rating {onlineRatingDelta >= 0 ? `+${onlineRatingDelta}` : onlineRatingDelta}
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (isOnlineMode && onlineGame && profile) {
                            void requestOrAcceptRematch(onlineGame, profile).then((newId) => {
                              if (newId) enterOnlineGame(newId);
                              else flashToast("Rematch offer sent");
                            });
                          } else {
                            startNewGame(playerColor === "w" ? "b" : "w", bot, tc, adaptive.enabled);
                          }
                        }}
                        className="instrument-cta rounded-xl px-4 py-2 text-sm font-semibold"
                      >
                        {isOnlineMode && onlineGame?.rematchBy && onlineGame.rematchBy !== profile?.uid
                          ? "Accept Rematch"
                          : "Rematch"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowResultBanner(false);
                          handleStartReview();
                        }}
                        className="instrument-ghost rounded-xl px-4 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100"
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
                      <button
                        type="button"
                        onClick={handleBackToHub}
                        className="btn-tactile rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-sm font-semibold text-slate-700 ring-1 ring-inset ring-[var(--border-hairline)] hover:bg-slate-200 dark:text-slate-200 dark:hover:bg-white/10"
                      >
                        Home
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {renderStrip(bottomColor, bottomIsBot)}

            {/* Compact Tactical Overlay Strip (hidden in live online games for fair play) */}
            {!isOnlineFairPlayLock && !zenMode && (
              <div className="flex flex-wrap items-center justify-end gap-1.5 px-0.5 text-[10.5px] font-semibold">
                <button
                  type="button"
                  title="Toggle Square Control Heatmap (M)"
                  aria-pressed={prefs.showHeatmap}
                  onClick={() => updatePrefs({ showHeatmap: !prefs.showHeatmap })}
                  className={`btn-tactile flex items-center gap-1 rounded-lg px-2 py-1 ring-1 transition-colors ${
                    prefs.showHeatmap
                      ? "bg-sky-500/18 text-sky-700 ring-sky-500/45 dark:text-sky-300"
                      : "bg-[var(--surface-panel)]/70 text-slate-500 ring-[var(--border-hairline)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <Grid3x3 className="h-3 w-3" />
                  Heatmap
                </button>
                <button
                  type="button"
                  title="Toggle Hover Threat & Defense Arrows (or hold Shift)"
                  aria-pressed={prefs.showHoverThreats}
                  onClick={() => updatePrefs({ showHoverThreats: !prefs.showHoverThreats })}
                  className={`btn-tactile flex items-center gap-1 rounded-lg px-2 py-1 ring-1 transition-colors ${
                    prefs.showHoverThreats
                      ? "bg-amber-500/18 text-amber-700 ring-amber-500/45 dark:text-amber-300"
                      : "bg-[var(--surface-panel)]/70 text-slate-500 ring-[var(--border-hairline)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  <Crosshair className="h-3 w-3" />
                  Threats
                </button>
                <button
                  type="button"
                  title="Cycle Blindfold Mode (Off → Discs → Full)"
                  onClick={() =>
                    updatePrefs({
                      blindfoldMode:
                        prefs.blindfoldMode === "off"
                          ? "discs"
                          : prefs.blindfoldMode === "discs"
                          ? "full"
                          : "off",
                    })
                  }
                  className={`btn-tactile flex items-center gap-1 rounded-lg px-2 py-1 ring-1 transition-colors ${
                    prefs.blindfoldMode !== "off"
                      ? "bg-emerald-500/18 text-emerald-700 ring-emerald-500/45 dark:text-emerald-300"
                      : "bg-[var(--surface-panel)]/70 text-slate-500 ring-[var(--border-hairline)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  {prefs.blindfoldMode === "full" ? (
                    <EyeOff className="h-3 w-3" />
                  ) : (
                    <Eye className="h-3 w-3" />
                  )}
                  {prefs.blindfoldMode === "off"
                    ? "Blindfold"
                    : prefs.blindfoldMode === "discs"
                    ? "Discs"
                    : "Full Blind"}
                </button>
              </div>
            )}
          </section>

          {/* Streamlined Right Panel (Full Bots/Coach Picker OR 3-Tab Analysis) */}
          <aside
            id="vyuha-side-panel"
            className={`${zenMode ? "lg:hidden" : "flex"} min-w-0 flex-col gap-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3.5 shadow-[0_10px_32px_-18px_rgba(15,23,42,0.28)] sm:p-4 dark:shadow-[0_14px_40px_-18px_rgba(0,0,0,0.65)] lg:h-0 lg:min-h-full lg:overflow-hidden`}
          >
            {!isOnlineMode && rightMode === "bots" ? (
              <PlayBotsPanel
                selectedBot={modalBot}
                customVyuhaElo={customVyuhaElo}
                color={modalColor}
                tc={modalTc}
                adaptive={modalAdaptive}
                pieceSet={prefs.pieceSet}
                botProgress={profile?.botProgress ?? localBotProgress}
                onBack={() => setRightMode(moveRows.length > 0 ? "game" : "hub")}
                onSelectBot={setModalBot}
                onCustomVyuhaElo={handleCustomVyuhaElo}
                onColor={setModalColor}
                onTc={setModalTc}
                onAdaptive={setModalAdaptive}
                onStart={() => startNewGame(modalColor, modalBot, modalTc, modalAdaptive)}
              />
            ) : !isOnlineMode && rightMode === "coach" ? (
              <PlayCoachPanel
                coach={selectedCoach}
                level={coachLevel}
                color={coachColor}
                voiceEnabled={coachVoiceEnabled}
                voiceEngine={coachVoiceEngineMode}
                verbosity={coachVerbosity}
                pauseOnBlunder={coachPauseOnBlunder}
                speaking={coachSpeaking}
                active={coachModeActive}
                message={coachMessage}
                pieceSet={prefs.pieceSet}
                canRetry={uciMoves.length > 0 && !isOnlineFairPlayLock}
                onBack={() => {
                  coachVoiceEngine.stop();
                  setRightMode(moveRows.length > 0 ? "game" : "hub");
                }}
                onOpenPicker={() => setShowChooseCoach(true)}
                onLevel={(lvl) => {
                  setCoachLevel(lvl);
                  persistCoachPrefs(selectedCoach, lvl, coachVoiceEnabled);
                }}
                onColor={setCoachColor}
                onToggleVoice={() => {
                  const next = !coachVoiceEnabled;
                  setCoachVoiceEnabled(next);
                  if (!next) coachVoiceEngine.stop();
                  persistCoachPrefs(selectedCoach, coachLevel, next);
                }}
                onVoiceEngine={(mode) => {
                  setCoachVoiceEngineMode(mode);
                  if (mode === "neural") coachVoiceEngine.warmupNeural();
                  persistCoachPrefs(selectedCoach, coachLevel, coachVoiceEnabled, {
                    voiceEngine: mode,
                  });
                }}
                onVerbosity={(v) => {
                  setCoachVerbosity(v);
                  persistCoachPrefs(selectedCoach, coachLevel, coachVoiceEnabled, {
                    verbosity: v,
                  });
                }}
                onPauseOnBlunder={(v) => {
                  setCoachPauseOnBlunder(v);
                  persistCoachPrefs(selectedCoach, coachLevel, coachVoiceEnabled, {
                    pauseOnBlunder: v,
                  });
                }}
                onReplayVoice={() => speakCoach(coachMessage, selectedCoach, true)}
                onStart={() =>
                  startNewGame(
                    coachColor,
                    coachToStrength(selectedCoach, coachLevel),
                    TIME_CONTROLS[0],
                    false,
                    selectedCoach
                  )
                }
                onHint={handleHint}
                onRetry={handleTakeback}
                onExplain={() => {
                  if (!workerRef.current || uciMoves.length === 0) return;
                  traceReqIdRef.current += 1;
                  tracePurposeRef.current = "coach";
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
            ) : (
            <>
            {/* Compact Engine / Result Status Row */}
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-xs">
              {isOnlineActive && onlineGame?.drawOfferBy && onlineGame.drawOfferBy !== profile?.uid ? (
                <>
                  <span className="truncate font-semibold text-amber-600 dark:text-amber-300">
                    Draw offered
                  </span>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => void acceptOnlineDraw(onlineGame.id, profile?.uid)}
                      className="instrument-cta rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void declineOnlineDraw(onlineGame.id)}
                      className="btn-tactile rounded-md bg-black/10 px-2 py-0.5 text-[11px] font-semibold dark:bg-white/10"
                    >
                      Decline
                    </button>
                  </div>
                </>
              ) : gameResult ? (
                <>
                  <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                    {gameResult}
                    {isOnlineMode && onlineRatingDelta !== null && (
                      <span
                        className={`ml-1.5 font-mono text-[11px] font-bold tabular-nums ${
                          onlineRatingDelta >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"
                        }`}
                      >
                        {onlineRatingDelta >= 0 ? `+${onlineRatingDelta}` : onlineRatingDelta}
                      </span>
                    )}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (isOnlineMode && onlineGame && profile) {
                          void requestOrAcceptRematch(onlineGame, profile).then((newId) => {
                            if (newId) enterOnlineGame(newId);
                            else flashToast("Rematch offer sent");
                          });
                        } else {
                          startNewGame(playerColor === "w" ? "b" : "w", bot, tc, adaptive.enabled);
                        }
                      }}
                      className="btn-tactile shrink-0 rounded-md bg-emerald-600/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-600/25 dark:text-emerald-300"
                    >
                      Rematch
                    </button>
                    <button
                      type="button"
                      onClick={handleBackToHub}
                      className="btn-tactile shrink-0 rounded-md bg-black/5 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-black/10 dark:bg-white/10 dark:text-slate-200"
                    >
                      Back
                    </button>
                  </div>
                </>
              ) : isOnlineFairPlayLock ? (
                <>
                  <span className="flex items-center gap-1.5 font-semibold text-sky-600 dark:text-sky-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                    Live Match · {onlineGame?.tcKey}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    Fair play ON
                  </span>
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
                    <span
                      className={`font-bold ${
                        evalBarData.terminalLabel
                          ? "text-slate-700 dark:text-slate-200"
                          : !evalBarData.hasEval
                          ? "text-slate-500 dark:text-slate-400"
                          : evalBarData.mateWhite !== null
                          ? evalBarData.mateWhite > 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                          : evalBarData.whiteCp >= 20
                          ? "text-emerald-700 dark:text-emerald-400"
                          : evalBarData.whiteCp <= -20
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {evalBarData.terminalLabel
                        ? evalBarData.terminalLabel
                        : evalBarData.hasEval
                        ? formatScore(evalBarData.whiteCp, evalBarData.mateWhite, "w")
                        : "0.00"}
                    </span>
                    <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {evalBarData.pvSan.length > 0
                        ? evalBarData.pvSan.slice(0, 4).join(" ")
                        : evalBarData.terminalLabel
                        ? "Game over"
                        : "Ready to play"}
                    </span>
                  </div>
                  {evalBarData.hasEval && !evalBarData.terminalLabel && (
                    <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                      {evalBarData.depth
                        ? evalBarData.nps >= 1000
                          ? `d${evalBarData.depth} · ${(evalBarData.nps / 1000).toFixed(0)}k`
                          : `d${evalBarData.depth}`
                        : `${Math.round(cpToWinPct(evalBarData.whiteCp, evalBarData.mateWhite))}% W`}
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

            {/* Interactive Live Coach Voice Banner (move verdict + Take Back / Show Better / Threat) */}
            {!isOnlineMode && coachModeActive && (
              <div className="anim-panel-reveal space-y-2 rounded-xl bg-[var(--surface-subtle)]/90 p-2.5 ring-1 ring-inset ring-[var(--border-hairline)]">
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowChooseCoach(true)}
                    title="Switch coach"
                    className="shrink-0 transition-transform hover:scale-105"
                  >
                    <CharacterAvatar
                      seed={selectedCoach.id}
                      accent={selectedCoach.accent}
                      skin={selectedCoach.skin}
                      hair={selectedCoach.hair}
                      outfit={selectedCoach.outfit}
                      glasses={selectedCoach.glasses}
                      beard={selectedCoach.beard}
                      size="sm"
                      className={coachSpeaking ? "ring-2 ring-emerald-400" : ""}
                    />
                  </button>
                  <div className="min-w-0 flex-1 text-[11px] leading-snug">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="font-bold">{selectedCoach.name}</span>
                        {coachFeedback && !coachFeedback.isReply && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                              coachFeedback.verdict === "blunder"
                                ? "bg-rose-600 text-white"
                                : coachFeedback.verdict === "mistake"
                                ? "bg-orange-500 text-white"
                                : coachFeedback.verdict === "inaccuracy"
                                ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                                : coachFeedback.verdict === "great"
                                ? "bg-sky-600 text-white"
                                : coachFeedback.verdict === "book"
                                ? "bg-amber-700/20 text-amber-900 dark:text-amber-200"
                                : "bg-[var(--accent-jade-solid)] text-white"
                            }`}
                          >
                            {coachFeedback.verdict}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => speakCoach(coachMessage, selectedCoach, true)}
                          className="font-mono text-[10px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          Replay
                        </button>
                        <button
                          type="button"
                          aria-label={coachVoiceEnabled ? "Mute coach" : "Unmute coach"}
                          onClick={() => {
                            const next = !coachVoiceEnabled;
                            setCoachVoiceEnabled(next);
                            if (!next) coachVoiceEngine.stop();
                            persistCoachPrefs(selectedCoach, coachLevel, next);
                          }}
                          className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                          {coachVoiceEnabled ? (
                            <Volume2
                              className={`h-3.5 w-3.5 ${
                                coachSpeaking ? "animate-pulse text-emerald-500" : ""
                              }`}
                            />
                          ) : (
                            <VolumeX className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <p className="mt-0.5 line-clamp-3 text-slate-700 dark:text-slate-200">
                      {coachEvalPending ? "Checking your move…" : coachMessage}
                    </p>
                  </div>
                </div>

                {!coachEvalPending && coachFeedback && !coachFeedback.isReply && (coachPendingTakeback || coachFeedback.betterMoveUci || coachFeedback.threatReplyUci) && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {coachPendingTakeback && (
                      <button
                        type="button"
                        onClick={handleTakeback}
                        className="instrument-cta rounded-md px-2 py-1 text-[10.5px] font-bold"
                      >
                        Take Back
                      </button>
                    )}
                    {coachFeedback.betterMoveUci && coachFeedback.betterMoveSan && (
                      <button
                        type="button"
                        onClick={() => {
                          const u = coachFeedback.betterMoveUci!;
                          setHintArrow({ from: u.slice(0, 2), to: u.slice(2, 4), color: "#10b981" });
                          flashToast(
                            coachPendingTakeback
                              ? `Take back first to play ${coachFeedback.betterMoveSan}`
                              : `Better idea: ${coachFeedback.betterMoveSan}`
                          );
                        }}
                        className="btn-tactile rounded-md bg-emerald-500/12 px-2 py-1 text-[10.5px] font-semibold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
                      >
                        Show {coachFeedback.betterMoveSan}
                      </button>
                    )}
                    {coachPendingTakeback && coachFeedback.threatReplyUci && coachFeedback.threatReplySan && (
                      <button
                        type="button"
                        onClick={() => {
                          const u = coachFeedback.threatReplyUci!;
                          setHintArrow({ from: u.slice(0, 2), to: u.slice(2, 4), color: "#f43f5e" });
                          flashToast(`Watch threat: ${coachFeedback.threatReplySan}`);
                        }}
                        className="btn-tactile rounded-md bg-rose-500/12 px-2 py-1 text-[10.5px] font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                      >
                        Threat: {coachFeedback.threatReplySan}
                      </button>
                    )}
                    {coachPendingTakeback && (
                      <button
                        type="button"
                        onClick={() => {
                          setHintArrow(null);
                          setCoachPendingTakeback(false);
                        }}
                        className="btn-tactile ml-auto rounded-md bg-black/5 px-2 py-1 text-[10.5px] font-semibold text-slate-600 hover:bg-black/10 dark:bg-white/10 dark:text-slate-300"
                      >
                        Keep Playing
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Hairline Tab Switcher — sharp 2px jade underline (scorebook ledger) */}
            <div
              role="tablist"
              aria-label="Analysis panel"
              className="relative grid grid-cols-3 border-b border-[var(--border-hairline)] text-xs font-semibold"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-px left-0 h-[2px] w-1/3 bg-emerald-600 dark:bg-emerald-500"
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
                  className={`relative z-10 flex items-center justify-center gap-1.5 py-2 transition-colors ${
                    activeTab === t.id
                      ? "text-slate-900 dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {t.id === "why" && isOnlineMode ? "Chat" : t.label}
                  {t.id === "why" && !isOnlineMode && hasUnreadTrace && activeTab !== "why" && (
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
                    <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-1 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <span className="truncate">{opening.name}</span>
                      <span className="ml-2 shrink-0 font-mono text-[10px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                        {opening.eco}
                      </span>
                    </div>
                  )}

                  <div
                    ref={moveListScrollRef}
                    className="flex-1 overflow-y-auto py-1"
                  >
                    {moveRows.length === 0 ? (
                      !isOnlineMode && !gameResult ? (
                        <div className="flex h-full flex-col pt-1.5">
                          <PlayHubCard
                            activeBotName={bot.name}
                            activeBotElo={bot.elo}
                            onlineCount={onlineCount}
                            coachName={selectedCoach.name}
                            onPlayOnline={() => {
                              setOnlineLobbyTab("quick");
                              setShowOnlineLobby(true);
                            }}
                            onPlayBots={() => {
                              setModalColor(playerColor);
                              setModalBot(bot);
                              setModalTc(tc);
                              setModalAdaptive(adaptive.enabled);
                              setRightMode("bots");
                            }}
                            onPlayCoach={() => setRightMode("coach")}
                            onPlayAdaptive={() => {
                              startNewGame(playerColor, bot, tc, true);
                              flashToast(`Adaptive Match started (${bot.elo} ±300)`);
                            }}
                            onPlayFriend={() => {
                              setOnlineLobbyTab("friend");
                              setShowOnlineLobby(true);
                            }}
                            onOpenHistory={() => void handleOpenSaved()}
                            onOpenLeaderboard={() => {
                              setOnlineLobbyTab("leaders");
                              setShowOnlineLobby(true);
                            }}
                          />
                        </div>
                      ) : (
                        <div className="flex h-full min-h-[150px] flex-col items-center justify-center px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          <p className="text-sm font-bold tracking-[-0.01em] text-slate-800 dark:text-slate-100">
                            Your move
                          </p>
                          <p className="mt-1 max-w-[200px] leading-relaxed">
                            Drag or click any {effectiveMyColor === "w" ? "White" : "Black"} piece to open the game.
                          </p>
                          <div className="mt-4 flex flex-wrap justify-center gap-2 text-[10px]">
                            <span className="flex items-center gap-1"><kbd className="kbd-chip">H</kbd> Hint</span>
                            <span className="flex items-center gap-1"><kbd className="kbd-chip">U</kbd> Undo</span>
                            <span className="flex items-center gap-1"><kbd className="kbd-chip">F</kbd> Flip</span>
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="divide-y divide-[var(--border-hairline)] text-sm">
                        {moveRows.map((row) => {
                          const wRev = review?.plies.find((p) => p.ply === row.wPly);
                          const bRev = row.bPly ? review?.plies.find((p) => p.ply === row.bPly) : undefined;
                          const showBadge = (cls?: MoveClass) =>
                            cls && cls !== "good" && cls !== "excellent";
                          return (
                            <div
                              key={row.num}
                              className="grid grid-cols-[2.35rem_1fr_1fr] items-stretch odd:bg-black/[0.018] dark:odd:bg-white/[0.018]"
                            >
                              <span className="flex items-center justify-end border-r border-[var(--border-hairline)] pr-2 font-mono text-[11px] text-slate-400 tabular-nums">
                                {row.num}
                              </span>
                              <button
                                type="button"
                                onClick={() => setViewPly(row.wPly)}
                                className={`btn-tactile flex items-center justify-between gap-1 px-2.5 py-1.5 text-left font-mono text-[12.5px] font-medium transition-colors ${
                                  viewPly === row.wPly
                                    ? "bg-[var(--accent-jade-solid)] text-white"
                                    : wRev
                                    ? `${CLASS_STYLE[wRev.classification]} hover:bg-black/[0.04] dark:hover:bg-white/[0.05]`
                                    : "hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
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
                                  className={`btn-tactile flex items-center justify-between gap-1 border-l border-[var(--border-hairline)] px-2.5 py-1.5 text-left font-mono text-[12.5px] font-medium transition-colors ${
                                    viewPly === row.bPly
                                      ? "bg-[var(--accent-jade-solid)] text-white"
                                      : bRev
                                      ? `${CLASS_STYLE[bRev.classification]} hover:bg-black/[0.04] dark:hover:bg-white/[0.05]`
                                      : "hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                                  }`}
                                >
                                  <span>{row.b}</span>
                                  {bRev && showBadge(bRev.classification) && viewPly !== row.bPly && (
                                    <MoveBadge classification={bRev.classification} size="sm" />
                                  )}
                                </button>
                              ) : (
                                <span className="border-l border-[var(--border-hairline)]" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "why" && (
                isOnlineMode && onlineGame && profile ? (
                  <OnlineChatTab
                    messages={onlineChat}
                    myUid={profile.uid}
                    onSend={(text) => sendChatMessage(onlineGame.id, profile, text)}
                  />
                ) : (
                  <div className="flex-1 overflow-y-auto p-0.5">
                    <TracePanel
                      trace={trace}
                      loading={traceLoading}
                      canExplain={engineReady && uciMoves.length > 0 && !isOnlineFairPlayLock}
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
                )
              )}

              {activeTab === "review" && (
                <div className="anim-panel-reveal flex flex-1 flex-col gap-3 overflow-y-auto p-0.5 text-xs">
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
                      {/* Coach Verdict Line (ruled ledger editorial note) */}
                      {currentPlyReview && (
                        <div className="anim-panel-reveal border-l border-[var(--accent-jade)] pl-3">
                          <div className="flex items-start gap-2">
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
                              <div className="mt-1.5 flex flex-wrap gap-3 text-[10.5px] font-semibold">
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
                                  className="text-emerald-700 hover:underline dark:text-emerald-400"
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
                                      className="text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-white"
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

                      {/* Flat Split Accuracy Ledger */}
                      <div className="grid grid-cols-2 divide-x divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] py-2.5">
                        <div className="pr-3">
                          <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                            White accuracy
                          </div>
                          <div className="mt-0.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                            {review.whiteAccuracy}%
                          </div>
                        </div>
                        <div className="pl-3">
                          <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                            Black accuracy
                          </div>
                          <div className="mt-0.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                            {review.blackAccuracy}%
                          </div>
                        </div>
                      </div>

                      <EvalChart
                        plies={review.plies}
                        viewPly={viewPly}
                        onSelectPly={(ply) => setViewPly(ply)}
                      />

                      {/* Ruled White vs Black Classification Breakdown */}
                      <div>
                        <div className="grid grid-cols-[1fr_2.5rem_2.5rem] border-b border-[var(--border-hairline)] pb-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          <span>Move quality</span>
                          <span className="text-center">W</span>
                          <span className="text-center">B</span>
                        </div>
                        <div className="divide-y divide-[var(--border-hairline)]">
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
                              className="grid grid-cols-[1fr_2.5rem_2.5rem] items-center py-1.5 text-[11px]"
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

                      <div>
                        <p className="border-b border-[var(--border-hairline)] pb-1 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                          Key moments
                        </p>
                        {review.plies.filter((p) => p.classification === "blunder" || p.classification === "mistake" || p.classification === "inaccuracy").length === 0 ? (
                          <p className="py-2.5 text-emerald-700 dark:text-emerald-400">
                            Clean game — no inaccuracies, mistakes, or blunders detected.
                          </p>
                        ) : (
                          <div className="divide-y divide-[var(--border-hairline)]">
                            {review.plies
                              .filter((p) => p.classification === "blunder" || p.classification === "mistake" || p.classification === "inaccuracy")
                              .map((p) => (
                                <button
                                  key={p.ply}
                                  type="button"
                                  onClick={() => setViewPly(p.ply)}
                                  className={`flex w-full items-center justify-between py-2 pl-2 pr-1 text-left transition-colors ${
                                    viewPly === p.ply
                                      ? "border-l border-[var(--accent-jade)] bg-emerald-500/8"
                                      : "border-l border-transparent hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                                  }`}
                                >
                                  <span className="font-mono font-semibold tabular-nums">
                                    {Math.ceil(p.ply / 2)}.{p.color === "b" ? ".." : ""} {p.san}
                                  </span>
                                  <span className={`font-medium capitalize ${CLASS_STYLE[p.classification]}`}>
                                    {p.classification} (−{p.winPctLoss}%)
                                  </span>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--border-hairline)] p-4 text-center">
                      <Sparkles className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                      <p className="leading-relaxed text-slate-600 dark:text-slate-400">
                        Compute win-probability accuracy and spot every inaccuracy, mistake, and blunder.
                      </p>
                      <button
                        type="button"
                        onClick={handleStartReview}
                        disabled={!engineReady || uciMoves.length === 0}
                        className="instrument-cta rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-40"
                      >
                        Run game review
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Hairline Playback Scrubber across Moves / Why? / Review */}
            <div className="flex items-center justify-around border-t border-[var(--border-hairline)] py-1.5">
              <button
                type="button"
                aria-label="First move"
                disabled={viewPly === 0}
                onClick={() => setViewPly(0)}
                className="btn-tactile rounded-md p-1.5 text-slate-700 hover:bg-black/[0.05] disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Previous move"
                disabled={viewPly === 0}
                onClick={() => setViewPly((p) => Math.max(0, p - 1))}
                className="btn-tactile rounded-md p-1.5 text-slate-700 hover:bg-black/[0.05] disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[3.5rem] text-center font-mono text-[10.5px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {viewPly}/{fens.length - 1}
              </span>
              <button
                type="button"
                aria-label="Next move"
                disabled={viewPly >= fens.length - 1}
                onClick={() => setViewPly((p) => Math.min(fens.length - 1, p + 1))}
                className="btn-tactile rounded-md p-1.5 text-slate-700 hover:bg-black/[0.05] disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Latest move"
                disabled={viewPly >= fens.length - 1}
                onClick={() => setViewPly(fens.length - 1)}
                className="btn-tactile rounded-md p-1.5 text-slate-700 hover:bg-black/[0.05] disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>

            {/* Utility Action Bar (all viewports) */}
            <div className="grid grid-cols-5 divide-x divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] pt-2">
              <button
                type="button"
                title="Hint (H)"
                onClick={handleHint}
                disabled={isOnlineFairPlayLock || !engineReady || !isGameActive || chessNow.turn() !== effectiveMyColor}
                className="btn-tactile flex flex-col items-center rounded-md py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-black/[0.04] disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/[0.06]"
              >
                <Lightbulb className="mb-0.5 h-3.5 w-3.5" />
                Hint
              </button>
              <button
                type="button"
                title="Takeback (U)"
                onClick={handleTakeback}
                disabled={isOnlineFairPlayLock || uciMoves.length === 0}
                className="btn-tactile flex flex-col items-center rounded-md py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-black/[0.04] disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/[0.06]"
              >
                <Undo2 className="mb-0.5 h-3.5 w-3.5" />
                Undo
              </button>
              <button
                type="button"
                title="Flip board (F)"
                onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
                className="btn-tactile flex flex-col items-center rounded-md py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-black/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.06]"
              >
                <RotateCcw className="mb-0.5 h-3.5 w-3.5" />
                Flip
              </button>
              <button
                type="button"
                title="Offer draw"
                onClick={() => {
                  if (!isGameActive) return;
                  if (isOnlineMode && onlineGame && profile) {
                    void offerOnlineDraw(onlineGame.id, profile.uid);
                    flashToast("Draw offer sent");
                    return;
                  }
                  stopSearch();
                  const msg = "Draw by agreement";
                  setGameResult(msg);
                  setShowResultBanner(true);
                  persistFinishedGame(msg, uciMoves, sanMoves, startFen);
                  playSound("gameover", soundRef.current);
                }}
                disabled={!isGameActive}
                className="btn-tactile flex flex-col items-center rounded-md py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-black/[0.04] disabled:opacity-35 dark:text-slate-200 dark:hover:bg-white/[0.06]"
              >
                <Handshake className="mb-0.5 h-3.5 w-3.5" />
                Draw
              </button>
              <button
                type="button"
                title={isOnlineMode && (onlineGame?.ply ?? 0) < 2 ? "Abort" : "Resign"}
                onClick={() => {
                  if (!isGameActive) return;
                  if (isOnlineMode && onlineGame && profile) {
                    void resignOnlineGame(onlineGame, profile.uid);
                    return;
                  }
                  stopSearch();
                  const msg = playerColor === "w" ? "White resigned — Black wins!" : "Black resigned — White wins!";
                  setGameResult(msg);
                  setShowResultBanner(true);
                  persistFinishedGame(msg, uciMoves, sanMoves, startFen);
                  playSound("gameover", soundRef.current);
                }}
                disabled={!isGameActive}
                className="btn-tactile flex flex-col items-center rounded-md py-1.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-500/10 disabled:opacity-35 dark:text-rose-400"
              >
                <Flag className="mb-0.5 h-3.5 w-3.5" />
                {isOnlineMode && (onlineGame?.ply ?? 0) < 2 ? "Abort" : "Resign"}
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
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-transparent px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleImport}
                      className="instrument-ghost flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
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
            </>
            )}
          </aside>
        </main>
          )}

        {/* Mobile Bottom App Navigation Bar */}
        <nav
          aria-label="Primary mobile navigation"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 gap-1 border-t border-[var(--border-hairline)] bg-[var(--surface-panel)]/95 px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
        >
          <button
            type="button"
            aria-current={mainView === "board" && rightMode === "hub" ? "page" : undefined}
            onClick={() => {
              setMainView("board");
              setRightMode("hub");
              setActiveTab("moves");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`btn-tactile relative flex flex-col items-center rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
              mainView === "board" && rightMode === "hub"
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <Play className="mb-0.5 h-4 w-4" />
            Play
          </button>
          <button
            type="button"
            aria-current={mainView === "board" && rightMode === "bots" ? "page" : undefined}
            onClick={() => {
              setMainView("board");
              setModalBot(bot);
              setModalColor(playerColor);
              setModalTc(tc);
              setModalAdaptive(adaptive.enabled);
              setRightMode("bots");
              setActiveTab("moves");
              requestAnimationFrame(() =>
                document.getElementById("vyuha-side-panel")?.scrollIntoView({ behavior: "smooth", block: "start" })
              );
            }}
            className={`btn-tactile relative flex flex-col items-center rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
              mainView === "board" && rightMode === "bots"
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <Bot className="mb-0.5 h-4 w-4" />
            Bots
          </button>
          <button
            type="button"
            aria-current={mainView === "board" && rightMode === "coach" ? "page" : undefined}
            onClick={() => {
              setMainView("board");
              setRightMode("coach");
              setActiveTab("moves");
              requestAnimationFrame(() =>
                document.getElementById("vyuha-side-panel")?.scrollIntoView({ behavior: "smooth", block: "start" })
              );
            }}
            className={`btn-tactile relative flex flex-col items-center rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
              mainView === "board" && rightMode === "coach"
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <GraduationCap className="mb-0.5 h-4 w-4" />
            Coach
          </button>
          <button
            type="button"
            onClick={() => {
              setMainView("board");
              setOnlineLobbyTab("quick");
              setShowOnlineLobby(true);
            }}
            className="btn-tactile relative flex flex-col items-center rounded-xl py-1.5 text-[10px] font-semibold text-slate-600 transition-colors dark:text-slate-300"
          >
            <Swords className="mb-0.5 h-4 w-4" />
            Online
            {onlineCount > 0 && (
              <span className="absolute right-2.5 top-1 h-1.5 w-1.5 rounded-full bg-emerald-500" />
            )}
          </button>
          <button
            type="button"
            aria-current={mainView === "profile" ? "page" : undefined}
            onClick={() => void handleOpenProfile()}
            className={`btn-tactile relative flex flex-col items-center rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
              mainView === "profile"
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <UserIcon className={`mb-0.5 h-4 w-4 ${authLoading ? "animate-pulse opacity-60" : ""}`} />
            Profile
          </button>
        </nav>

        <CustomizeModal
          open={showCustomize}
          prefs={prefs}
          onChange={updatePrefs}
          onClose={() => setShowCustomize(false)}
        />

        <ChooseCoachModal
          open={showChooseCoach}
          selectedId={selectedCoach.id}
          voiceEnabled={coachVoiceEnabled}
          voiceEngine={coachVoiceEngineMode}
          speechRate={coachSpeechRate}
          systemVoiceName={coachSystemVoice}
          onToggleVoice={() => {
            const next = !coachVoiceEnabled;
            setCoachVoiceEnabled(next);
            if (!next) coachVoiceEngine.stop();
            persistCoachPrefs(selectedCoach, coachLevel, next);
          }}
          onVoiceEngine={(mode) => {
            setCoachVoiceEngineMode(mode);
            persistCoachPrefs(selectedCoach, coachLevel, coachVoiceEnabled, {
              voiceEngine: mode,
            });
          }}
          onSpeechRate={(rate) => {
            setCoachSpeechRate(rate);
            persistCoachPrefs(selectedCoach, coachLevel, coachVoiceEnabled, {
              speechRate: rate,
            });
          }}
          onSystemVoiceName={(name) => {
            setCoachSystemVoice(name);
            persistCoachPrefs(selectedCoach, coachLevel, coachVoiceEnabled, {
              systemVoiceName: name,
            });
          }}
          onSelect={(coach) => {
            setSelectedCoach(coach);
            setCoachMessage(coach.intro);
            setCoachFeedback(null);
            persistCoachPrefs(coach, coachLevel, coachVoiceEnabled);
          }}
          onClose={() => setShowChooseCoach(false)}
        />

        {showShortcuts && (
          <div
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setShowShortcuts(false);
            }}
            className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px]"
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
          >
            <div className="anim-modal-in w-full max-w-xs space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5 text-xs shadow-[0_24px_60px_-20px_rgba(0,0,0,0.62)]">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">Keyboard Shortcuts</h2>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setShowShortcuts(false)}
                  className="btn-tactile rounded-lg p-1 hover:bg-[var(--surface-subtle)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-1.5">
                {[
                  ["← / →", "Step moves"],
                  ["Home / End", "Start / Latest"],
                  ["H", "Hint"],
                  ["M", "Square control heatmap"],
                  ["Shift+Hover", "Threat & defense arrows"],
                  ["U", "Undo / Takeback"],
                  ["F", "Flip board"],
                  ["Z", "Focus mode"],
                  ["Esc", "Cancel premove / close"],
                ].map(([k, desc]) => (
                  <div key={k} className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">{desc}</span>
                    <kbd className="kbd-chip">{k}</kbd>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <NewGameModal
          open={showNewGame}
          color={modalColor}
          bot={modalBot}
          customVyuhaElo={customVyuhaElo}
          tc={modalTc}
          adaptive={modalAdaptive}
          onColor={setModalColor}
          onBot={setModalBot}
          onCustomVyuhaElo={handleCustomVyuhaElo}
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
            if (g.source === "cloud" && g.sanMoves.length === 0 && profileRef.current) {
              const uid = profileRef.current.uid;
              void fetchGameArchive(uid, g.id).then((archive) => {
                if (archive) {
                  loadGameRecord(
                    {
                      ...g,
                      startFen: archive.startFen || "startpos",
                      sanMoves: archive.sanMoves ? archive.sanMoves.split(" ").filter(Boolean) : [],
                      uciMoves: archive.uciMoves ? archive.uciMoves.split(" ").filter(Boolean) : [],
                    },
                    false,
                    archive.review ?? null,
                    uid
                  );
                } else {
                  flashToast("Archive not found for this game");
                }
              });
            } else {
              loadGameRecord(g, false);
            }
          }}
          onDelete={async (id) => {
            const target = savedGames.find((x) => x.id === id);
            if (target?.source === "cloud" && profileRef.current) {
              await deleteDetailedGame(profileRef.current.uid, id);
            } else {
              await deleteGame(id);
            }
            setSavedGames((prev) => prev.filter((x) => x.id !== id));
          }}
        />

        <OnlineLobbyModal
          open={showOnlineLobby}
          initialTab={onlineLobbyTab}
          profile={profile}
          onlineCount={onlineCount}
          onClose={() => setShowOnlineLobby(false)}
          onSignIn={async () => {
            try {
              const p = await signInWithGoogle();
              setProfile(p);
              flashToast(`Signed in as ${p.displayName}`);
            } catch (e) {
              flashToast(e instanceof Error ? e.message : "Google sign-in failed");
              throw e;
            }
          }}
          onEnterGame={enterOnlineGame}
        />
        </div>
      </div>
    </div>
  );
}
