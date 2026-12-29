#!/bin/sh
# EXP-17: one check of one tree. Usage: suites.sh main|int unit|types|lint|format|build|go
# main is upstream main; int is main with #9178 merged in. scripts/setup.sh makes both trees.
set -u
cd "$(dirname "$0")/.."
root=$PWD; build=${BUILD:-$root/build}; out=${OUT:-$root/results}/exp17; mkdir -p "$out"
log=$build/suite-$1-$2.log; start=$(date +%s)
cd "$build/full/$1/dashboard/frontend" || exit 1
case $2 in
  unit) npx vitest run src --reporter=json --outputFile="$build/suite-$1-unit.json" ;;
  types) npx tsc --noEmit ;;
  lint) npx eslint . ;;
  format) npx prettier --check . --ignore-unknown ;;
  build) npx vite build && node scripts/bundle-report.mjs dist --check ;;
  go) cd ../../src/semantic-router && GOTOOLCHAIN=${GOTOOLCHAIN:-go1.25.14} go test -count=1 -json ./pkg/dsl/... ./pkg/config/... ;;
esac > "$log" 2>&1
status=$?
python3 -I - "$1" "$2" "$status" "$(( $(date +%s) - start ))" "$log" "$build/suite-$1-unit.json" "$out/$1-$2.json" <<'P'
import json, re, subprocess, sys
tree, check, status, seconds, log, unit, out = sys.argv[1:]
r = {"tree": tree, "check": check, "exit": int(status), "seconds": int(seconds)}
names = {}
if check == "unit":
    for f in json.load(open(unit))["testResults"]:
        for t in f["assertionResults"]: names[f["name"].split("/frontend/")[1] + " > " + t["fullName"]] = t["status"]
if check == "go":
    for line in open(log):
        try: e = json.loads(line)
        except ValueError: continue
        if e.get("Test") and e["Action"] in ("pass", "fail", "skip"): names[e["Package"].split("/semantic-router/")[-1] + " > " + e["Test"]] = {"pass": "passed", "fail": "failed", "skip": "skipped"}[e["Action"]]
if check == "build":
    text = open(log).read(); over = re.search(r"first load ([\d.]+) KB gzipped > ([\d.]+) KB", text)
    r["built"] = "built in" in text
    if over: r["firstLoadGzipKB"], r["budgetKB"] = map(float, over.groups())
if check == "format": r["files"] = sorted(l[7:].strip() for l in open(log) if l.startswith("[warn] ") and "Code style" not in l)
if names:
    r["passed"] = sum(v == "passed" for v in names.values()); r["total"] = len(names)
    r["notPassed"] = sorted(f"{v}: {k}" for k, v in names.items() if v != "passed")
failed = [k for k, v in names.items() if v == "failed"]
if check == "unit" and failed:  # the files with failures again, without the load of the others
    files = sorted({k.split(" > ")[0] for k in failed})
    subprocess.run(["npx", "vitest", "run", *files, "--no-file-parallelism", "--reporter=json", f"--outputFile={unit}.again"], capture_output=True)
    again = {f["name"].split("/frontend/")[1] + " > " + t["fullName"]: t["status"] for f in json.load(open(unit + ".again"))["testResults"] for t in f["assertionResults"]}
    r["rerunAlone"] = {k: again.get(k, "missing") for k in sorted(failed)}
    r["rerunFiles"] = {"passed": sum(v == "passed" for v in again.values()), "total": len(again)}
json.dump(r, open(out, "w"), indent=1, ensure_ascii=False)
print({k: v if k not in ("notPassed", "files") else v[:5] for k, v in r.items()})
P
