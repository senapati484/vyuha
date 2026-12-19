// Pure client-side tactical overlay calculations (Square Control Heatmap + Hover Threat/Defense Arrows).
// Zero external dependencies; computed purely from piece placement FEN in <0.1ms.

import type { PieceCode } from "@/components/pieces";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export interface SquareControl {
  white: number;
  black: number;
  whiteAttackers: string[];
  blackAttackers: string[];
}

export interface ThreatArrow {
  from: string;
  to: string;
  kind: "attack" | "defend" | "threat";
}

function sqName(file: number, rank: number): string {
  return `${FILES[file]}${rank + 1}`;
}

function buildGrid(fen: string): Array<Array<PieceCode | null>> {
  const grid: Array<Array<PieceCode | null>> = Array.from({ length: 8 }, () =>
    Array<PieceCode | null>(8).fill(null)
  );
  const placement = fen.split(" ")[0];
  const ranks = placement.split("/");
  for (let r = 0; r < 8; r++) {
    const rankIdx = 7 - r;
    let f = 0;
    for (const ch of ranks[r] ?? "") {
      if (ch >= "1" && ch <= "8") {
        f += parseInt(ch, 10);
      } else {
        const isWhite = ch === ch.toUpperCase();
        grid[rankIdx][f] = `${isWhite ? "w" : "b"}${ch.toLowerCase()}` as PieceCode;
        f += 1;
      }
    }
  }
  return grid;
}

function attackedSquaresFrom(
  grid: Array<Array<PieceCode | null>>,
  file: number,
  rank: number,
  code: PieceCode
): Array<{ f: number; r: number }> {
  const color = code[0];
  const kind = code[1];
  const out: Array<{ f: number; r: number }> = [];

  const pushIfInside = (f: number, r: number) => {
    if (f >= 0 && f < 8 && r >= 0 && r < 8) out.push({ f, r });
  };

  const slide = (dirs: Array<[number, number]>) => {
    for (const [df, dr] of dirs) {
      let cf = file + df;
      let cr = rank + dr;
      while (cf >= 0 && cf < 8 && cr >= 0 && cr < 8) {
        out.push({ f: cf, r: cr });
        if (grid[cr][cf] !== null) break;
        cf += df;
        cr += dr;
      }
    }
  };

  switch (kind) {
    case "p": {
      const dr = color === "w" ? 1 : -1;
      pushIfInside(file - 1, rank + dr);
      pushIfInside(file + 1, rank + dr);
      break;
    }
    case "n":
      for (const [df, dr] of [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ] as Array<[number, number]>) {
        pushIfInside(file + df, rank + dr);
      }
      break;
    case "b":
      slide([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
      break;
    case "r":
      slide([[-1, 0], [1, 0], [0, -1], [0, 1]]);
      break;
    case "q":
      slide([
        [-1, -1], [-1, 1], [1, -1], [1, 1],
        [-1, 0], [1, 0], [0, -1], [0, 1],
      ]);
      break;
    case "k":
      for (const df of [-1, 0, 1]) {
        for (const dr of [-1, 0, 1]) {
          if (df !== 0 || dr !== 0) pushIfInside(file + df, rank + dr);
        }
      }
      break;
  }

  return out;
}

function shortPieceLabel(code: PieceCode, sq: string): string {
  const letter = code[1] === "p" ? "" : code[1].toUpperCase();
  return `${letter}${sq}`;
}

/** Computes White vs. Black attack/defense control counts for all 64 squares. */
export function computeControlMap(fen: string): Map<string, SquareControl> {
  const grid = buildGrid(fen);
  const map = new Map<string, SquareControl>();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      map.set(sqName(f, r), {
        white: 0,
        black: 0,
        whiteAttackers: [],
        blackAttackers: [],
      });
    }
  }

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const code = grid[r][f];
      if (!code) continue;
      const fromSq = sqName(f, r);
      const label = shortPieceLabel(code, fromSq);
      const targets = attackedSquaresFrom(grid, f, r, code);
      for (const t of targets) {
        const entry = map.get(sqName(t.f, t.r));
        if (!entry) continue;
        if (code[0] === "w") {
          entry.white += 1;
          entry.whiteAttackers.push(label);
        } else {
          entry.black += 1;
          entry.blackAttackers.push(label);
        }
      }
    }
  }

  return map;
}

/** Computes outgoing attack/defense arrows and incoming threats for a hovered square. */
export function computeHoverVectors(fen: string, hoverSq: string): ThreatArrow[] {
  if (!hoverSq || hoverSq.length !== 2) return [];
  const f = hoverSq.charCodeAt(0) - 97;
  const r = parseInt(hoverSq[1], 10) - 1;
  if (f < 0 || f > 7 || r < 0 || r > 7) return [];

  const grid = buildGrid(fen);
  const hovered = grid[r][f];
  if (!hovered) return [];

  const myColor = hovered[0];
  const arrows: ThreatArrow[] = [];

  // Outgoing: enemy pieces I attack ("attack") + friendly pieces I defend ("defend").
  for (const t of attackedSquaresFrom(grid, f, r, hovered)) {
    const occ = grid[t.r][t.f];
    if (!occ) continue;
    arrows.push({
      from: hoverSq,
      to: sqName(t.f, t.r),
      kind: occ[0] === myColor ? "defend" : "attack",
    });
  }

  // Incoming: enemy pieces currently attacking me ("threat").
  for (let rr = 0; rr < 8; rr++) {
    for (let ff = 0; ff < 8; ff++) {
      const occ = grid[rr][ff];
      if (!occ || occ[0] === myColor) continue;
      const hits = attackedSquaresFrom(grid, ff, rr, occ);
      if (hits.some((h) => h.f === f && h.r === r)) {
        arrows.push({
          from: sqName(ff, rr),
          to: hoverSq,
          kind: "threat",
        });
      }
    }
  }

  return arrows;
}
