// Curated historical opening repertoires for Vyuha's 8 classical World Champions & legends.

export interface OpeningLine {
  name: string;
  moves: string[];
}

export const COACH_OPENINGS: Record<string, OpeningLine[]> = {
  // José Raúl Capablanca — QGD, Ruy Lopez, Caro-Kann, Slav
  capablanca: [
    { name: "Queen's Gambit Declined", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "g8f6", "c1g5", "f8e7", "e2e3"] },
    { name: "Ruy Lopez", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5a4", "g8f6", "e1g1", "f8e7"] },
    { name: "Caro-Kann Classical", moves: ["e2e4", "c7c6", "d2d4", "d7d5", "b1c3", "d5e4", "c3e4", "c8f5"] },
    { name: "Slav Defense", moves: ["d2d4", "d7d5", "c2c4", "c7c6", "g1f3", "g8f6", "b1c3", "d5c4"] },
  ],
  // Alexander Alekhine — Alekhine's Defense, Queen's Gambit, Sicilian, French
  alekhine: [
    { name: "Alekhine's Defense", moves: ["e2e4", "g8f6", "e4e5", "f6d5", "d2d4", "d7d6", "g1f3", "c8g4"] },
    { name: "Queen's Gambit Declined", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "g8f6", "c1g5", "b8d7", "g1f3"] },
    { name: "Sicilian Open", moves: ["e2e4", "c7c5", "g1f3", "d7d6", "d2d4", "c5d4", "f3d4", "g8f6", "b1c3"] },
    { name: "French Defense", moves: ["e2e4", "e7e6", "d2d4", "d7d5", "b1c3", "g8f6", "c1g5", "f8e7"] },
  ],
  // Emanuel Lasker — Ruy Lopez Exchange, QGD Lasker, French
  lasker: [
    { name: "Ruy Lopez Exchange", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5c6", "d7c6", "d2d4"] },
    { name: "QGD Lasker Defense", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "g8f6", "c1g5", "f8e7", "e2e3", "h7h6", "g5h4", "f6e4"] },
    { name: "French Classical", moves: ["e2e4", "e7e6", "d2d4", "d7d5", "b1c3", "g8f6", "e4e5", "f6d7"] },
    { name: "Queen's Gambit Accepted", moves: ["d2d4", "d7d5", "c2c4", "d5c4", "g1f3", "g8f6", "e2e3", "e7e6"] },
  ],
  // Paul Morphy — Italian, King's Gambit, Evans Gambit, Philidor
  morphy: [
    { name: "Italian Game", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d4"] },
    { name: "Evans Gambit", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "b2b4", "c5b4", "c2c3"] },
    { name: "King's Gambit", moves: ["e2e4", "e7e5", "f2f4", "e5f4", "g1f3", "g7g5", "f1c4"] },
    { name: "Philidor Defense", moves: ["e2e4", "e7e5", "g1f3", "d7d6", "d2d4", "e5d4", "f3d4", "g8f6"] },
  ],
  // Aron Nimzowitsch — Nimzo-Indian, Nimzo-Larsen, French Advance, Caro-Kann
  nimzowitsch: [
    { name: "Nimzo-Indian Defense", moves: ["d2d4", "g8f6", "c2c4", "e7e6", "b1c3", "f8b4", "e2e3", "b7b6"] },
    { name: "Nimzo-Larsen Attack", moves: ["b2b3", "e7e5", "c1b2", "b8c6", "e2e3", "d7d5", "f1b5", "f8d6"] },
    { name: "French Advance", moves: ["e2e4", "e7e6", "d2d4", "d7d5", "e4e5", "c7c5", "c2c3", "b8c6", "g1f3"] },
    { name: "Caro-Kann Defense", moves: ["e2e4", "c7c6", "d2d4", "d7d5", "e4e5", "c8f5", "g1f3", "e7e6"] },
  ],
  // Wilhelm Steinitz — Steinitz Gambit, QGD, Ruy Lopez Steinitz, Four Knights
  steinitz: [
    { name: "Ruy Lopez Steinitz", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "d7d6", "d2d4", "c8d7"] },
    { name: "Queen's Gambit Declined", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "g8f6", "g1f3", "f8e7"] },
    { name: "Four Knights Game", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "b1c3", "g8f6", "f1b5", "f8b4"] },
    { name: "Vienna Steinitz", moves: ["e2e4", "e7e5", "b1c3", "b8c6", "f2f4", "e5f4", "d2d4"] },
  ],
  // Akiba Rubinstein — QGD Tarrasch, Rubinstein French, Nimzo-Indian, Four Knights
  rubinstein: [
    { name: "QGD Rubinstein", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "g8f6", "g1f3", "c7c5", "c4d5", "f6d5"] },
    { name: "Rubinstein French", moves: ["e2e4", "e7e6", "d2d4", "d7d5", "b1c3", "d5e4", "c3e4", "b8d7"] },
    { name: "Nimzo-Indian Rubinstein", moves: ["d2d4", "g8f6", "c2c4", "e7e6", "b1c3", "f8b4", "e2e3", "e8g8", "f1d3"] },
    { name: "Four Knights Rubinstein", moves: ["e2e4", "e7e5", "g1f3", "b8c6", "b1c3", "g8f6", "f1b5", "f8b4", "e1g1", "e8g8"] },
  ],
  // Vera Menchik — QGD, Slav, French, English
  menchik: [
    { name: "Queen's Gambit Declined", moves: ["d2d4", "d7d5", "c2c4", "e7e6", "g1f3", "g8f6", "b1c3", "f8e7", "c1g5"] },
    { name: "Slav Defense", moves: ["d2d4", "d7d5", "c2c4", "c7c6", "g1f3", "g8f6", "e2e3", "c8f5"] },
    { name: "French Defense", moves: ["e2e4", "e7e6", "d2d4", "d7d5", "b1d2", "g8f6", "e4e5", "f6d7"] },
    { name: "English Opening", moves: ["c2c4", "e7e5", "b1c3", "g8f6", "g1f3", "b8c6", "e2e3", "f8b4"] },
  ],
};
