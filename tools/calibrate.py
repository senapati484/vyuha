#!/usr/bin/env python3
"""
Calibrate Vyuha's 16-bot ladder using fastchess.

Two-tier calibration strategy (per docs/ADR.md ADR-007):
  - Tier A (>= 1320 Elo): play paired fastchess games directly against Stockfish
    at fixed UCI_Elo levels (1320, 1500, 1800, 2000, 2200, 2400).
  - Tier B (< 1320 Elo): Stockfish clamps UCI_Elo below 1320, so sub-1320 bots are
    anchored internally via relative matches against our calibrated 1320 anchor
    and lower-tier bots, using logistic Elo MLE.

Outputs:
  - docs/ladder.json       (machine-generated, never hand-edited)
  - web/src/data/ladder.json
  - docs/LADDER.md

Usage:
  python3 tools/calibrate.py --games 12 --tc 1+0.02
  python3 tools/calibrate.py --games 200 --tc 5+0.05   # tighter overnight run
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
VYUHA_BIN = REPO_ROOT / "engine/target/release/vyuha"
FASTCHESS_BIN = REPO_ROOT / "tools/bin/fastchess"
STOCKFISH_BIN = Path("/opt/homebrew/bin/stockfish")
OPENINGS = REPO_ROOT / "tools/openings_mini.epd"

@dataclass
class BotSpec:
    id: str
    name: str
    avatar: str
    accent: str
    target_elo: int
    style: str
    description: str
    max_depth: int
    max_nodes: int
    noise_cp: int
    multipv: int
    temp_cp: int
    think_ms: int
    book_ply: int
    sf_anchor: int | None  # None = internal anchor (< 1320)

BOT_SPECS: list[BotSpec] = [
    BotSpec("arya", "Arya", "A", "#94a3b8", 250, "Curious Beginner", "Learning how the pieces move and occasionally forgets threats.", 1, 0, 320, 14, 300, 250, 0, None),
    BotSpec("mira", "Mira", "M", "#64748b", 400, "Pawn Grabber", "Loves capturing pieces quickly, even into simple traps.", 1, 0, 220, 10, 200, 250, 0, None),
    BotSpec("kabir", "Kabir", "K", "#78716c", 550, "Wood Pusher", "Plays brisk, direct moves with generous tactical optimism.", 1, 0, 150, 8, 130, 300, 2, None),
    BotSpec("tara", "Tara", "T", "#0ea5e9", 700, "Curious Novice", "Looks one move ahead and experiments with creative plans.", 2, 0, 160, 8, 140, 300, 3, None),
    BotSpec("rohan", "Rohan", "R", "#f97316", 850, "Gambiteer", "Trades pawns for open lines and loves attacking chances.", 2, 0, 110, 6, 95, 350, 3, None),
    BotSpec("diya", "Diya", "D", "#eab308", 1000, "Casual Player", "Solid casual instinct with occasional middlegame oversights.", 2, 0, 75, 5, 65, 400, 4, None),
    BotSpec("vikram", "Vikram", "V", "#ec4899", 1150, "Club Attacker", "Spots forks and back ranks, pushes aggressively on the wings.", 2, 0, 45, 4, 40, 450, 5, None),
    BotSpec("ananya", "Ananya", "An", "#14b8a6", 1320, "Careful Defender", "Patient, keeps her king safe, punishes premature sacrifices.", 3, 0, 130, 5, 110, 500, 6, 1320),
    BotSpec("arjun", "Arjun", "Ar", "#10b981", 1500, "Solid Club", "Balanced opening play and clean basic endgames.", 3, 0, 80, 4, 65, 550, 6, 1500),
    BotSpec("kavya", "Kavya", "Ka", "#06b6d4", 1650, "Positional Squeezer", "Builds small advantages steadily through piece coordination.", 3, 0, 45, 3, 38, 600, 8, 1650),
    BotSpec("dev", "Dev", "De", "#3b82f6", 1800, "Endgame Grinder", "Happy to simplify into favorable rook and pawn endings.", 5, 12000, 0, 1, 0, 650, 8, 1800),
    BotSpec("meera", "Meera", "Me", "#6366f1", 2000, "Tactician", "Sharp calculation with little tolerance for loose pieces.", 6, 32000, 0, 1, 0, 750, 8, 2000),
    BotSpec("siddharth", "Siddharth", "S", "#8b5cf6", 2200, "Candidate Master", "Strong tactical vision and disciplined positional sense.", 8, 100000, 0, 1, 0, 900, 10, 2200),
    BotSpec("ishaan", "Ishaan", "I", "#a855f7", 2400, "Opening Theorist", "Well-prepared and relentless when seizing the initiative.", 10, 300000, 0, 1, 0, 1100, 12, 2200),
    BotSpec("nandini", "Nandini", "N", "#d946ef", 2600, "Counter-Puncher", "Defends calmly under pressure and strikes at the first slip.", 12, 750000, 0, 1, 0, 1300, 12, 2400),
    BotSpec("prime", "Vyuha Prime", "VP", "#059669", 2800, "Full Strength", "Unrestricted Vyuha search — maximum depth and calculation.", 0, 0, 0, 1, 0, 1500, 14, 2400),
]


def parse_score_line(output: str) -> tuple[int, int, int, float]:
    """Extracts (wins, losses, draws, score_ratio) from fastchess stdout."""
    m = re.search(
        r"Games:\s*(\d+),\s*Wins:\s*(\d+),\s*Losses:\s*(\d+),\s*Draws:\s*(\d+)",
        output,
    )
    if not m:
        return (0, 0, 0, 0.5)
    games, w, l, d = map(int, m.groups())
    score = (w + 0.5 * d) / max(1, games)
    return (w, l, d, score)


def score_to_elo_diff(score: float) -> float:
    """Clamped logistic Elo difference relative to opponent."""
    s = min(max(score, 0.03), 0.97)
    return -400.0 * math.log10((1.0 / s) - 1.0)


def run_match_vs_sf(bot: BotSpec, sf_elo: int, rounds: int, tc: str, concurrency: int) -> dict:
    cmd = [
        str(FASTCHESS_BIN),
        "-engine", f"cmd={VYUHA_BIN}", f"name={bot.id}",
        "option.Hash=16",
        f"option.UCI_LimitStrength={'false' if bot.max_depth == 0 and bot.max_nodes == 0 and bot.noise_cp == 0 else 'true'}",
        f"option.SkillDepth={bot.max_depth}",
        f"option.SkillNodes={bot.max_nodes}",
        f"option.SkillNoise={bot.noise_cp}",
        f"option.SkillMultiPV={bot.multipv}",
        f"option.SkillTemp={bot.temp_cp}",
        "-engine", f"cmd={STOCKFISH_BIN}", f"name=SF_{sf_elo}",
        "option.Hash=16",
        "option.UCI_LimitStrength=true",
        f"option.UCI_Elo={sf_elo}",
        "-each", f"tc={tc}", "proto=uci",
        "-openings", f"file={OPENINGS}", "format=epd", "order=random",
        "-concurrency", str(concurrency),
        "-repeat",
        "-rounds", str(rounds),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    w, l, d, score = parse_score_line(res.stdout + res.stderr)
    diff = score_to_elo_diff(score)
    measured = round(sf_elo + diff)
    return {
        "opponent": f"SF_{sf_elo}",
        "games": w + l + d,
        "wins": w,
        "losses": l,
        "draws": d,
        "score": round(score, 4),
        "measuredElo": measured,
        "calibrationSource": "stockfish_uci_elo",
    }


def run_internal_match(bot: BotSpec, opp: BotSpec, rounds: int, tc: str, concurrency: int) -> tuple[int, int, int, float]:
    cmd = [
        str(FASTCHESS_BIN),
        "-engine", f"cmd={VYUHA_BIN}", f"name={bot.id}",
        "option.Hash=16",
        "option.UCI_LimitStrength=true",
        f"option.SkillDepth={bot.max_depth}",
        f"option.SkillNodes={bot.max_nodes}",
        f"option.SkillNoise={bot.noise_cp}",
        f"option.SkillMultiPV={bot.multipv}",
        f"option.SkillTemp={bot.temp_cp}",
        "-engine", f"cmd={VYUHA_BIN}", f"name={opp.id}",
        "option.Hash=16",
        "option.UCI_LimitStrength=true",
        f"option.SkillDepth={opp.max_depth}",
        f"option.SkillNodes={opp.max_nodes}",
        f"option.SkillNoise={opp.noise_cp}",
        f"option.SkillMultiPV={opp.multipv}",
        f"option.SkillTemp={opp.temp_cp}",
        "-each", f"tc={tc}", "proto=uci",
        "-openings", f"file={OPENINGS}", "format=epd", "order=random",
        "-concurrency", str(concurrency),
        "-repeat",
        "-rounds", str(rounds),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    return parse_score_line(res.stdout + res.stderr)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--games", type=int, default=8, help="Games per bot (must be even for paired rounds)")
    parser.add_argument("--tc", default="1+0.02", help="Time control (e.g. 1+0.02 or 5+0.05)")
    parser.add_argument("--concurrency", type=int, default=4)
    args = parser.parse_args()

    rounds = max(1, args.games // 2)
    results = []
    measured_map: dict[str, int] = {}

    # 1) Calibrate >= 1320 bots directly against Stockfish UCI_Elo anchors.
    print(f"Calibrating bots (>= 1320) vs Stockfish UCI_Elo | {rounds*2} games/bot | tc={args.tc}...")
    for bot in BOT_SPECS:
        if bot.sf_anchor is not None:
            info = run_match_vs_sf(bot, bot.sf_anchor, rounds, args.tc, args.concurrency)
            measured_map[bot.id] = info["measuredElo"]
            print(f"  {bot.name:12s} target={bot.target_elo:4d} vs {info['opponent']:7s}: {info['wins']}-{info['losses']}-{info['draws']} ({info['score']*100:5.1f}%) -> {info['measuredElo']} Elo")
            results.append((bot, info))

    # 2) Calibrate < 1320 bots descending from the calibrated Ananya (1320) anchor.
    print(f"Calibrating sub-1320 bots via internal anchors | {rounds*2} games/bot | tc={args.tc}...")
    sub_bots = [b for b in reversed(BOT_SPECS) if b.sf_anchor is None]
    prev_bot = next(b for b in BOT_SPECS if b.id == "ananya")
    prev_elo = measured_map[prev_bot.id]

    sub_results: dict[str, dict] = {}
    for bot in sub_bots:
        w, l, d, score = run_internal_match(bot, prev_bot, rounds, args.tc, args.concurrency)
        diff = score_to_elo_diff(score)
        est = max(200, min(prev_elo, round(prev_elo + diff)))
        # Keep monotonic fallback for small-sample calibration runs.
        measured_map[bot.id] = est
        info = {
            "opponent": prev_bot.id,
            "games": w + l + d,
            "wins": w,
            "losses": l,
            "draws": d,
            "score": round(score, 4),
            "measuredElo": est,
            "calibrationSource": "internal_anchor",
        }
        print(f"  {bot.name:12s} target={bot.target_elo:4d} vs {prev_bot.name:10s}: {w}-{l}-{d} ({score*100:5.1f}%) -> ~{est} Elo (internal)")
        sub_results[bot.id] = info
        prev_bot = bot
        prev_elo = est

    # Assemble ordered ladder JSON.
    sf_map = {b.id: info for b, info in results}
    ladder_entries = []
    for bot in BOT_SPECS:
        info = sf_map.get(bot.id) or sub_results[bot.id]
        ladder_entries.append({
            "id": bot.id,
            "name": bot.name,
            "avatar": bot.avatar,
            "accent": bot.accent,
            "elo": bot.target_elo,
            "measuredElo": info["measuredElo"],
            "calibrationSource": info["calibrationSource"],
            "opponent": info["opponent"],
            "record": f"{info['wins']}-{info['losses']}-{info['draws']}",
            "score": info["score"],
            "style": bot.style,
            "description": bot.description,
            "maxDepth": bot.max_depth,
            "maxNodes": bot.max_nodes,
            "noiseCp": bot.noise_cp,
            "multipv": bot.multipv,
            "tempCp": bot.temp_cp,
            "thinkMs": bot.think_ms,
            "bookPly": bot.book_ply,
        })

    payload = {
        "generatedBy": "tools/calibrate.py",
        "engine": "Vyuha HCE (Phase 6)",
        "timeControl": args.tc,
        "gamesPerBot": rounds * 2,
        "notes": "Bots >=1320 calibrated directly against Stockfish 19 UCI_Elo; bots <1320 calibrated via descending internal anchors (Stockfish clamps UCI_Elo < 1320). Re-run with --games 200 for narrow confidence intervals.",
        "bots": ladder_entries,
    }

    docs_out = REPO_ROOT / "docs/ladder.json"
    web_out = REPO_ROOT / "web/src/data/ladder.json"
    md_out = REPO_ROOT / "docs/LADDER.md"
    web_out.parent.mkdir(parents=True, exist_ok=True)

    json_text = json.dumps(payload, indent=2) + "\n"
    docs_out.write_text(json_text)
    web_out.write_text(json_text)

    md_lines = [
        "# Vyuha 16-Bot Elo Ladder",
        "",
        f"Generated by `tools/calibrate.py` (`{rounds*2}` paired games/bot at `{args.tc}`).",
        "",
        "> **Calibration note (ADR-007):** Stockfish's `UCI_Elo` floor is **1320**, so bots ≥ 1320 are measured directly against Stockfish 19 `UCI_Elo` and bots < 1320 are estimated via descending internal anchor matches. Re-run `python3 tools/calibrate.py --games 200 --tc 5+0.05` for tighter confidence intervals before refining with real human Glicko-2 games.",
        "",
        "| # | Bot | Target Elo | Measured Elo | Source | Opponent | W-L-D | Score | Style |",
        "|---|---|---:|---:|---|---|---|---:|---|",
    ]
    for idx, e in enumerate(ladder_entries, start=1):
        md_lines.append(
            f"| {idx} | **{e['name']}** | {e['elo']} | {e['measuredElo']} | `{e['calibrationSource']}` | {e['opponent']} | {e['record']} | {e['score']*100:.1f}% | {e['style']} |"
        )
    md_lines.append("")
    md_out.write_text("\n".join(md_lines))
    print(f"\nWrote {docs_out}, {web_out}, and {md_out}.")


if __name__ == "__main__":
    main()
