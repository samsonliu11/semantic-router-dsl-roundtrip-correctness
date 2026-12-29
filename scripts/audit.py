"""Recount the published numbers from raw rows, with code that shares nothing with the experiments.

scripts/cite_numbers.py copies most numbers from summaries that the JavaScript harness wrote. This script goes back to the rows
of each case (results/**/*.jsonl.gz), to the DSL texts themselves with a reader of its own (src/refparser), to the patches, and
to the test logs, and compares the outcome with report/numbers.json. It stops at the first number that differs.
Usage: audit.py
"""
import collections
import csv
import gzip
import json
import math
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src/refparser"))
import route  # noqa: E402

published = json.loads((ROOT / "report/numbers.json").read_text())["numbers"]
seen = set()


def rows(name):
    with gzip.open(ROOT / "results" / f"{name}.jsonl.gz", "rt") as f:
        return [json.loads(line) for line in f]


def same(key, value):
    got = published[key]["value"]
    if got != value and not (isinstance(value, float) and math.isclose(got, value, rel_tol=1e-12)):
        sys.exit(f"{key}: published {got}, recounted {value}")
    seen.add(key)


def part(done):
    print(f"  {done}")


# --- the texts of EXP-04, read again ---------------------------------------------------------------------------------
POPULATED = ["model", "reasoning", "effort", "mode", "reasoningDescription", "lora", "paramSize", "weight", "rung"]


def values(ref):
    return {k: ref[k] for k in POPULATED if ref.get(k) not in (None, "") and not (ref.get(k) == 0 and ref[k] is not False)}


def losses(want, got):
    """How many populated values of `want` are missing or different in `got`."""
    out = collections.Counter()
    for i, ref in enumerate(want):
        have = values(got[i]) if i < len(got) else {}
        for k, v in values(ref).items():
            out["kept" if have.get(k) == v and type(have.get(k) is True) == type(v is True) else "lost" if k not in have else "altered"] += 1
    return out


def statement(text):
    """The MODEL statement as written, up to the end of the last reference."""
    at = text.index("MODEL ")
    return text[at:text.rindex("}")].rstrip()


agree = 0
for key, folder in (("before.D", "before-D"), ("before.B", "before-B"), ("after.B", "after-B")):
    count = collections.defaultdict(collections.Counter)
    raw = {(p, i): (preview, saved) for p, i, _, _, _, preview, saved, *_ in rows(f"exp04/{folder}/cases")}
    for r in rows(f"exp04/{folder}/texts"):
        c = count[r["population"]]
        view, save = route.read(r["preview"]), route.read(r["saved"])
        # The reader of this audit and the Go parser must refuse the same texts.
        assert ((view is None), (save is None)) == tuple(x == "rejected" for x in raw[r["population"], r["i"]]), r
        agree += 2
        c["n"] += 1
        c["preview.rejected"] += view is None
        c["saved.rejected"] += save is None
        c["sameText"] += statement(r["preview"]) == statement(r["saved"])
        if view is not None and save is not None:
            c["comparableAST"] += 1
            c["sameAST"] += [values(x) for x in view] == [values(x) for x in save]
        for side, got, flags in (("preview", view, raw[r["population"], r["i"]][0]), ("saved", save, raw[r["population"], r["i"]][1])):
            if got is not None:
                n = losses(r["models"], got)
                assert n["altered"] == 0 and n["lost"] == flags.count(":lost"), (r, n, flags)
    for pop, c in count.items():
        same(f"pv.{pop}.n", c["n"])
        for f in ("preview.rejected", "saved.rejected", "sameText", "comparableAST", "sameAST"):
            same(f"pv.{key}.{pop}.{f}", c[f])
    g = [r for r in rows(f"exp04/{folder}/cases") if r[0] == "grid"]
    same("pv.grid.n", len(g))
    same(f"pv.{key}.grid.sameText", sum(r[2] for r in g)); same(f"pv.{key}.grid.sameAST", sum(r[3] is True for r in g)); same(f"pv.{key}.grid.comparableAST", sum(r[3] is not None for r in g))
    same(f"pv.{key}.grid.preview.rejected", sum(r[5] == "rejected" for r in g)); same(f"pv.{key}.grid.saved.rejected", sum(r[6] == "rejected" for r in g))
    if key == "before.D":
        differ, comparable = sum(r[3] is False for r in g), sum(r[3] is not None for r in g)
        same("pv.differ", differ); same("pv.differ.share", differ / comparable)
    if key == "before.B":
        lost = [sum(r[c].count(":lost") for r in g) for c in (5, 6)]
        assert lost[0] == lost[1] and all(x.split(":")[0] in ("reasoningDescription", "rung") for r in g for x in r[6].split())
        same("pv.lostAfterD", lost[0])
part(f"EXP-04: {agree:,} texts read again, refused and lost values as recorded")

# --- the strings of EXP-05 --------------------------------------------------------------------------------------------
c = collections.defaultdict(collections.Counter)
for kind, value, before, got, after, six, view in rows("exp05/values"):
    refs = route.read(f'ROUTE r {{\n  PRIORITY 1\n\n  MODEL "m" (mode = "{value}")\n\n}}\n')  # what the unfixed save wrote
    mine = "rejected" if refs is None else "same" if refs[0].get("mode", "") == value else "different"
    assert mine == before and (mine != "different" or refs[0].get("mode", "") == got), (value, mine, before)
    n = c[kind]; n["n"] += 1; n[f"before.{before}"] += 1; n["after.same"] += after == "same"; n["six.same"] += six; n["blank"] += (not view) and not value.replace("\ufeff", "").strip()  # JavaScript trims U+FEFF, Python does not
for kind, n in c.items():
    for k in ("n", "before.same", "before.rejected", "before.different", "after.same", "six.same", "blank"):
        same(f"st.{kind}.{k}", n[k])
    same(f"st.{kind}.bad", 1 - n["before.same"] / n["n"])
part(f"EXP-05: {sum(n['n'] for n in c.values()):,} strings, damage predicted for each and equal to the record")


def interval(k, n):
    """Wilson's interval as the roots of (p - k/n)^2 = z^2 p (1 - p) / n."""
    z2 = 3.841458820694124
    a, b, d = 1 + z2 / n, -(2 * k / n + z2 / n), (k / n) ** 2
    r = math.sqrt(b * b - 4 * a * d)
    return (-b - r) / (2 * a), (-b + r) / (2 * a)


def bounds(key, k, n):
    assert all(math.isclose(x, y, rel_tol=1e-6) for x, y in zip(published[key]["value"], interval(k, n))), key
    seen.add(key)


n = c["random"]; bounds("st.random.ci", n["n"] - n["before.same"], n["n"])

# --- EXP-02: every loss is a description, and only without A ------------------------------------------------------------------
c = collections.Counter()
for r in rows("exp02/cases"):
    c[r["subject"], r["place"], "n"] += 1
    for stage in ("inText", "merged", "inner"):
        assert set(r[stage]) <= {"reasoningDescription:lost"}, r
        c[r["subject"], r["place"], stage] += len(r[stage])
for subject, key in (("main-noA", "without"), ("main", "with"), ("73c381109", "without"), ("ce89e0929", "with")):
    same("be.cases", c[subject, "modelRefs", "n"]); same("be.iterCases", c[subject, "candidateIterations", "n"])
    same(f"be.refs.{key}.lost", c[subject, "modelRefs", "merged"]); same(f"be.iter.{key}.lost", c[subject, "candidateIterations", "inner"])
    if key == "with":
        continue
    assert c[subject, "modelRefs", "merged"] == published["be.refs.without.lost"]["value"] == published["be.refs.without.rd"]["value"]
    assert c[subject, "candidateIterations", "inner"] == published["be.iter.without.lost"]["value"]
seen.add("be.refs.without.rd")
part("EXP-02: losses counted from the rows, all of them descriptions")

# --- EXP-03, 06, 07, 08 and 09 --------------------------------------------------------------------------------------------
e = collections.defaultdict(collections.Counter)
for label, i, edit, rejected, bad, dropped, kept, *_ in rows("exp03/cases"):
    x = e[label, edit]; x["n"] += 1; x["rejected"] += rejected; x["silent"] += bad and not rejected; x["notApplied"] += dropped or rejected
for label in ("before all", "after A", "before C", "before D", "before B", "after B"):
    for f in ("rejected", "silent"):
        same(f"ed.{label.replace(' ', '.')}.{f}", e[label, "priority"][f])
after = [x for (label, _), x in e.items() if label == "after B"]
same("ed.docs", e["after B", "priority"]["n"]); same("ed.after.runs", sum(x["n"] for x in after)); same("ed.after.bad", sum(x["rejected"] + x["silent"] for x in after)); same("ed.after.notApplied", e["after B", "priority"]["notApplied"])
c = collections.Counter((r[0], r[4]) for r in rows("exp06/failures"))
blocks = published["bl.blocks"]["value"]
for label in ("before C", "after C", "after B"):
    k = label.replace(" ", ".")
    for f in ("tooShort", "tooLong", "unclosed", "headerNotFound"):
        same(f"bl.{k}.{f}", c[label, f])
    same(f"bl.{k}.correct", blocks - sum(v for (x, _), v in c.items() if x == label))
c = collections.Counter((r[0], "random" if r[1] == "random" else "boundaries") for r in rows("exp07/weights") if r[3] == "rejected" and r[1] in ("random", "boundaries"))
for key, label in (("save9250", "save before #9250"), ("previewD", "preview before D"), ("saveB", "save after B"), ("previewB", "preview after B")):
    for p in ("random", "boundaries"):
        same(f"wt.{key}.{p}.rejected", c[label, p])
c = collections.defaultdict(collections.Counter)
for label, _, what in rows("exp08/differences"):
    c[label][what if what == "rejected" else "different"] += 1
    for f in what.split():
        c[label][f"field {f}"] += 1
for label in ("before D", "before B", "after B"):
    k, x, n = label.replace(" ", "."), c[label], published["rt.routes"]["value"]
    same(f"rt.{k}.comparable", n - x["rejected"]); same(f"rt.{k}.sameRoute", n - x["rejected"] - x["different"]); same(f"rt.{k}.models", x["field models"]); same(f"rt.{k}.when", x["field when"])
x = c["before D"]; same("rt.differ.share", x["field models"] / (n - x["rejected"])); bounds("rt.differ.ci", x["field models"], n - x["rejected"])
for side, folder in (("backend", "before-A"), ("backend", "after-A"), ("backend", "main"), ("builder", "before-all"), ("builder", "before-B"), ("builder", "after-B")):
    r = [x for x in rows(f"exp09/{folder}/cases") if x[0] == side]
    by = {n: [x[4] for x in sorted(r, key=lambda x: x[3]) if x[2] == n] for n in (1, 2, 5, 10, 25, 50, 100)}
    for n in (1, 100):
        same(f"rr.{side}.{folder}.{n}.intact", by[n].count(0))
    assert published[f"rr.{side}.{folder}.flat"]["value"] == all(v == by[1] for v in by.values())
    seen.add(f"rr.{side}.{folder}.flat")
part("EXP-03, 06, 07, 08 and 09: outcomes counted from the rows; the loss per case is the same after 1 and after 100 round trips")

# --- EXP-11: each row adds up, then totals and intervals ------------------------------------------------------------------
c, kinds = collections.Counter(), collections.Counter()
seeds = sorted(p.name for p in (ROOT / "results/exp11").iterdir() if p.is_dir())
for seed in seeds:
    numbers = set()
    for side, i, kind, feature, why, name, expected, kept, lost, altered, unreadable, added in rows(f"exp11/{seed}/cases"):
        assert expected == kept + lost + altered + unreadable and kind == ("valid" if i % 20 < 16 else "boundary")
        assert unreadable == (expected if "rejected" in name else 0) and (lost + altered + added > 0) == ("references" in name), (seed, i, side, name)
        numbers.add((side, i)); c[side, kind, "n"] += 1; c[side, kind, "bad"] += bool(name)
        if side == "after" and name:
            assert why; c["references"] += "references" in name; kinds[why] += 1
    assert len(numbers) == 2 * 19000
same("pb.after.failed", c["after", "valid", "bad"] + c["after", "boundary", "bad"]); same("pb.seeds", len(seeds)); same("pb.documents", 20000 * len(seeds)); same("pb.after.references", c["references"]); same("pb.unexplained", 0); same("pb.causes", len(kinds))
for kind in ("valid", "boundary"):
    same(f"pb.{kind}", c["after", kind, "n"])
    for side in ("before", "after"):
        k, n = c[side, kind, "bad"], c[side, kind, "n"]
        same(f"pb.{side}.{kind}", k); same(f"pb.{side}.{kind}.share", k / n); bounds(f"pb.{side}.{kind}.ci", k, n)
part(f"EXP-11: {sum(v for k, v in c.items() if k[-1] == 'n'):,} rows")

# --- EXP-12: the real configurations ---------------------------------------------------------------------------------------
files = rows("exp12/files"); used = [r for r in files if r["status"] == "used"]
same("rw.yaml", len(files)); same("rw.notLoaded", sum(r["status"] == "not loaded" for r in files)); same("rw.unique", len({r["digest"] for r in used})); assert len(used) == published["rw.unique"]["value"]
same("rw.decisions", sum(r["decisions"] for r in used)); same("rw.references", sum(r["references"] for r in used))
listed = (ROOT / "datasets/real-world/files.sha256").read_text().splitlines()
same("rw.dsl", len(listed) - len(files)); assert {r["file"] for r in files} < {x[66:] for x in listed}; same("rw.sources", len(used) + published["rw.dsl"]["value"])
for label, key in (("before all", "beforeAll"), ("before B", "beforeB"), ("after B", "afterB")):
    r = [x for x in rows("exp12/edits") if x[0] == label]; hit = [x for x in r if "references" in x[3]]
    same("rw.edits", len(r)); same(f"rw.b.{key}.failedEdits", len(hit)); same(f"rw.b.{key}.documentsWithFailure", len({x[1] for x in hit})); same(f"rw.b.{key}.previewDiffers", sum("preview" in x[3] for x in r))
part(f"EXP-12: {len(files)} files, {len(used)} used")

# --- EXP-14: sixteen combinations ----------------------------------------------------------------------------------------------
c = collections.defaultdict(collections.Counter)
for name, i, rejected, fine, dropped, agrees, kept, lost, altered, unreadable, added in rows("exp14/without-A/cases") + rows("exp14/with-A/cases"):
    assert fine == (lost + altered + unreadable + added == 0) and rejected == (unreadable > 0)
    x = c[name]; x["n"] += 1; x["intact"] += fine; x["rejected"] += rejected; x["silent"] += not fine and not rejected; x["dropped"] += dropped; x["lost"] += lost; x["previewDiffers"] += not agrees; x["expected"] += kept + lost + altered + unreadable
same("ab.combinations", len(c))
for name, x in c.items():
    same("ab.n", x["n"]); same("ab.expected", x["expected"])
    for f in ("intact", "rejected", "silent", "dropped", "lost", "previewDiffers"):
        same(f"ab.{name}.{f}", x[f])
part(f"EXP-14: {sum(x['n'] for x in c.values()):,} runs")

# --- tests, browser, mutants, patches ---------------------------------------------------------------------------------------------
for f in "ABCD":
    t = json.loads((ROOT / f"results/exp01/tests-{f}.json").read_text())
    for role in ("before", "after"):
        assert len(set(t[role]["failed"])) == len(t[role]["failed"]) and t[role]["passed"] + len(t[role]["failed"]) == t[role]["total"]
        same(f"own.{f}.{role}.failed", len(t[role]["failed"]))
    same(f"own.{f}.total", t["after"]["total"])
for key, name in (("none", "none-with-all-specs"), ("main", "main-with-9178-specs"), ("int", "int")):
    v = json.loads((ROOT / f"results/exp13/{name}.json").read_text())["results"]
    same(f"br.{key}.tests", len(v)); same(f"br.{key}.runs", sum(sum(r.values()) for r in v.values())); same(f"br.{key}.passed", sum(r.get("passed", 0) for r in v.values()))
d, g = (json.loads((ROOT / f"results/exp15/{p}summary.json").read_text())["mutants"][1:] for p in ("", "go/"))
tests, props = [m["killedByUnitTests"] for m in d] + [m["killedByGoTests"] for m in g], [m["killedByProperties"] for m in d] + [m["killedByGrid"] for m in g]
same("mu.n", len(tests)); same("mu.unit", sum(map(bool, tests))); same("mu.prop", sum(map(bool, props))); same("mu.neither", sum(not a and not b for a, b in zip(tests, props))); same("mu.onlyprop", sum(bool(b) and not a for a, b in zip(tests, props)))
for f, name in {"A": "A-backend-9011", "B": "B-builder-9178", "C": "C-scanner-9246", "D": "D-serializer-10250"}.items():
    stat = [x.split("\t") for x in subprocess.run(["git", "apply", "--numstat", f"integration/patches/{name}.patch"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines()]
    same(f"sz.{f}.files", len(stat)); same(f"sz.{f}.added", sum(int(a) for a, _, _ in stat)); same(f"sz.{f}.removed", sum(int(b) for _, b, _ in stat))
part("EXP-01, 13 and 15: tests, browser runs and faults; patch sizes by git")

x = json.loads((ROOT / "results/exp18/summary.json").read_text())["candidates"]
with_fixes = {r["id"].split("-")[0] for r in x if r["reproduces"] and r["side"] == "after"}
same("rs.candidates", len({r["id"].split("-")[0] for r in x})); same("rs.left", len(with_fixes))
for t in ("main", "int"):
    u = json.loads((ROOT / f"results/exp17/{t}-unit.json").read_text())
    failed = [k for k, v in u["notPassed"].items() if v.startswith("failed")] if isinstance(u["notPassed"], dict) else [v for v in u["notPassed"] if v.startswith("failed")]
    same(f"rg.{t}.unit.firstFailed", len(failed)); assert set(u["rerunAlone"].values()) == {"passed"} and u["passed"] + len(failed) == u["total"]; same(f"rg.{t}.unit.total", u["total"])
same("rg.new", published["rg.int.unit.total"]["value"] - published["rg.main.unit.total"]["value"])
part("EXP-17 and 18: remaining defects and unit tests")

# --- EXP-16: medians of the single measurements ----------------------------------------------------------------------------------------------
def median(v):
    return sorted(v)[len(v) // 2]


t = collections.defaultdict(list)
for side, op, n, _, _, ns in rows("exp16/dashboard/times"):
    t[op, n, side].append(ns)
for (op, n, side), v in t.items():
    same("pf.reps", len(v)); same(f"pf.{op.replace(' ', '')}.{n}.{side}", median(v) / 1e6)
    if side == "after":
        same(f"pf.{op.replace(' ', '')}.{n}.ratio", median(v) / median(t[op, n, "before"]))
t = collections.defaultdict(list)
for r in rows("exp16/go/times"):
    t[r["op"], r["models"]].append(r["ns"])
for op in ("parse", "compile", "decompile", "ast-json"):
    for n in (1, 100, 10000):
        same(f"pf.go.{op}.{n}", median(t[op, n]) / 1e6)
for r in json.loads((ROOT / "results/exp16/memory/summary.json").read_text())["runs"]:
    same(f"pf.mem.{r['models']}.{r['subject']}", median(r["samples"]) / 1e6)
def heap(d):
    return {(r["subject"], r["models"]): median(r["samples"]) / 1e6 for r in json.loads((ROOT / f"results/exp16/{d}/summary.json").read_text())["runs"]}


first, second = heap("memory-repeat"), heap("memory-repeat-2")
for n in (1000, 10000):
    same(f"pf.memRepeat.{n}.after", first["after", n])
for k in first:  # Section 14 says where the measurements differ
    old = published[f"pf.mem.{k[1]}.{k[0]}"]["value"]
    assert k in {("after", 1000), ("after", 10000)} or abs(first[k] / old - 1) < .06, k
    assert abs(second[k] / old - 1) < .06, k
go = [json.loads((ROOT / f"results/exp16/{d}/go.json").read_text())["summary"] for d in ("memory", "memory-repeat", "memory-repeat-2")]
assert all(abs(g[op][n]["bytes"] / x["bytes"] - 1) < .02 for g in go[1:] for op, v in go[0].items() for n, x in v.items())
part("EXP-16: medians of the single measurements")

# --- every number: fields and arithmetic ----------------------------------------------------------------------------------------------
revisions = [line.split(" ", 1)[0] for line in (ROOT / "evidence/revisions.txt").read_text().splitlines()]
for key, x in published.items():
    assert set(x) == {"text", "description", "value", "unit", "numerator", "denominator", "source", "revision", "experiment"}, key
    source = x["source"]
    assert any(ROOT.glob(source)) if "*" in source else (ROOT / source).exists(), f"{key}: no {source}"
    if x["unit"] == "share" and isinstance(x["value"], float):
        assert math.isclose(x["value"], x["numerator"] / x["denominator"]), key
        assert x["text"].strip("<>%") and (x["text"][0] in "<" or abs(float(x["text"].rstrip("%")) / 100 - x["value"]) <= .0005 + 1e-12), key
    elif isinstance(x["value"], int) and not isinstance(x["value"], bool):
        assert x["text"] == f"{x['value']:,}", key
        assert x["numerator"] in (None, x["value"]) and (x["denominator"] is None or 0 <= x["value"] <= x["denominator"]), key
    for short in re.findall(r"\b(?=[0-9a-f]*\d)[0-9a-f]{9}\b", x["revision"]):
        assert short in revisions or any(short in line for line in (ROOT / "evidence/revisions.txt").read_text().splitlines()), (key, short)
with open(ROOT / "evidence/timeline.csv") as f:
    t = list(csv.DictReader(f))
assert len(t) == 30 and [r["utc"] for r in t] == sorted(r["utc"] for r in t)
cited = set()
for p in (ROOT / "report/src").glob("*.md"):
    cited |= {k for k in re.findall(r"\{\{(.+?)\}\}", p.read_text()) if ":" not in k and k != "references"}
print(f"{len(seen)} of {len(published)} numbers recounted from raw rows, {len(cited & seen)} of the {len(cited)} cited in the texts; all equal")
rest = sorted(cited - seen)
print("cited and checked for fields and arithmetic only: " + ", ".join(rest))
