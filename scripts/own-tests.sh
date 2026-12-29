#!/bin/sh
# EXP-01, second half: the tests each fix added or changed, run on the sources before and after the fix.
# Usage: own-tests.sh A|B|C|D. Needs scripts/setup.sh. Writes results/exp01/tests-<fix>-<role>.json.
set -eu
cd "$(dirname "$0")/.."
root=$PWD; build=${BUILD:-$root/build}; out=${OUT:-$root/results}/exp01; mkdir -p "$out"
git="git -C $build/sr.git"
case $1 in
  A) before=73c381109 after=ce89e0929 ;;
  B) before=30a3b21f6 after=9f4cf1b89 ;;
  C) before=c256272a8 after=8177d6f3b ;;
  D) before=e2c862c35 after=30a3b21f6 ;;
esac
tests=$($git diff --name-only $before $after -- dashboard/frontend/src src/semantic-router/pkg | grep -E '\.test\.ts$|_test\.go$')
for role in before after; do
  eval "rev=\$$role"
  tree=$build/own/$1-$role
  if [ ! -d "$tree" ]; then
    mkdir -p "$tree"
    if [ "$1" = A ]; then $git archive $rev src/semantic-router config | tar -x -C "$tree"
    else $git archive $rev dashboard/frontend src/semantic-router/pkg/configschema config ':(exclude)dashboard/frontend/public' | tar -x -C "$tree"
      ln -s "$build/nm" "$tree/dashboard/frontend/node_modules"; fi
    # The fix's own tests on both sides, so that only the sources differ.
    $git archive $after $tests | tar -x -C "$tree"
  fi
  if [ "$1" = A ]; then
    names=$(cd "$tree" && grep -hoE '^func Test[A-Za-z0-9_]+' $tests | sed 's/func //' | paste -sd'|' -)
    (cd "$tree/src/semantic-router" && GOTOOLCHAIN=${GOTOOLCHAIN:-go1.25.14} go test -json -count=1 -run "^($names)\$" ./pkg/dsl/... ./pkg/config/) > "$out/A-$role.log" 2>&1 || true
  else
    (cd "$tree/dashboard/frontend" && npx vitest run $(for t in $tests; do echo "${t#dashboard/frontend/}"; done) --reporter=json --outputFile="$out/$1-$role.log") > /dev/null 2>&1 || true
  fi
done
python3 -I - "$1" "$out" "$before" "$after" $tests <<'P'
import json, os, sys
fix, out, before, after, *tests = sys.argv[1:]
result = {"fix": fix, "revisions": {"before": before, "after": after}, "files": tests}
for role in ("before", "after"):
    path = f"{out}/{fix}-{role}.log"
    names = {}
    if fix == "A":
        for line in open(path):
            try: e = json.loads(line)
            except ValueError: continue
            if e.get("Test") and e["Action"] in ("pass", "fail", "skip"): names[e["Test"]] = e["Action"]
        parents = {n.rsplit("/", 1)[0] for n in names if "/" in n}
        names = {n: r for n, r in names.items() if n not in parents} # leaf tests only
    else:
        for f in json.load(open(path))["testResults"]:
            for t in f["assertionResults"]: names[t["fullName"]] = {"passed": "pass", "failed": "fail"}.get(t["status"], t["status"])
    os.remove(path)
    result[role] = {"passed": sum(r == "pass" for r in names.values()), "failed": sorted(n for n, r in names.items() if r == "fail"), "total": len(names)}
json.dump(result, open(f"{out}/tests-{fix}.json", "w"), indent=1, ensure_ascii=False)
print(fix, {r: (result[r]["passed"], len(result[r]["failed"]), result[r]["total"]) for r in ("before", "after")})
P
