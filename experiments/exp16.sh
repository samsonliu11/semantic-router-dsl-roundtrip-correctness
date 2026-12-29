#!/bin/sh
# EXP-16. Usage: [BUILD=dir] [OUT=dir] exp16.sh memory|time
#   memory  allocations; they do not depend on the load of the machine
#   time    run times. Waits until the one-minute load is below MAXLOAD (default 5), for at most WAIT seconds
#           (default 0). If the machine stays busy, nothing is measured and the exit code is 75.
set -eu
cd "$(dirname "$0")/.."
B=${BUILD:-$PWD/build}; export BUILD="$B"; out=${OUT:-results}/exp16; mkdir -p $out/go $out/memory
load() { uptime | sed 's/.*load average[s]*: *//; s/[, ].*//'; }
busy() { [ "$(echo "$(load) > ${MAXLOAD:-5}" | bc)" = 1 ]; }
summary() { # operation x size of `oracle bench`, from standard input
  python3 -c '
import collections, json, sys
by = collections.defaultdict(list)
for r in map(json.loads, sys.stdin):
    by[r["op"], r["models"]].append(r)
q = lambda v, k, p: sorted(r[k] for r in v)[min(len(v) - 1, int(p * len(v)))]
s = collections.defaultdict(dict)
for (op, n), v in by.items():
    s[op][n] = {"bytes": q(v, "bytes", .5), "allocs": q(v, "allocs", .5)}
    if sys.argv[1] == "time":
        s[op][n] = {"medianNs": q(v, "ns", .5), "p5": q(v, "ns", .05), "p95": q(v, "ns", .95)}
print(json.dumps({"repetitions": max(map(len, by.values())), "load": float(sys.argv[2]), "summary": s}, indent=1))' "$1" "$2"
}
case ${1:-} in
  memory)
    "$B/bin/oracle-main" bench 5 1 10 100 1000 10000 | summary memory "$(load)" > $out/memory/go.json
    for n in 1 10 100 1000 10000; do for s in before after; do node --expose-gc experiments/exp16.mjs memory $s $n; done; done |
      python3 -c 'import json, sys; print(json.dumps({"runs": [json.loads(l) for l in sys.stdin]}, indent=1))' > $out/memory/summary.json ;;
  time)
    # 60 repetitions; 15 for 10,000 models in Go, where one takes seconds. A run during which the machine
    # became busy is done again while there is time.
    end=$(($(date +%s) + ${WAIT:-0}))
    while :; do
      while busy && [ "$(date +%s)" -lt $end ]; do sleep 10; done
      if busy; then echo "load $(load): not measured"; exit 75; fi
      node experiments/exp16.mjs time > /dev/null
      now=$(load); { "$B/bin/oracle-main" bench 60 1 10 100 1000; "$B/bin/oracle-main" bench 15 10000; } | gzip -9n > $out/go/times.jsonl.gz
      gunzip -c $out/go/times.jsonl.gz | summary time "$now" > $out/go/summary.json
      echo "load between the halves $now, after both $(load)"
      ! busy && [ "$(echo "$now <= ${MAXLOAD:-5}" | bc)" = 1 ] && exit 0
      [ "$(date +%s)" -lt $end ] || { echo "the machine was busy during the last run" >&2; exit 75; }
    done ;;
  *) sed -n 2,5p "$0"; exit 2 ;;
esac
