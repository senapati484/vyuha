// Six original Vyuha coaches with distinct personalities, teaching styles, and Web Speech profiles.
// Zero real-world living GM names or Chess.com clones.

export interface CoachProfile {
  id: string;
  name: string;
  title: string;
  focus: string;
  intro: string;
  accent: string;
  skin: string;
  hair: string;
  outfit: string;
  glasses?: boolean;
  beard?: boolean;
  voiceLang: "en-IN" | "en-GB" | "en-US";
  voicePitch: number;
  voiceRate: number;
}

export const VYUHA_COACHES: CoachProfile[] = [
  {
    id: "acharya",
    name: "Acharya",
    title: "Classical Mentor",
    focus: "Center control, piece harmony & king safety",
    intro: "Welcome! Let us play a calm, thoughtful game together and uncover every tactical idea.",
    accent: "#10b981",
    skin: "#c68b59",
    hair: "#e5e7eb",
    outfit: "#1e3a34",
    glasses: true,
    beard: true,
    voiceLang: "en-IN",
    voicePitch: 0.9,
    voiceRate: 0.94,
  },
  {
    id: "ananya",
    name: "Ananya",
    title: "Tactical Guide",
    focus: "Forks, pins & spotting loose pieces fast",
    intro: "Hi, I'm Ananya! Watch the diagonals and stay alert — I'll help you spot every tactic.",
    accent: "#14b8a6",
    skin: "#d19c70",
    hair: "#1e1b24",
    outfit: "#0f766e",
    glasses: false,
    voiceLang: "en-IN",
    voicePitch: 1.06,
    voiceRate: 1.0,
  },
  {
    id: "kabir",
    name: "Kabir",
    title: "Opening Explorer",
    focus: "Fast development & active opening plans",
    intro: "Hey! Ready to build rock-solid opening principles right from move one? Let's go!",
    accent: "#f97316",
    skin: "#c88a5d",
    hair: "#241d19",
    outfit: "#7c2d12",
    voiceLang: "en-US",
    voicePitch: 1.0,
    voiceRate: 1.06,
  },
  {
    id: "meera",
    name: "Meera",
    title: "Endgame Specialist",
    focus: "Passed pawns, opposition & clean conversion",
    intro: "Hello, I'm Meera. I will teach you how to turn small positional edges into smooth victories.",
    accent: "#6366f1",
    skin: "#d8a47c",
    hair: "#2a2024",
    outfit: "#312e81",
    glasses: true,
    voiceLang: "en-GB",
    voicePitch: 1.04,
    voiceRate: 0.95,
  },
  {
    id: "dev",
    name: "Dev",
    title: "Calculation Coach",
    focus: "Checks, captures, threats & blunder checks",
    intro: "Dev here. Before every move, we check forcing lines together — zero free pieces.",
    accent: "#3b82f6",
    skin: "#b98055",
    hair: "#171717",
    outfit: "#1e3a8a",
    beard: true,
    voiceLang: "en-US",
    voicePitch: 0.92,
    voiceRate: 1.04,
  },
  {
    id: "tara",
    name: "Tara",
    title: "Beginner Mentor",
    focus: "Friendly guidance & confidence building",
    intro: "Welcome! Mistakes are how we learn — take your time and I'll cheer you on every move.",
    accent: "#ec4899",
    skin: "#dfa982",
    hair: "#3c2824",
    outfit: "#831843",
    voiceLang: "en-GB",
    voicePitch: 1.12,
    voiceRate: 0.93,
  },
];

export type CoachLevel = "casual" | "balanced" | "challenging";

export const COACH_LEVELS: Array<{
  id: CoachLevel;
  label: string;
  elo: number;
  description: string;
}> = [
  { id: "casual", label: "Casual", elo: 750, description: "An easier game so you can focus on learning." },
  { id: "balanced", label: "Balanced", elo: 1250, description: "An even match with helpful hints along the way." },
  { id: "challenging", label: "Challenging", elo: 1750, description: "A tougher game that sharpens real calculation." },
];
