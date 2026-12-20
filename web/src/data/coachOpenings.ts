// Curated opening repertoires per Legend Coach archetype (UCI move sequences).
// Guarantees each Legend plays recognizable, stylistically authentic opening theory.

export interface OpeningLine {
  name: string;
  moves: string[];
}

export const COACH_OPENINGS: Record<string, OpeningLine[]> = {
  // Classical Intuition — Ruy Lopez, Italian, Najdorf, QGD
  surya: [
    { name: "Ruy Lopez", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5a4", "g8f6", "e1g1"] },
    { name: "Italian Game", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d3"] },
    { name: "Sicilian Najdorf", moves: ["e2e4", "c7c5", "g1f3", "d7d6", "d2d4", "c5d4", "f3d4", "g8f6", "b1c3", "a7a6"] },
    { name: "Queen's Gambit Declined", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "g8f6", "c1g5", "f8e7"] },
  ],
  // Universal Grinder — London, Catalan, English, Berlin
  henrik: [
    { name: "London System", moves: ["d2d4", "d7d5", "c1f4", "g8f6", "e2e3", "c7c5", "c2c3", "b8c6", "b1d2"] },
    { name: "Catalan Opening", moves: ["d2d4", "g8f6", "c2c4", "e7e6", "g2g3", "d7d5", "f1g2", "f8e7", "g1f3"] },
    { name: "English Opening", moves: ["c2c4", "e7e5", "b1c3", "g8f6", "g1f3", "b8c6", "g2g3", "d7d5"] },
    { name: "Berlin Defense", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "g8f6", "e1g1", "f6e4"] },
  ],
  // Hyper-Tactical Blitz — King's Indian, Modern, Grünfeld, Sicilian
  kenji: [
    { name: "King's Indian Defense", moves: ["d2d4", "g8f6", "c2c4", "g7g6", "b1c3", "f8g7", "e2e4", "d7d6", "g1f3", "e8g8"] },
    { name: "Modern Defense", moves: ["e2e4", "g7g6", "d2d4", "f8g7", "b1c3", "d7d6", "g1f3", "a7a6"] },
    { name: "Grünfeld Defense", moves: ["d2d4", "g8f6", "c2c4", "g7g6", "b1c3", "d7d5", "c4d5", "f6d5", "e2e4", "d5c3"] },
    { name: "Sicilian Accelerated", moves: ["e2e4", "c7c5", "g1f3", "b8c6", "d2d4", "c5d4", "f3d4", "g7g6"] },
  ],
  // Hype Educator — Vienna, Caro-Kann, London, Scandinavian
  leo: [
    { name: "Vienna Game", moves: ["e2e4", "e7e5", "b1c3", "g8f6", "f2f4", "d7d5", "f4e5", "f6e4"] },
    { name: "Caro-Kann Defense", moves: ["e2e4", "c7c6", "d2d4", "d7d5", "b1c3", "d5e4", "c3e4", "c8f5"] },
    { name: "London System", moves: ["d2d4", "d7d5", "c1f4", "c7c5", "e2e3", "b8c6", "c2c3", "g8f6"] },
    { name: "Scandinavian Defense", moves: ["e2e4", "d7d5", "e4d5", "d8d5", "b1c3", "d5a5", "d2d4", "g8f6"] },
  ],
  // Theorist — QGD, Catalan, Caro-Kann, Scotch
  arthur: [
    { name: "Scotch Game", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "d2d4", "e5d4", "f3d4", "g8f6", "d4c6", "b7c6"] },
    { name: "Queen's Gambit Declined", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "g1f3", "g8f6", "b1c3", "f8e7"] },
    { name: "Caro-Kann Advance", moves: ["e2e4", "c7c6", "d2d4", "d7d5", "e4e5", "c8f5", "g1f3", "e7e6"] },
    { name: "Catalan Closed", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "g1f3", "g8f6", "g2g3", "f8e7", "f1g2"] },
  ],
  // Attacking Magician — King's Gambit, Dragon, French Winawer, Evans
  timur: [
    { name: "King's Gambit", moves: ["e2e4", "e7e5", "f2f4", "e5f4", "g1f3", "g7g5", "f1c4"] },
    { name: "Sicilian Dragon", moves: ["e2e4", "c7c5", "g1f3", "d7d6", "d2d4", "c5d4", "f3d4", "g8f6", "b1c3", "g7g6"] },
    { name: "French Winawer", moves: ["e2e4", "e7e6", "d2d4", "d7d5", "b1c3", "f8b4", "e4e5", "c7c5"] },
    { name: "Evans Gambit", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "b2b4", "c5b4", "c2c3"] },
  ],
  // Dynamic Attacker — Sicilian, French, King's Indian Attack, Benoni
  klara: [
    { name: "Sicilian Open", moves: ["e2e4", "c7c5", "g1f3", "e7e6", "d2d4", "c5d4", "f3d4", "b8c6", "b1c3", "d8c7"] },
    { name: "French Defense", moves: ["e2e4", "e7e6", "d2d4", "d7d5", "b1c3", "g8f6", "e4e5", "f6d7", "f2f4", "c7c5"] },
    { name: "King's Indian Attack", moves: ["g1f3", "d7d5", "g2g3", "g8f6", "f1g2", "c7c5", "e1g1", "b8c6", "d2d3"] },
    { name: "Benoni Defense", moves: ["d2d4", "g8f6", "c2c4", "c7c5", "d4d5", "e7e6", "b1c3", "e6d5", "c4d5", "d7d6"] },
  ],
  // Positional Sculptor — Slav, Nimzo-Indian, QGD, Réti
  mei: [
    { name: "Slav Defense", moves: ["d2d4", "d7d5", "c2c4", "c7c6", "g1f3", "g8f6", "b1c3", "d5c4"] },
    { name: "Nimzo-Indian", moves: ["d2d4", "g8f6", "c2c4", "e7e6", "b1c3", "f8b4", "e2e3", "e8g8"] },
    { name: "Réti Opening", moves: ["g1f3", "d7d5", "c2c4", "d5c4", "e2e3", "e7e6", "f1c4"] },
    { name: "Queen's Gambit Declined", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "f8e7", "g1f3", "g8f6"] },
  ],
};
