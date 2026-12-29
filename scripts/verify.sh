#!/bin/sh
# Checks the repository against its recorded results, without building anything: about a minute.
# Usage: verify.sh. PYTHON may name an interpreter with requirements.txt installed. Needs Node.js for the generators.
set -eu
cd "$(dirname "$0")/.."
python=${PYTHON:-python3}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
[ ! -f SHA256SUMS ] || shasum -a 256 -c --status SHA256SUMS
# Every number, table and language edition follows from the results.
cp report/numbers.json README.md report/report.*.md "$tmp/"
"$python" scripts/cite_numbers.py
"$python" scripts/report.py --no-pdf
cmp report/numbers.json "$tmp/numbers.json"
cmp README.md "$tmp/README.md"
for l in en zh-CN zh-TW; do cmp "report/report.$l.md" "$tmp/report.$l.md"; done
# Independent checks, side by side.
check() { n=$1; shift; { "$@" >"$tmp/$n.log" 2>&1; echo $? >"$tmp/$n.exit"; } & }
check datasets node scripts/datasets.mjs --check
check audit "$python" scripts/audit.py
check audit_tables "$python" scripts/audit_tables.py
check tests node --test tests/*.test.mjs
check python_tests "$python" -m unittest discover -s tests -p '*_test.py'
wait
failed=0
for n in datasets audit audit_tables tests python_tests; do
  [ "$(cat "$tmp/$n.exit")" = 0 ] || { echo "FAILED: $n"; cat "$tmp/$n.log"; failed=1; }
done
[ $failed = 0 ] || exit 1
cat "$tmp/datasets.log"; grep "recounted from raw rows" "$tmp/audit.log"; cat "$tmp/audit_tables.log"
echo "all checks passed"
