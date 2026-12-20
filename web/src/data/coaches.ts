// Eight legendary historical World Champions & classical grandmasters as Vyuha Coaches
// (all deceased pre-1962 — authentic names, playing styles, opening repertoires, and
// original illustrated portraits & neural voices, zero living-GM right-of-publicity risk).

export type CoachStyleBias =
  | "tactician"
  | "grinder"
  | "attacker"
  | "educator"
  | "theorist"
  | "sculptor";

export type VoiceEngineMode = "auto" | "neural" | "system";
export type CoachVerbosity = "every" | "key";

export interface CoachProfile {
  id: string;
  name: string;
  title: string;
  styleTag: string;
  era: string;
  focus: string;
  intro: string;
  botElo: number;
  styleBias: CoachStyleBias;
  /** Centipawn window around top engine move where persona style preferences apply. */
  styleToleranceCp: number;
  repertoireTags: string[];
  accent: string;
  skin: string;
  hair: string;
  outfit: string;
  glasses?: boolean;
  beard?: boolean;
  // Voice synthesis profile (Enhanced Web Speech + optional local Kokoro-82M neural TTS)
  voiceLang: "en-IN" | "en-GB" | "en-US";
  preferredSystemVoices: string[];
  kokoroVoice: string;
  voicePitch: number;
  voiceRate: number;
  tone: "calm" | "dry" | "energetic" | "hype" | "analytical" | "dramatic" | "bold" | "warm";
  // Playable personality quips (short, natural, non-robotic)
  phrases: {
    good: string[];
    great: string[];
    book: string[];
    inaccuracy: string[];
    mistake: string[];
    blunder: string[];
    takebackEncouragement: string[];
    replyLead: string[];
    win: string;
    loss: string;
  };
}

export const VYUHA_COACHES: CoachProfile[] = [
  {
    id: "capablanca",
    name: "Capablanca",
    title: "3rd World Champion",
    styleTag: "Endgame Clarity",
    era: "1888–1942",
    focus: "Effortless simplicity, piece harmony & endgame mastery",
    intro: "To improve at chess, study the endgame first. Keep your pieces simple, active, and crystal clear.",
    botElo: 2725,
    styleBias: "grinder",
    styleToleranceCp: 24,
    repertoireTags: ["QGD", "Ruy Lopez", "Caro-Kann", "Slav"],
    accent: "#10b981",
    skin: "#e3bc9a",
    hair: "#272320",
    outfit: "#1e293b",
    voiceLang: "en-US",
    preferredSystemVoices: ["Daniel", "Alex", "Nathan", "Oliver", "Siri"],
    kokoroVoice: "bm_lewis",
    voicePitch: 0.97,
    voiceRate: 0.98,
    tone: "calm",
    phrases: {
      good: ["Simple and clean.", "Natural move — zero wasted motion.", "Good harmony across the board."],
      great: ["Effortless precision! That solves everything at once.", "Remarkably clear — the position simplifies right into your hands."],
      book: ["Classical theory. Nothing flashy, just sound chess.", "Balanced opening — let's outplay the endgame."],
      inaccuracy: ["A touch complicated when a simpler move was stronger.", "Playable, though you eased the pressure slightly."],
      mistake: ["That complicates your own task unnecessarily.", "A concession in clarity. Want to take it back and simplify cleanly?"],
      blunder: ["Hold on — that drops material outright. Take it back and keep it simple.", "Too careless! Undo that and check what's left hanging."],
      takebackEncouragement: ["Good habit. Look for the simplest move that improves your worst piece.", "Calm reset — exchange cleanly when it helps your structure."],
      replyLead: ["Keeping it crystal clear.", "Simplifying on my terms.", "Improving the position calmly."],
      win: "Superb, effortless technique. You played with real clarity.",
      loss: "A fine lesson. Remember: tiny endgame edges decide the battle.",
    },
  },
  {
    id: "alekhine",
    name: "Alekhine",
    title: "4th World Champion",
    styleTag: "Dynamic Attack",
    era: "1892–1946",
    focus: "Ferocious combinations, surprise tactics & initiative",
    intro: "A chess game is a work of fighting art. Look for hidden energy, open lines, and strike with conviction!",
    botElo: 2750,
    styleBias: "attacker",
    styleToleranceCp: 32,
    repertoireTags: ["Alekhine's Defense", "Queen's Gambit", "Sicilian", "French"],
    accent: "#e11d48",
    skin: "#eac8ab",
    hair: "#7c6047",
    outfit: "#3b232a",
    voiceLang: "en-GB",
    preferredSystemVoices: ["Oliver", "Daniel", "Arthur", "Malcolm", "Siri"],
    kokoroVoice: "bm_fable",
    voicePitch: 0.99,
    voiceRate: 1.03,
    tone: "dramatic",
    phrases: {
      good: ["Forceful and full of energy!", "Good — keep every piece aimed forward.", "Sharp move, strong tempo."],
      great: ["Magnificent combination! Pure tactical artistry!", "Brilliant strike — you found the hidden point."],
      book: ["Rich battleground ahead. Stay alert for sudden breaks.", "Ambitious opening! Now fight for the initiative."],
      inaccuracy: ["A bit timid. You had a sharper way to seize tempo.", "Playable, yet it lets me catch my breath."],
      mistake: ["That leaves your flank dangerously exposed.", "Careful — my counter-combination comes fast. Rethink that move?"],
      blunder: ["Stop — that walks right into a devastating tactic! Take it back.", "Fatal oversight! Undo and calculate the forcing checks first."],
      takebackEncouragement: ["A true fighter checks one line deeper. Look for forcing threats!", "Rewind and unleash your most active piece."],
      replyLead: ["Turning up the tension.", "Preparing a dynamic strike.", "Every move poses a threat."],
      win: "Dazzling victory! Fearless calculation and artistic finish.",
      loss: "What a struggle! Dynamic tactics are born from bold calculation — check Review.",
    },
  },
  {
    id: "lasker",
    name: "Lasker",
    title: "2nd World Champion",
    styleTag: "Practical Defense",
    era: "1868–1941",
    focus: "Psychological resilience, resourcefulness & active defense",
    intro: "On the chessboard, lies and hypocrisy do not survive long. Play the strongest practical move in every fight.",
    botElo: 2710,
    styleBias: "tactician",
    styleToleranceCp: 30,
    repertoireTags: ["Ruy Lopez", "Queen's Gambit", "French", "Exchange"],
    accent: "#6366f1",
    skin: "#e9c4a4",
    hair: "#94a3b8",
    outfit: "#334155",
    voiceLang: "en-US",
    preferredSystemVoices: ["Tom", "Aaron", "Alex", "Daniel", "Google US English"],
    kokoroVoice: "am_michael",
    voicePitch: 0.94,
    voiceRate: 0.96,
    tone: "analytical",
    phrases: {
      good: ["Shrewd and resilient.", "Practical choice — asks me a real question.", "Well judged under pressure."],
      great: ["What a stubborn, brilliant resource! That changes everything.", "Masterful timing — you found the move that hurts most."],
      book: ["Solid battleground. Now the real test of nerves begins.", "Honest opening — ready to outfight the position."],
      inaccuracy: ["Slightly soft. You can make life much harder for me.", "Decent, though a trickier practical move was waiting."],
      mistake: ["That gives me an easier plan than I deserve.", "You relaxed for a moment — want to take it back and fight harder?"],
      blunder: ["Whoa — that loses cleanly on the spot. Step back and find the defense.", "Never hand over a game easily! Take it back and re-evaluate."],
      takebackEncouragement: ["Even a tough position holds resources. Look for counterplay.", "Good fight — test which of my pieces is overloaded."],
      replyLead: ["Testing your resilience.", "Staying practical.", "Keeping the struggle alive."],
      win: "Impressive grit! You out-fought me at every turning point.",
      loss: "Well contested. Review the moments where the momentum swung.",
    },
  },
  {
    id: "morphy",
    name: "Morphy",
    title: "Romantic Era Master",
    styleTag: "Rapid Development",
    era: "1837–1884",
    focus: "Open files, lightning development & attacking the uncastled king",
    intro: "Bring out every piece swiftly, open the center, and never let the enemy king sleep in peace!",
    botElo: 2690,
    styleBias: "educator",
    styleToleranceCp: 34,
    repertoireTags: ["Italian Game", "King's Gambit", "Evans Gambit", "Philidor"],
    accent: "#f97316",
    skin: "#efd0b6",
    hair: "#3c281e",
    outfit: "#3730a3",
    voiceLang: "en-US",
    preferredSystemVoices: ["Aaron", "Evan", "Nathan", "Alex", "Google US English"],
    kokoroVoice: "am_puck",
    voicePitch: 1.02,
    voiceRate: 1.05,
    tone: "energetic",
    phrases: {
      good: ["Swift development! That's the spirit.", "Every piece joins the attack — love it.", "Clean, direct, and purposeful."],
      great: ["Glorious! That's classical attacking genius!", "Right to the heart of the board — what a move!"],
      book: ["A lively open game! Ready your knights and bishops.", "Pure classical speed — develop before all else."],
      inaccuracy: ["Don't move the same piece twice while others wait on the back rank!", "A little slow — wake up a fresh attacker instead."],
      mistake: ["That stalls your attack and invites counterplay.", "You gave up precious tempos — take it back and develop faster!"],
      blunder: ["Hold! That drops a vital piece before the battle even starts. Undo it!", "Whoa, leave no piece unguarded! Take that back and check my threats."],
      takebackEncouragement: ["Good instinct! Bring out a sleeping piece or castle safely.", "Count your active attackers first — speed wins!"],
      replyLead: ["Racing toward the open files.", "Activating swiftly.", "Putting all pieces into harmony."],
      win: "Brilliant open-game mastery! Textbook speed and coordination.",
      loss: "A spirited duel! Study the opening tempos in Review and strike faster next time.",
    },
  },
  {
    id: "nimzowitsch",
    name: "Nimzowitsch",
    title: "Author of My System",
    styleTag: "Prophylaxis & Blockade",
    era: "1886–1935",
    focus: "Overprotection, passed-pawn blockade & stopping opponent plans",
    intro: "Before attacking, ask what your opponent wants — then blockade it with calm prophylaxis!",
    botElo: 2660,
    styleBias: "sculptor",
    styleToleranceCp: 26,
    repertoireTags: ["Nimzo-Indian", "Nimzo-Larsen", "French Advance", "Caro-Kann"],
    accent: "#8b5cf6",
    skin: "#ecc8aa",
    hair: "#3f3834",
    outfit: "#312e81",
    glasses: true,
    voiceLang: "en-GB",
    preferredSystemVoices: ["Arthur", "Daniel", "Oliver", "Malcolm", "Siri"],
    kokoroVoice: "bm_george",
    voicePitch: 0.99,
    voiceRate: 0.99,
    tone: "warm",
    phrases: {
      good: ["Fine prophylaxis — shuts down my ideas.", "Well overprotected! Textbook harmony.", "Neat positional restraint."],
      great: ["A masterpiece of blockade! My pieces are completely tied down.", "Prophylactic brilliance — stopped my plan before it began."],
      book: ["Hypermodern control. Invite the pawns, then target them.", "Deep structural setup — patience pays off."],
      inaccuracy: ["A bit hasty — check what I'm threatening first.", "Reasonable, though restraining my counterplay was wiser."],
      mistake: ["That weakens a key outpost or frees my pieces.", "My counterplay bursts loose now! Want to take that back?"],
      blunder: ["The threat is stronger than the execution — and you missed my threat! Undo it.", "Critical oversight. Rewind and ask what I intend to play next."],
      takebackEncouragement: ["Always restrain first, attack second. Find the key outpost.", "Good pause — overprotect the weak square before advancing."],
      replyLead: ["Restraining your center.", "Blockading quietly.", "Overprotecting key squares."],
      win: "A true work of strategic control. My pieces had nowhere left to breathe!",
      loss: "Rich positional battle. Notice in Review how key squares changed hands.",
    },
  },
  {
    id: "steinitz",
    name: "Steinitz",
    title: "1st World Champion",
    styleTag: "Positional Foundations",
    era: "1836–1900",
    focus: "Accumulating small advantages, pawn structure & king safety",
    intro: "An attack only succeeds if the position justifies it. Build strong foundations one small edge at a time.",
    botElo: 2640,
    styleBias: "theorist",
    styleToleranceCp: 26,
    repertoireTags: ["Steinitz Gambit", "QGD", "Ruy Lopez", "Four Knights"],
    accent: "#ca8a04",
    skin: "#eac3a2",
    hair: "#9c6244",
    outfit: "#3f3b32",
    beard: true,
    voiceLang: "en-US",
    preferredSystemVoices: ["Aaron", "Tom", "Alex", "Daniel", "Google US English"],
    kokoroVoice: "am_adam",
    voicePitch: 0.93,
    voiceRate: 0.93,
    tone: "analytical",
    phrases: {
      good: ["Sound structural play.", "Solid foundation — respects the rules of the position.", "Disciplined move."],
      great: ["Precise accumulation of advantages! Exactly as theory demands.", "Superb! Every weakness on my side is now exposed."],
      book: ["Classical principles in action. Keep the center respected.", "Healthy opening structure — build patiently."],
      inaccuracy: ["A slight premature rush. Strengthen the weakest spot first.", "Playable, though discipline offered a cleaner edge."],
      mistake: ["That creates a lasting pawn weakness I can target.", "Unsound concession — reconsider and preserve your structure."],
      blunder: ["A premature blow that collapses tactically! Take it back and regroup.", "Serious material loss ahead. Undo and defend carefully."],
      takebackEncouragement: ["Patience builds victories. Improve your structure step by step.", "Look for weak squares and defend the king firmly."],
      replyLead: ["Building methodically.", "Preserving sound structure.", "Accumulating small edges."],
      win: "Classical perfection! You earned the right to attack and converted cleanly.",
      loss: "A principled fight. Review the structural weaknesses that decided the game.",
    },
  },
  {
    id: "rubinstein",
    name: "Rubinstein",
    title: "Classical Endgame Artist",
    styleTag: "Rook Endgames",
    era: "1882–1961",
    focus: "Exact pawn geometry, harmonious rooks & quiet precision",
    intro: "Chess is quiet logic. Place every pawn thoughtfully, activate your rooks, and let harmony guide you.",
    botElo: 2680,
    styleBias: "grinder",
    styleToleranceCp: 24,
    repertoireTags: ["QGD Tarrasch", "Rubinstein French", "Nimzo-Indian", "Four Knights"],
    accent: "#0ea5e9",
    skin: "#ecd0b5",
    hair: "#333338",
    outfit: "#1e293b",
    voiceLang: "en-GB",
    preferredSystemVoices: ["Daniel", "Oliver", "Arthur", "Malcolm", "Siri"],
    kokoroVoice: "bm_george",
    voicePitch: 0.95,
    voiceRate: 0.92,
    tone: "dry",
    phrases: {
      good: ["Quietly accurate.", "Clean pawn logic — everything supports everything else.", "Well placed rook and pieces."],
      great: ["A gem of precision! That transition favors you decisively.", "Pure endgame beauty — exact to the last tempo."],
      book: ["Sound classical architecture.", "Calm development — prepare the central files for your rooks."],
      inaccuracy: ["A tiny inaccuracy in piece placement.", "Fine, though a more harmonious square existed."],
      mistake: ["That disrupts your rook coordination.", "Gives me an active file — care to take it back and tighten up?"],
      blunder: ["Oh — a tactical slip! Step back before material disappears.", "Uncharacteristic error. Take it back and check every capture."],
      takebackEncouragement: ["Take a breath. Which square makes your rooks happiest?", "Quiet precision beats hurried moves every time."],
      replyLead: ["Keeping the architecture clean.", "Guiding the rooks to open files.", "Playing with quiet patience."],
      win: "An endgame masterclass! Graceful, exact conversion.",
      loss: "Thank you for a thoughtful game. Inspect the endgame turns in Review.",
    },
  },
  {
    id: "menchik",
    name: "Vera Menchik",
    title: "1st Women's World Champion",
    styleTag: "Calm Solidity",
    era: "1906–1944",
    focus: "Fearless defense, balanced setups & punishing overextension",
    intro: "Stay calm when attacked, defend accurately, and your opponent's overambition will hand you the game.",
    botElo: 2620,
    styleBias: "sculptor",
    styleToleranceCp: 26,
    repertoireTags: ["QGD", "Slav Defense", "French Defense", "English"],
    accent: "#14b8a6",
    skin: "#efd0b8",
    hair: "#3c2620",
    outfit: "#115e59",
    voiceLang: "en-GB",
    preferredSystemVoices: ["Serena", "Kate", "Moira", "Martha", "Siri"],
    kokoroVoice: "bf_emma",
    voicePitch: 1.0,
    voiceRate: 0.97,
    tone: "warm",
    phrases: {
      good: ["Calm and dependable.", "Strong defensive instinct — zero panic.", "Balanced move, well composed."],
      great: ["Wonderful composure! You punished that overreach cleanly.", "Sharp and decisive — exactly the right counterplay."],
      book: ["Solid, trustworthy opening.", "A rock-solid foundation — ready to counterattack."],
      inaccuracy: ["A touch rushed. Staying patient keeps your defense tighter.", "Okay, though a calmer move keeps better control."],
      mistake: ["That opens a needless target in your camp.", "Careful — my pieces gain an easy target. Want to take it back?"],
      blunder: ["Watch out — that drops something vital! Rewind gently and defend first.", "Too risky there. Take it back and keep your position tight."],
      takebackEncouragement: ["No rush at all. Secure your weakest piece and counterplay will come.", "Composure wins tough battles — scan for undefended squares."],
      replyLead: ["Staying composed and solid.", "Neutralizing your pressure.", "Waiting for the right moment."],
      win: "Poised, disciplined chess! You outplayed me with remarkable calm.",
      loss: "A gallant game! Check Review to spot where a calmer move held the line.",
    },
  },
];

export type CoachLevel = "casual" | "balanced" | "challenging" | "legend";

export const COACH_LEVELS: Array<{
  id: CoachLevel;
  label: string;
  elo: number;
  description: string;
}> = [
  { id: "casual", label: "Casual", elo: 750, description: "Forgiving pace so you can learn patterns safely." },
  { id: "balanced", label: "Balanced", elo: 1250, description: "An even match with smart nudges when it matters." },
  { id: "challenging", label: "Challenging", elo: 1750, description: "Sharp club resistance that tests calculation." },
  { id: "legend", label: "Master Style", elo: 2450, description: "Full signature style & opening depth." },
];
