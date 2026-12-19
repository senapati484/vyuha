// Curated classical opening database sourced from ECO / lichess-org/chess-openings (CC0-1.0 Public Domain).

export interface OpeningMatch {
  eco: string;
  name: string;
}

const OPENINGS: Array<[string, string, string]> = [
  ["e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6", "C78", "Ruy Lopez: Morphy Defense"],
  ["e2e4 e7e5 g1f3 b8c6 f1b5", "C60", "Ruy Lopez"],
  ["e2e4 e7e5 g1f3 b8c6 f1c4 f8c5", "C50", "Italian Game: Giuoco Piano"],
  ["e2e4 e7e5 g1f3 b8c6 f1c4 g8f6", "C55", "Two Knights Defense"],
  ["e2e4 e7e5 g1f3 b8c6 f1c4", "C50", "Italian Game"],
  ["e2e4 e7e5 g1f3 b8c6 d2d4", "C45", "Scotch Game"],
  ["e2e4 e7e5 g1f3 g8f6", "C42", "Petrov's Defense"],
  ["e2e4 e7e5 g1f3 d7d6", "C41", "Philidor Defense"],
  ["e2e4 e7e5 b1c3", "C25", "Vienna Game"],
  ["e2e4 e7e5 f2f4", "C30", "King's Gambit"],
  ["e2e4 e7e5", "C20", "Open Game"],
  ["e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6", "B90", "Sicilian Defense: Najdorf"],
  ["e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6", "B70", "Sicilian Defense: Dragon"],
  ["e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4", "B54", "Sicilian Defense: Open"],
  ["e2e4 c7c5 g1f3 b8c6", "B30", "Sicilian Defense: Rossolimo/Old"],
  ["e2e4 c7c5 g1f3 e7e6", "B40", "Sicilian Defense: French Variation"],
  ["e2e4 c7c5", "B20", "Sicilian Defense"],
  ["e2e4 e7e6 d2d4 d7d5 b1c3", "C11", "French Defense: Classical"],
  ["e2e4 e7e6 d2d4 d7d5 e4e5", "C02", "French Defense: Advance"],
  ["e2e4 e7e6 d2d4 d7d5", "C01", "French Defense"],
  ["e2e4 e7e6", "C00", "French Defense"],
  ["e2e4 c7c6 d2d4 d7d5 b1c3", "B18", "Caro-Kann Defense: Classical"],
  ["e2e4 c7c6 d2d4 d7d5 e4e5", "B12", "Caro-Kann Defense: Advance"],
  ["e2e4 c7c6", "B10", "Caro-Kann Defense"],
  ["e2e4 d7d5", "B01", "Scandinavian Defense"],
  ["e2e4 d7d6 d2d4 g8f6", "B07", "Pirc Defense"],
  ["e2e4 g7g6", "B06", "Modern Defense"],
  ["e2e4 g8f6", "B02", "Alekhine's Defense"],
  ["e2e4 b8c6", "B00", "Nimzowitsch Defense"],
  ["e2e4 b7b6", "B00", "Owen's Defense"],
  ["e2e4 a7a6", "B00", "St. George Defense"],
  ["e2e4 h7h5", "B00", "Goldsmith Defense"],
  ["e2e4 g7g5", "B00", "Borg Defense"],
  ["e2e4 f7f6", "B00", "Barnes Defense"],
  ["e2e4 d7d6 d2d4 g8f6 b1c3 g7g6", "B07", "Pirc Defense: Classical"],
  ["e2e4 d7d5 e4d5 d8d5", "B01", "Scandinavian Defense: Main Line"],
  ["e2e4 e7e5 g1f3 b8c6 f1b5 a7a6", "C70", "Ruy Lopez: Morphy Defense"],
  ["e2e4 e7e5 g1f3 b8c6 d2d4 e5d4", "C45", "Scotch Game: Main Line"],
  ["e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3", "C53", "Italian Game: Giuoco Piano"],
  ["e2e4 e7e5 g1f3 b8c6 b1c3 g8f6", "C47", "Four Knights Game"],
  ["e2e4 e7e5 d2d4", "C21", "Center Game"],
  ["e2e4 e7e5 d2d3", "C20", "King's Pawn: Leonardis"],
  ["d2d4 d7d5 c2c4 e7e6 b1c3 g8f6", "D35", "Queen's Gambit Declined"],
  ["d2d4 d7d5 c2c4 e7e6", "D30", "Queen's Gambit Declined"],
  ["d2d4 d7d5 c2c4 c7c6", "D10", "Slav Defense"],
  ["d2d4 d7d5 c2c4 d5c4", "D20", "Queen's Gambit Accepted"],
  ["d2d4 d7d5 c2c4", "D06", "Queen's Gambit"],
  ["d2d4 d7d5 c1f4", "D02", "London System"],
  ["d2d4 d7d5", "D00", "Queen's Pawn Game"],
  ["d2d4 g8f6 c2c4 g7g6 b1c3 d7d5", "D80", "Grünfeld Defense"],
  ["d2d4 g8f6 c2c4 g7g6 b1c3 f8g7", "E60", "King's Indian Defense"],
  ["d2d4 g8f6 c2c4 e7e6 b1c3 f8b4", "E20", "Nimzo-Indian Defense"],
  ["d2d4 g8f6 c2c4 e7e6 g1f3 b7b6", "E12", "Queen's Indian Defense"],
  ["d2d4 g8f6 c2c4 e7e6 g2g3", "E00", "Catalan Opening"],
  ["d2d4 g8f6 c2c4 c7c5", "A60", "Benoni Defense"],
  ["d2d4 g8f6 c1f4", "A45", "London System"],
  ["d2d4 g8f6", "A45", "Indian Game"],
  ["d2d4 f7f5", "A80", "Dutch Defense"],
  ["c2c4 e7e5", "A20", "English Opening: Reversed Sicilian"],
  ["c2c4", "A10", "English Opening"],
  ["g1f3 d7d5", "A06", "Réti Opening"],
  ["g1f3", "A04", "Zukertort Opening"],
  ["e2e4", "B00", "King's Pawn Game"],
  ["d2d4", "A40", "Queen's Pawn Game"],
];

/** Returns the deepest matching ECO opening for the played UCI move sequence. */
export function lookupOpening(uciMoves: string[]): OpeningMatch | null {
  if (uciMoves.length === 0) return null;
  const line = uciMoves.slice(0, 14).join(" ");
  let bestLen = -1;
  let match: OpeningMatch | null = null;
  for (const [prefix, eco, name] of OPENINGS) {
    if ((line === prefix || line.startsWith(prefix + " ")) && prefix.length > bestLen) {
      bestLen = prefix.length;
      match = { eco, name };
    }
  }
  return match;
}
