#!/bin/sh
# Runs the experiments again. Usage: [BUILD=dir] [OUT=dir] run_all.sh core|full
#   core  EXP-01 to EXP-12, EXP-14, EXP-18 and the causes check. Needs scripts/setup.sh core
#   full  EXP-13, EXP-15 and EXP-17. Needs scripts/setup.sh full, and Chromium for Playwright
# OUT (default results/) receives the results. With OUT elsewhere, compare: diff -r results "$OUT".
# EXP-16 measures time and memory and has a script of its own, exp16.sh.
set -eu
cd "$(dirname "$0")/.."
export BUILD="${BUILD:-$PWD/build}" OUT="${OUT:-$PWD/results}"
mkdir -p "$OUT" "$BUILD/log"
run() { n=$1; shift; "$@" > "$BUILD/log/$n.log" 2>&1 && echo "$n done" || { echo "$n FAILED, see $BUILD/log/$n.log" >&2; echo "$n" >> "$BUILD/log/failed"; }; }
: > "$BUILD/log/failed"
case ${1:-} in
  core)
    run exp01 node experiments/exp01.mjs
    for f in A B C D; do run "exp01-$f" sh scripts/own-tests.sh $f; done
    run exp02 node experiments/exp02.mjs
    run exp03 node experiments/exp03.mjs
    for s in "before D" "before B" "after B"; do run "exp04-$s" node experiments/exp04.mjs "$s" & done; wait
    for n in 05 06 07 08 10; do run "exp$n" node experiments/exp$n.mjs; done
    run causes node experiments/causes.mjs
    for s in "before A" "after A" main; do run "exp09-$s" node experiments/exp09.mjs "$s" & done; wait
    for s in "before all" "before B" "after B"; do run "exp09-$s" node experiments/exp09.mjs "$s" & done; wait
    for s in 11001 11002 11003 11004 11005; do run "exp11-$s" node experiments/exp11.mjs $s; done
    run exp11-reduce node experiments/exp11-reduce.mjs
    run exp12 node experiments/exp12.mjs
    for a in "without A" "with A"; do run "exp14-$a" node experiments/exp14.mjs "$a" & done; wait
    run exp18 node experiments/exp18.mjs ;;
  full)
    # EXP-17 comes first: EXP-13 copies specs into the trees.
    for t in main int; do for c in types lint format build unit go; do run "exp17-$t-$c" sh scripts/suites.sh $t $c; done; done
    C=builder-braces-in-strings.spec.ts D=builder-route-preview.spec.ts B=builder-route-model-options.spec.ts
    run exp13-int sh experiments/exp13.sh int full/int 3101 10 $C $D $B
    run exp13-main env EXTRA=full/int sh experiments/exp13.sh main-with-9178-specs full/main 3102 2 $C $D $B
    run exp13-none env EXTRA=full/int sh experiments/exp13.sh none-with-all-specs full/none 3103 2 $C $D $B
    run exp15 node experiments/exp15.mjs
    run exp15-go node experiments/exp15-go.mjs ;;
  *) sed -n 2,7p "$0"; exit 2 ;;
esac
[ ! -s "$BUILD/log/failed" ] || exit 1
