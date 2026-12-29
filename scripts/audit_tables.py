"""Check the tables printed in the finished reports, in all three languages, against the raw rows.

Reads the tables back from report/report.*.md by their number and compares each cell that holds a count. Shares no code with
scripts/cite_numbers.py, which filled the tables. Usage: audit_tables.py
"""
import gzip
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

R = Path(__file__).resolve().parent.parent


def rows(name):
    with gzip.open(R / "results" / f"{name}.jsonl.gz", "rt") as f:
        return [json.loads(x) for x in f]


def js(name):
    return json.loads((R / "results" / name).read_text())


def lost(s):
    return sum(x.endswith(":lost") for x in s.split())


want = {}  # table number -> expected cells, None where a cell holds words

want[2] = []
for f in "ABCD":
    t = js(f"exp01/tests-{f}.json")
    want[2].append([None] * 4 + [t["after"]["total"], len(t["before"]["failed"]), len(t["after"]["failed"])])

e = defaultdict(Counter)
for label, _, edit, refused, bad, _, _, kept, gone, altered, unreadable in rows("exp03/cases"):
    if edit == "priority":
        e[label].update(refused=refused, silent=bad and not refused, fine=not bad, lost=gone, altered=altered, unreadable=unreadable, all=kept + gone + altered + unreadable)
want[3] = [[None, None] + [x[k] for k in ("refused", "silent", "fine", "lost", "altered", "unreadable", "all")] for x in e.values()]

want[4], t4 = [], defaultdict(Counter)
for state in ("before-D", "before-B", "after-B"):
    for pop, _, text, ast, _, a, b, *_ in rows(f"exp04/{state}/cases"):
        t4[pop, state].update(n=1, text=text, both=ast is not None, ast=ast is True, a=a == "rejected", b=b == "rejected", la=lost(a), lb=lost(b))
for pop in ("matrix", "compatibility", "grid"):
    want[4] += [[None, None] + [t4[pop, s][k] for k in ("n", "text", "both", "ast", "a", "b", "la", "lb")] for s in ("before-D", "before-B", "after-B")]

n = json.loads((R / "report/numbers.json").read_text())["numbers"]["bl.blocks"]["value"]
c = Counter((r[0], r[4]) for r in rows("exp06/failures"))
want[5] = []
for state in ("before C", "after C", "after B"):
    x = [c[state, k] for k in ("tooShort", "tooLong", "unclosed", "headerNotFound")]
    want[5].append([None, n, n - sum(x), *x])

s = defaultdict(Counter)
for kind, _, before, _, after, six, _ in rows("exp05/values"):
    s[kind].update({"n": 1, f"b{before}": 1, f"a{after}": 1, "six": six})
want[6] = []
for kind in ("historical", "random"):
    x = s[kind]
    want[6] += [[None, None, x["n"], *(x[p + k] for k in ("same", "rejected", "different"))] for p in "ba"]
    want[6].append([None, None, x["n"], x["six"], None, None])

want[7] = []
for side, state in (("backend", "before-A"), ("backend", "after-A"), ("backend", "main"), ("builder", "before-all"), ("builder", "before-B"), ("builder", "after-B")):
    r = rows(f"exp09/{state}/cases")
    want[7].append([None] * 7 + [sum(x[4] == 0 for x in r if x[0] == side and x[2] == k) for k in (1, 100)])

want[8], total, causes = [], Counter(), Counter()
for seed in range(11001, 11006):
    c = Counter()
    for side, _, kind, _, why, bad, *_ in rows(f"exp11/{seed}/cases"):
        c[kind, side, "n"] += 1
        c[kind, side] += bool(bad)
        if side == "after" and bad:
            # Refused, dropped and changed are what Table 9 tells apart.
            causes[why, tuple(k in bad for k in ("rejected", "dropped", "references", "other", "unstable"))] += 1
    total += c
    want[8].append([seed] + [c[k] for kind in ("valid", "boundary") for k in ((kind, "after", "n"), (kind, "before"), (kind, "after"))])
want[8].append([None] + [total[k] for kind in ("valid", "boundary") for k in ((kind, "after", "n"), (kind, "before"), (kind, "after"))])

want[10] = []
for name in ("none-with-all-specs", "main-with-9178-specs", "int"):
    v = js(f"exp13/{name}.json")["results"]
    line = [None]
    for spec in ("builder-braces-in-strings", "builder-route-preview", "builder-route-model-options"):
        x = [r for k, r in v.items() if k.startswith(spec)]
        line.append((sum(r.get("passed", 0) for r in x), sum(sum(r.values()) for r in x)))
    want[10].append(line)

a = defaultdict(Counter)
for name, _, refused, fine, dropped, agrees, _, gone, _, unreadable, _ in rows("exp14/without-A/cases") + rows("exp14/with-A/cases"):
    a[name].update(fine=fine, silent=not fine and not refused, refused=refused, dropped=dropped, lost=gone, unreadable=unreadable, differs=not agrees)
order = sorted(a, key=lambda k: (0 if k == "none" else len(k), k))
want[12] = [[None if k == "none" else k] + [a[k][f] for f in ("fine", "silent", "refused", "dropped", "lost", "unreadable", "differs")] for k in order]

want[13] = [[None, None, sum(failed for failed, _ in m["killedByUnitTests"].values()), None] for m in js("exp15/summary.json")["mutants"][1:]]
want[13] += [[None, None, len(m["killedByGoTests"]), None] for m in js("exp15/go/summary.json")["mutants"][1:]]


def table(text, number):
    m = re.search(rf"^\*(?:Table|表) {number}\. [^\n]*\*\n\n((?:\|.*\n)+)", text, re.M)
    if not m:
        sys.exit(f"Table {number} not found")
    return [[c.strip(" *`") for c in line.strip("| \n").split(" | ")] for line in m[1].splitlines()[2:]]


def numbers(cell):
    return tuple(int(x.replace(",", "")) for x in re.findall(r"\d[\d,]*", cell))


checked = 0
for lang in ("en", "zh-CN", "zh-TW"):
    text = (R / f"report/report.{lang}.md").read_text()
    for number, lines in want.items():
        got = table(text, number)
        assert len(got) == len(lines), (lang, number, len(got), len(lines))
        for i, (g, w) in enumerate(zip(got, lines)):
            assert len(g) == len(w), (lang, number, i)
            for cell, value in zip(g, w):
                if value is None:
                    continue
                ok = cell == value if isinstance(value, str) else numbers(cell) == (value if isinstance(value, tuple) else (value,))
                if not ok:
                    sys.exit(f"{lang}, Table {number}, row {i + 1}: printed {cell}, recounted {value}")
                checked += 1
    # Table 7: a value that is not kept is lost, altered or unreadable.
    for g in table(text, 7):
        assert numbers(g[3]) == numbers(g[4]) and numbers(g[5]) == numbers(g[6]), (lang, g)
    # Table 9, in any order of its rows.
    printed = sorted(numbers(g[-1])[0] for g in table(text, 9))
    if printed != sorted(causes.values()):
        sys.exit(f"{lang}, Table 9: printed {printed}, recounted {sorted(causes.values())}")
    checked += len(printed)
    # Table 1: shares of its own counts.
    t = table(text, 1)
    for g in t:
        assert abs(numbers(g[1])[0] / numbers(t[0][1])[0] * 100 - float(g[2].rstrip("%"))) <= .0501, (lang, g)
    checked += len(t)
print(f"{checked:,} printed table cells in three languages agree with the raw rows")
