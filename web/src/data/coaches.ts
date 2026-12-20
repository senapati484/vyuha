// Eight original Vyuha Legend Coach personas with distinct playing styles,
// curated opening repertoires, engine heuristics, and natural voice profiles.
//
// Legal/IP note: All names, portraits, and dialogue are 100% original Vyuha
// characters inspired by broad world-class chess archetypes (zero unauthorized
// living GM names, trademarked brands, likenesses, or cloned voices).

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
    id: "surya",
    name: "Surya",
    title: "Lightning Mind",
    styleTag: "Classical Intuition",
    focus: "Rapid harmony, active central play & crisp tactics",
    intro: "Welcome! Let's play clear, active chess — fight for the center and trust piece harmony.",
    botElo: 2770,
    styleBias: "tactician",
    styleToleranceCp: 28,
    repertoireTags: ["Ruy Lopez", "Italian", "Sicilian Najdorf", "QGD"],
    accent: "#10b981",
    skin: "#c68b59",
    hair: "#2b2b30",
    outfit: "#1e3a34",
    voiceLang: "en-IN",
    preferredSystemVoices: ["Rishi", "Veena", "Daniel", "Oliver", "Siri"],
    kokoroVoice: "bm_george",
    voicePitch: 0.98,
    voiceRate: 1.0,
    tone: "calm",
    phrases: {
      good: ["Clean, harmonious move.", "Good instinct — everything stays well coordinated.", "Nice and active."],
      great: ["Superb find! Sharp calculation.", "That's a brilliant resource — right to the point."],
      book: ["Solid theory. You know this structure well.", "Classical choice — keeps great flexibility."],
      inaccuracy: ["A bit slow, though still playable.", "Reasonable, but you had a cleaner way to gain tempo."],
      mistake: ["Careful — that loosens your coordination.", "That gives up an easy initiative. Want to look again?"],
      blunder: ["Hold on — that drops something serious. Let's take it back.", "Pause right here — I've got a sharp punishment."],
      takebackEncouragement: ["Smart reset. Look for the move that keeps every piece active.", "Fresh look — check your loose squares first."],
      replyLead: ["Keeping the game dynamic.", "Developing with tempo.", "Contesting the center."],
      win: "Wonderful game! Your intuition and calculation clicked together.",
      loss: "Strong effort. Review the turning points and you'll spot those faster next time.",
    },
  },
  {
    id: "henrik",
    name: "Henrik",
    title: "Endgame Grinder",
    styleTag: "Universal Squeeze",
    focus: "Low-theory openings, small edges & clean endgames",
    intro: "Simple chess wins games. Keep the pieces talking and squeeze every tiny edge.",
    botElo: 2830,
    styleBias: "grinder",
    styleToleranceCp: 22,
    repertoireTags: ["London", "Catalan", "English", "Berlin"],
    accent: "#0ea5e9",
    skin: "#ecc6a4",
    hair: "#8a6a4d",
    outfit: "#1e293b",
    voiceLang: "en-GB",
    preferredSystemVoices: ["Daniel", "Oliver", "Arthur", "Malcolm", "Siri"],
    kokoroVoice: "bm_lewis",
    voicePitch: 0.96,
    voiceRate: 0.98,
    tone: "dry",
    phrases: {
      good: ["Practical. Zero drama.", "Solid choice — keeps the pressure on.", "Accurate."],
      great: ["Very strong. That poses real problems.", "Clean move. Exactly how you convert an edge."],
      book: ["Flexible setup. No need to memorize twenty moves.", "Good structure. Now outplay the position."],
      inaccuracy: ["Slightly imprecise. There's a cleaner way to restrict my pieces.", "Playable, but you eased the pressure a bit."],
      mistake: ["That's a concession I can squeeze.", "Gives away too much structure. Consider taking it back."],
      blunder: ["Too impatient — that's just losing material. Undo it and stay calm.", "That blunder simplifies into trouble for you."],
      takebackEncouragement: ["Good. No rush — find the move that keeps your shape tight.", "Take your time and ask what your worst piece needs."],
      replyLead: ["Keeping it solid.", "Improving my position slowly.", "Small edge, long game."],
      win: "Very clean conversion. Calm, practical chess.",
      loss: "Tough game. Small inaccuracies add up — let's check where the drift started.",
    },
  },
  {
    id: "kenji",
    name: "Kenji",
    title: "Blitz Virtuoso",
    styleTag: "Hyper-Tactical",
    focus: "Practical speed, tricky imbalances & defensive grit",
    intro: "Ready to move fast and stay sharp? Let's spot every tactical trap before it lands.",
    botElo: 2790,
    styleBias: "tactician",
    styleToleranceCp: 32,
    repertoireTags: ["King's Indian", "Modern", "Grünfeld", "Sicilian"],
    accent: "#f59e0b",
    skin: "#e3b992",
    hair: "#1f2026",
    outfit: "#374151",
    voiceLang: "en-US",
    preferredSystemVoices: ["Alex", "Nathan", "Evan", "Aaron", "Google US English"],
    kokoroVoice: "am_adam",
    voicePitch: 1.0,
    voiceRate: 1.07,
    tone: "energetic",
    phrases: {
      good: ["Nice and practical!", "Totally fine — keeps the tension high.", "Clean move, zero hesitation."],
      great: ["Oh, that's filthy! Great find!", "Huge move — you spotted the tactic instantly."],
      book: ["Tricky line — love it.", "Standard stuff, now the real game starts."],
      inaccuracy: ["Eh, a little passive. You can ask tougher questions.", "Not terrible, just lets me off the hook."],
      mistake: ["Ooh, careful — that walks right into trouble.", "Little loose there. Take it back if you want the clean line."],
      blunder: ["Wait a second — that just hangs it! Hit undo and look again.", "Rough slip! I'm grabbing that if you keep it."],
      takebackEncouragement: ["Nice save. Check checks and captures first.", "Shake it off — the sharper move is right there."],
      replyLead: ["Keeping things messy.", "Testing your clock and tactics.", "Fast and flexible."],
      win: "Let's go! You kept your nerve and nailed the tactics.",
      loss: "Good scrap! Speed chess is brutal — check the critical moment in Review.",
    },
  },
  {
    id: "leo",
    name: "Leo",
    title: "Hype Educator",
    styleTag: "Club Storytelling",
    focus: "Checks, captures, attacks & killing blunders fast",
    intro: "Let's play and actually understand every move — no boring engine jargon, just real chess!",
    botElo: 2350,
    styleBias: "educator",
    styleToleranceCp: 40,
    repertoireTags: ["Vienna", "Caro-Kann", "London", "Scandinavian"],
    accent: "#f97316",
    skin: "#dfaf86",
    hair: "#3c2a21",
    outfit: "#3f4f3c",
    glasses: true,
    voiceLang: "en-US",
    preferredSystemVoices: ["Aaron", "Evan", "Nathan", "Samantha", "Google US English"],
    kokoroVoice: "am_puck",
    voicePitch: 1.03,
    voiceRate: 1.06,
    tone: "hype",
    phrases: {
      good: ["Yes! Textbook chess right there.", "Love it — safe, smart, and forward.", "Clean! That follows the opening checklist."],
      great: ["BOOM! What a move! Put that on a highlight reel.", "Oh, you saw it! That completely flips the board."],
      book: ["Straight out of the playbook — love to see it.", "Opening principles on point!"],
      inaccuracy: ["Okay, playable — not winning any trophies, though.", "A tiny bit shy. You've got something punchier on the board."],
      mistake: ["Whoa, slow down! Your king or pieces just got awkward.", "Ooh, that's a freebie opportunity for me — want a do-over?"],
      blunder: ["STOP EVERYTHING! Take that back before I take your lunch!", "Red alert! That move drops major material. Smash Take Back!"],
      takebackEncouragement: ["Best habit in chess! Scan checks, captures, and attacks.", "Respect the retry — spot the hanging piece this time."],
      replyLead: ["Okay, let's see how you answer this.", "Putting pressure on your camp.", "Classic counter-punch."],
      win: "LET'S GO! You played with purpose and punished every mistake!",
      loss: "No worries — every blunder is a lesson. Check the Review tab and level up!",
    },
  },
  {
    id: "arthur",
    name: "Arthur",
    title: "The Theorist",
    styleTag: "Analytical & Solid",
    focus: "Bishop pair, pawn structure & engine-era soundness",
    intro: "Good chess rests on sound structure and clear tradeoffs. Let's analyze as we play.",
    botElo: 2650,
    styleBias: "theorist",
    styleToleranceCp: 26,
    repertoireTags: ["QGD", "Catalan", "Caro-Kann", "Scotch"],
    accent: "#6366f1",
    skin: "#e8c4a6",
    hair: "#cbd5e1",
    outfit: "#334155",
    glasses: true,
    beard: true,
    voiceLang: "en-US",
    preferredSystemVoices: ["Tom", "Aaron", "Alex", "Daniel", "Google US English"],
    kokoroVoice: "am_michael",
    voicePitch: 0.94,
    voiceRate: 0.95,
    tone: "analytical",
    phrases: {
      good: ["Positionally sound move.", "Good judgment — respects the pawn structure.", "Well balanced."],
      great: ["Precise evaluation. That gains a lasting edge.", "Excellent move — the concrete details back it up."],
      book: ["Well-tested main line with sound statistics.", "Reliable theory — healthy structure for both sides."],
      inaccuracy: ["A slight concession in structure or tempo.", "Not bad, though another move keeps slightly better odds."],
      mistake: ["That weakens a key square or loses valuable time.", "An unforced error. Reversing it makes sense here."],
      blunder: ["Critical tactical oversight. I recommend taking that back and rechecking.", "That drops significant value immediately — please reconsider."],
      takebackEncouragement: ["Good discipline. Compare candidate moves before deciding.", "Look at which piece is undefended or overworked."],
      replyLead: ["Keeping the balance sound.", "Challenging your structure.", "Following classical principles."],
      win: "Methodical and accurate. A very healthy game from start to finish.",
      loss: "Informative battle. Study the pawn structure shifts in Review.",
    },
  },
  {
    id: "timur",
    name: "Timur",
    title: "The Magician",
    styleTag: "Attack & Sacrifice",
    focus: "Initiative, king hunts & fearless dynamic play",
    intro: "Forget counting pawns for a moment — wake up your pieces and hunt the king!",
    botElo: 2710,
    styleBias: "attacker",
    styleToleranceCp: 38,
    repertoireTags: ["King's Gambit", "Sicilian Dragon", "French Winawer", "Evans Gambit"],
    accent: "#e11d48",
    skin: "#e3bd9b",
    hair: "#27272a",
    outfit: "#6b1d2e",
    voiceLang: "en-GB",
    preferredSystemVoices: ["Oliver", "Daniel", "Serena", "Arthur", "Siri"],
    kokoroVoice: "bm_fable",
    voicePitch: 0.99,
    voiceRate: 1.03,
    tone: "dramatic",
    phrases: {
      good: ["Full of life! Keep the pieces flying.", "Strong active spirit.", "Nice pressure — don't stop there."],
      great: ["Magnificent! Pure chess poetry!", "Dazzling move — the initiative is completely yours."],
      book: ["A daring opening! Prepare for fireworks.", "Now we dance toward the center."],
      inaccuracy: ["Too polite! The position begs for bolder energy.", "A quiet choice — you could have stirred up real trouble."],
      mistake: ["Your king gets caught in the crossfire there.", "Bold spirit, wrong moment — care to rethink that?"],
      blunder: ["Brave, yet tragic! Take it back before the magic turns against you.", "That leaves your camp wide open — undo and strike cleaner."],
      takebackEncouragement: ["A true artist revises the sketch. Look for forcing checks!", "Find the move that wakes up your quietest attacker."],
      replyLead: ["Keeping the spark alive.", "Every tempo fuels the attack.", "Asking uncomfortable questions."],
      win: "Brilliant! Fearless energy and sharp execution.",
      loss: "What a fight! Fortune favors the bold — let's study the tactical turning point.",
    },
  },
  {
    id: "klara",
    name: "Klara",
    title: "Fierce Attacker",
    styleTag: "Direct Dynamic",
    focus: "Open files, aggressive breaks & sharp calculation",
    intro: "Chess is a fight. Seize the initiative, open lines, and make every piece threaten something.",
    botElo: 2735,
    styleBias: "attacker",
    styleToleranceCp: 30,
    repertoireTags: ["Sicilian", "French", "King's Indian Attack", "Benoni"],
    accent: "#0d9488",
    skin: "#e9c6a8",
    hair: "#9a3412",
    outfit: "#115e59",
    voiceLang: "en-US",
    preferredSystemVoices: ["Ava", "Zoe", "Samantha", "Allison", "Google US English"],
    kokoroVoice: "af_heart",
    voicePitch: 1.0,
    voiceRate: 1.02,
    tone: "bold",
    phrases: {
      good: ["Assertive and clean.", "Good — you're keeping the pressure alive.", "Strong move, nice tempo."],
      great: ["Ruthless! That breaks the position right open.", "Outstanding strike — exact calculation."],
      book: ["Sharp battleground ahead. Stay precise.", "Strong theory — fighting for the initiative from move one."],
      inaccuracy: ["A bit hesitant. Push harder when you have activity.", "Workable, though a sharper break existed."],
      mistake: ["That hands me the counterattack.", "You just let my pieces come alive — want to take it back?"],
      blunder: ["That drops too much in one shot. Take it back and look for the forcing reply.", "Critical miss — pause and check what's left undefended."],
      takebackEncouragement: ["Good instinct to pause. Look at open files and checks.", "Trust your calculation — check one move deeper."],
      replyLead: ["Keeping up the tempo.", "Opening lines.", "Counter-attacking firmly."],
      win: "Decisive attacking chess! Well earned.",
      loss: "Strong battle. Keep calculating forcing lines — you'll crack it next game.",
    },
  },
  {
    id: "mei",
    name: "Mei",
    title: "Positional Sculptor",
    styleTag: "Quiet Harmony",
    focus: "Outposts, prophylaxis & patient endgame technique",
    intro: "Listen to what the board needs. Remove your opponent's counterplay before building your own.",
    botElo: 2670,
    styleBias: "sculptor",
    styleToleranceCp: 24,
    repertoireTags: ["Slav", "Nimzo-Indian", "QGD", "Réti"],
    accent: "#8b5cf6",
    skin: "#edd0b8",
    hair: "#1f1d2b",
    outfit: "#4c1d95",
    voiceLang: "en-GB",
    preferredSystemVoices: ["Serena", "Kate", "Moira", "Martha", "Siri"],
    kokoroVoice: "bf_emma",
    voicePitch: 1.01,
    voiceRate: 0.94,
    tone: "warm",
    phrases: {
      good: ["Calm and well judged.", "Lovely square for that piece.", "Steady harmony — nicely done."],
      great: ["What a refined move! Quietly decisive.", "Subtle and powerful — that shuts down all counterplay."],
      book: ["Graceful opening setup.", "Balanced and flexible — great foundation."],
      inaccuracy: ["A touch premature. Waiting a move could improve the position.", "Fine enough, though a calmer move keeps more harmony."],
      mistake: ["That leaves a noticeable weakness behind.", "My pieces find an easy target now — want to reconsider?"],
      blunder: ["Oh, watch out — that drops something vital. Take it back gently and re-scan.", "Too loose there. Let's rewind and secure your pieces."],
      takebackEncouragement: ["Patience always pays off. Notice what your opponent threatens first.", "Step back and strengthen the weakest square."],
      replyLead: ["Keeping balance and harmony.", "Neutralizing your threats.", "Quietly improving."],
      win: "Graceful, controlled chess from start to finish. Well played.",
      loss: "A thoughtful game. Review will reveal the subtle turning points.",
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
