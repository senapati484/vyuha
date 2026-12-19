#!/usr/bin/env bash
# Play a gauntlet match between Vyuha and Stockfish at fixed UCI_Elo levels (1320+).
#
# Usage:
#   ./tools/gauntlet.sh [vyuha_binary] [sf_elo] [rounds]
#
# Defaults:
#   vyuha_binary = engine/target/release/vyuha
#   sf_elo       = 1320 (Stockfish's minimum UCI_Elo)
#   rounds       = 20   (40 paired games)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

VYUHA_BIN="${1:-$REPO_ROOT/engine/target/release/vyuha}"
SF_ELO="${2:-1320}"
ROUNDS="${3:-20}"

FASTCHESS="${FASTCHESS:-$(command -v fastchess || echo "$REPO_ROOT/tools/bin/fastchess")}"
STOCKFISH="${STOCKFISH:-$(command -v stockfish || echo "/opt/homebrew/bin/stockfish")}"
TC="${TC:-10+0.1}"
CONCURRENCY="${CONCURRENCY:-4}"
HASH="${HASH:-16}"
BOOK="${BOOK:-$REPO_ROOT/tools/openings_mini.epd}"
PGN_OUT="${PGN_OUT:-$REPO_ROOT/tools/results/gauntlet_sf${SF_ELO}.pgn}"

if [[ ! -x "$FASTCHESS" ]]; then
  echo "ERROR: fastchess not found at $FASTCHESS" >&2
  exit 1
fi
if [[ ! -x "$STOCKFISH" ]]; then
  echo "ERROR: stockfish not found at $STOCKFISH" >&2
  exit 1
fi
if [[ ! -x "$VYUHA_BIN" ]]; then
  echo "ERROR: Vyuha binary not found at $VYUHA_BIN" >&2
  exit 1
fi

mkdir -p "$(dirname "$PGN_OUT")"

echo "Running Gauntlet: Vyuha vs Stockfish (UCI_Elo=$SF_ELO) | tc=$TC | rounds=$ROUNDS (x2 games)"
"$FASTCHESS" \
  -engine cmd="$VYUHA_BIN" name=Vyuha "option.Hash=$HASH" \
  -engine cmd="$STOCKFISH" name="SF_${SF_ELO}" "option.Hash=$HASH" option.UCI_LimitStrength=true "option.UCI_Elo=$SF_ELO" \
  -each "tc=$TC" proto=uci \
  -openings "file=$BOOK" format=epd order=random \
  -concurrency "$CONCURRENCY" \
  -repeat \
  -rounds "$ROUNDS" \
  -pgnout "file=$PGN_OUT"
