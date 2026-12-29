#!/bin/sh
# Runs the programs under test again and recounts, with separate code, the cited numbers that audit.py checks for arithmetic only.
# Usage: [BUILD=dir] recount.sh. Needs scripts/setup.sh core. About five minutes.
set -eu
cd "$(dirname "$0")/.."
export BUILD="${BUILD:-$PWD/build}"; export DUMP="$BUILD/raw" YAML="$BUILD/npm/node_modules/js-yaml/dist/js-yaml.mjs"
mkdir -p "$DUMP/out"
for jobs in "blocks weights" "routes literals languages" real documents; do node scripts/raw_answers.mjs $jobs & done; wait
OUT="$DUMP/out" node experiments/exp01.mjs > /dev/null; OUT="$DUMP/out" node experiments/exp18.mjs > /dev/null
"$BUILD/bin/oracle-main" bench 3 10000 > "$DUMP/bench.jsonl"
python3 scripts/recount.py
