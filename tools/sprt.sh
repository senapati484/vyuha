#!/usr/bin/env bash
# Run a Sequential Probability Ratio Test (SPRT) between two Vyuha binaries using fastchess.
#
# Usage:
#   ./tools/sprt.sh <dev_binary> <base_binary>
#
# Tunable environment variables:
#   TC="10+0.1"              Time control (default: 10+0.1)
#   CONCURRENCY=4            Parallel games (default: 4 — safe for fanless 8GB M2 Air)
#   HASH=16                  TT Hash MB per engine (default: 16)
#   BOOK=tools/openings_mini.epd
#   ELO0=0                   Null hypothesis Elo gain
#   ELO1=5                   Alternative hypothesis Elo gain
#   ALPHA=0.05               False positive rate
#   BETA=0.05                False negative rate
#   ROUNDS=200               Number of paired rounds (400 games max)
#   PGN_OUT=tools/results/sprt.pgn

set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <dev_binary> <base_binary>" >&2
  exit 1
fi

DEV_BIN="$1"
BASE_BIN="$2"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

FASTCHESS="${FASTCHESS:-$(command -v fastchess || echo "$REPO_ROOT/tools/bin/fastchess")}"
if [[ ! -x "$FASTCHESS" ]]; then
  echo "ERROR: fastchess binary not found at $FASTCHESS" >&2
  exit 1
fi

TC="${TC:-10+0.1}"
CONCURRENCY="${CONCURRENCY:-4}"
HASH="${HASH:-16}"
BOOK="${BOOK:-$REPO_ROOT/tools/openings_mini.epd}"
ELO0="${ELO0:-0}"
ELO1="${ELO1:-5}"
ALPHA="${ALPHA:-0.05}"
BETA="${BETA:-0.05}"
ROUNDS="${ROUNDS:-200}"
PGN_OUT="${PGN_OUT:-$REPO_ROOT/tools/results/sprt.pgn}"

mkdir -p "$(dirname "$PGN_OUT")"

echo "Running SPRT: Dev=$DEV_BIN vs Base=$BASE_BIN | tc=$TC | concurrency=$CONCURRENCY | sprt=[$ELO0,$ELO1]"
"$FASTCHESS" \
  -engine cmd="$DEV_BIN" name=Vyuha_Dev "option.Hash=$HASH" \
  -engine cmd="$BASE_BIN" name=Vyuha_Base "option.Hash=$HASH" \
  -each "tc=$TC" proto=uci \
  -openings "file=$BOOK" format=epd order=random \
  -sprt "elo0=$ELO0" "elo1=$ELO1" "alpha=$ALPHA" "beta=$BETA" model=normalized \
  -concurrency "$CONCURRENCY" \
  -repeat \
  -rounds "$ROUNDS" \
  -pgnout "file=$PGN_OUT" \
  -recover
