#!/bin/sh
# EXP-13: Builder specs in Chromium. Parsing and compiling use the project's own Go server; the app
# shell, the login and the Router's active configuration are fixtures of the specs.
# Usage: exp13.sh NAME TREE PORT REPEAT SPEC... ; EXTRA names a tree whose copy of the specs is used.
set -eu
cd "$(dirname "$0")/.."
root=$PWD; build=${BUILD:-$root/build}; out=${OUT:-$root/results}/exp13; mkdir -p "$out"
name=$1 tree=$build/$2/dashboard/frontend port=$3 repeat=$4; shift 4
[ -z "${EXTRA:-}" ] || for s in "$@"; do cp "$build/$EXTRA/dashboard/frontend/e2e/$s" "$tree/e2e/$s"; done
config=$tree/playwright.study-$port.config.ts
cat > "$config" <<P
import base from './playwright.config'
// The repository's configuration on a port of its own, never reusing a server that already runs.
export default { ...base, retries: 0, timeout: 120_000, use: { ...base.use, baseURL: 'http://localhost:$port' },
  webServer: { ...base.webServer, command: 'npm run dev -- --port $port --strictPort', url: 'http://localhost:$port', reuseExistingServer: false, timeout: 300_000 } }
P
export DASHBOARD_TEST_DSL_SERVER="$build/bin/dslserver"
(cd "$tree" && PLAYWRIGHT_JSON_OUTPUT_NAME="$build/pw-$name.json" npx playwright test --config="$config" --workers=2 --repeat-each="$repeat" --reporter=json $(for s in "$@"; do echo "e2e/$s"; done)) > "$build/pw-$name.log" 2>&1 || true
rm -rf "$config" "$tree/test-results" # what Playwright leaves would change the file counts of EXP-17
python3 -I - "$build/pw-$name.json" "$out/$name.json" "$name" "$repeat" <<'P'
import collections, json, re, sys
src, out, name, repeat = sys.argv[1:]
data, tests = json.load(open(src)), collections.defaultdict(list)
def walk(suite, file):
    for s in suite.get("specs", []):
        for t in s["tests"]:
            for r in t["results"]:
                error = re.sub(r"\x1b\[[0-9;]*m", "", (r.get("error") or {}).get("message", "")).split("\n")[0][:160]
                tests[f"{file} > {s['title']}"].append(r["status"] if r["status"] == "passed" else f"{r['status']}: {error}")
    for s in suite.get("suites", []): walk(s, file)
for s in data["suites"]: walk(s, s["file"])
summary = {"name": name, "repeat": int(repeat), "tests": len(tests), "runs": sum(map(len, tests.values())),
           "passedRuns": sum(r == "passed" for v in tests.values() for r in v), "results": {k: dict(collections.Counter(v)) for k, v in sorted(tests.items())}}
json.dump(summary, open(out, "w"), indent=1, ensure_ascii=False)
print({k: v for k, v in summary.items() if k != "results"}, [e["message"][:200] for e in data.get("errors", [])])
P
