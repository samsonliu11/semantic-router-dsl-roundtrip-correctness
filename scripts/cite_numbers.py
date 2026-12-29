"""Name every number the reports cite. Writes report/numbers.json.

The report sources hold {{name}} in place of numbers and {{rows:name}} in place of table bodies, so the languages
cannot disagree. Every entry has a description, value, unit, numerator and denominator where there is one, the source
file, the tested revision and the experiment. Usage: cite_numbers.py
"""
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ATTRS = ["model", "reasoning", "effort", "mode", "reasoningDescription", "lora", "paramSize", "weight", "rung"]
DSL = dict(zip(ATTRS, ["model name", "`reasoning`", "`effort`", "`mode`", "`reasoning_description`", "`lora`", "`param_size`", "`weight`", "`rung`"]))
MAIN, HEAD = "2637c030b", "9f4cf1b89"
numbers, tables = {}, {}


def load(name):
    return json.loads((ROOT / "results" / name / "summary.json").read_text())


def one(name):
    return json.loads((ROOT / "results" / name).read_text())


def big(n):
    return f"{int(n):,}"


def put(key, value, what, exp, source, rev, unit="count", num=None, den=None, text=None):
    assert key not in numbers, key
    numbers[key] = {"text": text if text is not None else big(value) if isinstance(value, int) else str(value), "description": what, "value": value, "unit": unit,
                    "numerator": num, "denominator": den, "source": source, "revision": rev, "experiment": exp}


def wilson(k, n, z=1.959963984540054):
    p, d = k / n, 1 + z * z / n
    c, h = (p + z * z / (2 * n)) / d, z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, c - h), min(1.0, c + h)


def pct(x, digits=1):
    s = f"{100 * x:.{digits}f}"
    if 0 < x and float(s) == 0:
        return f"<{10 ** -digits:.{digits}f}%"
    return ("<100" if x < 1 and float(s) == 100 else "0" if x == 0 else "100" if x == 1 else s) + "%"


def share(key, k, n, what, exp, source, rev, digits=1):
    put(key, k / n, what, exp, source, rev, "share", k, n, pct(k / n, digits))


def interval(key, k, n, what, exp, source, rev):
    lo, hi = wilson(k, n)
    put(key, [lo, hi], "95% Wilson interval: " + what, exp, source, rev, "share", k, n, f"{100 * lo:.2f}% to {100 * hi:.2f}%")


def table(key, rows):
    tables[key] = ["| " + " | ".join(str(c) for c in r) + " |" for r in rows]


def lost(t):
    """Lost, altered and unreadable values of a tally as one cell each."""
    return big(t["lost"]), big(t["altered"]), big(t["unreadable"])


# --- EXP-01: the published reproductions and each fix's own tests ----------------------------------------------------
rep = load("exp01")["reproductions"]
src = "results/exp01/summary.json"
rep = [x for x in rep if "reasoningDescription" in json.dumps(x["expected"]) or x["issue"] != 8978]  # without the control
for role in ("before", "after"):
    r = [x for x in rep if x["role"].startswith(role)]
    put(f"rep.{role}.n", len(r), f"runs of the published reproductions {role} the fix", "EXP-01", src, "both sides of each fix")
    put(f"rep.{role}.holds", sum(x["holds"] for x in r), "of these, with the expected result", "EXP-01", src, "both sides of each fix", den=len(r))
own = {f: one(f"exp01/tests-{f}.json") for f in "ABCD"}
PR = {"A": "#9011", "B": "#9178", "C": "#9246", "D": "#10250"}
for f, t in own.items():
    for role in ("before", "after"):
        put(f"own.{f}.{role}.failed", len(t[role]["failed"]), f"tests of {PR[f]} that fail on the sources {role} the fix", "EXP-01", f"results/exp01/tests-{f}.json", t["revisions"][role], den=t[role]["total"])
    put(f"own.{f}.total", t["after"]["total"], f"tests in the files that {PR[f]} touched", "EXP-01", f"results/exp01/tests-{f}.json", t["revisions"]["after"])
table("own", [[f, PR[f], f"`{t['revisions']['before']}`", f"`{t['revisions']['after']}`", big(t["after"]["total"]), big(len(t["before"]["failed"])), big(len(t["after"]["failed"]))] for f, t in own.items()])

# --- EXP-02: the backend round trip --------------------------------------------------------------------------------
d = load("exp02"); src = "results/exp02/summary.json"
put("be.cases", d["cases"]["modelRefs"], "decisions in the grid over modelRefs", "EXP-02", src, "all four subjects")
put("be.iterCases", d["cases"]["candidateIterations"], "decisions in the grid over candidate iterations", "EXP-02", src, "all four subjects")
stages = {"modelRefs/merged configuration": "refs", "candidateIterations/merged iteration": "iter"}
for rev, k in (("main-noA", "without"), ("main", "with")):
    for stage, s in stages.items():
        t = d["subjects"][rev]["stages"][stage]
        put(f"be.{s}.{k}.lost", t["lost"], f"attribute values lost in {stage}, {k} A", "EXP-02", src, MAIN + (" without #9011" if k == "without" else ""), num=t["lost"], den=t["expected"])
        put(f"be.{s}.{k}.expected", t["expected"], f"populated attribute values in {stage}, {k} A", "EXP-02", src, MAIN)
        put(f"be.{s}.{k}.rd", t["byAttribute"]["reasoningDescription"]["expected"], f"populated reasoning descriptions in {stage}, {k} A", "EXP-02", src, MAIN)
        assert t["altered"] == t["added"] == t["rejected"] == 0 and t["lost"] == t["byAttribute"]["reasoningDescription"]["lost"]

# --- EXP-03: edits that do not touch a model ------------------------------------------------------------------------
d = load("exp03"); src = "results/exp03/summary.json"
put("ed.docs", d["documents"], "generated documents per edit and revision", "EXP-03", src, "six revisions")
rows = []
for k, label in (("before all", "before all four"), ("after A", "after A"), ("before C", "after #9250"), ("before D", "after C"), ("before B", "after D"), ("after B", "after B")):
    v = d["subjects"][k]; e = v["edits"]["priority"]; key = k.replace(" ", ".")
    put(f"ed.{key}.rejected", e["rejected"], f"saved documents that cannot be parsed, {label}, priority edit", "EXP-03", src, v["revision"], num=e["rejected"], den=e["tested"])
    put(f"ed.{key}.silent", e["silent"], f"documents with a changed model reference and no error, {label}, priority edit", "EXP-03", src, v["revision"], num=e["silent"], den=e["tested"])
    rows.append([label, f"`{v['revision']}`", big(e["rejected"]), big(e["silent"]), big(e["tested"] - e["rejected"] - e["silent"]), *lost(e), big(e["expected"])])
table("edits", rows)
v = d["subjects"]["after B"]["edits"]
put("ed.after.bad", sum(e["rejected"] + e["silent"] for e in v.values()), "bad outcomes over all seven edits after B", "EXP-03", src, HEAD, den=sum(e["tested"] for e in v.values()))
put("ed.after.runs", sum(e["tested"] for e in v.values()), "edits after B", "EXP-03", src, HEAD)
put("ed.after.notApplied", v["priority"]["tested"] - v["priority"]["applied"], "priority edits after B that were not applied", "EXP-03", src, HEAD, den=v["priority"]["tested"])

# --- EXP-04 and 08: preview against save -----------------------------------------------------------------------------
sub = {"before.D": "before-D", "before.B": "before-B", "after.B": "after-B"}
rows, attr = [], {}
for key, folder in sub.items():
    d = load(f"exp04/{folder}"); src = f"results/exp04/{folder}/summary.json"
    for pop, n in (("matrix", 3240), ("compatibility", 243), ("grid", 19440)):
        p = d["populations"][pop]; assert p["cases"] == n
        for f, what in (("sameText", "cases with the same MODEL text in preview and save"), ("comparableAST", "cases whose preview and save can both be parsed"), ("sameAST", "cases with the same parsed references")):
            put(f"pv.{key}.{pop}.{f}", p[f], f"{what}, {d['subject']}, {pop}", "EXP-04", src, d["revision"], den=n)
        for w in ("preview", "saved"):
            put(f"pv.{key}.{pop}.{w}.rejected", p[w]["rejected"], f"{w} texts that cannot be parsed, {d['subject']}, {pop}", "EXP-04", src, d["revision"], den=n)
        rows.append([{"matrix": "historical, seven attributes", "compatibility": "historical, compatibility", "grid": "new, all nine attributes"}[pop], {"before.D": "before D", "before.B": "after D", "after.B": "after B"}[key], big(n), big(p["sameText"]), big(p["comparableAST"]), big(p["sameAST"]), big(p["preview"]["rejected"]), big(p["saved"]["rejected"]), big(p["preview"]["lost"]), big(p["saved"]["lost"])])
    attr[key] = d["populations"]["grid"]
for pop, n in (("matrix", 3240), ("compatibility", 243), ("grid", 19440)):
    put(f"pv.{pop}.n", n, f"cases of the population {pop}", "EXP-04", "results/exp04/before-D/summary.json", "")
v = attr["before.B"]["saved"]
assert v["lost"] == attr["before.B"]["preview"]["lost"] == v["byAttribute"]["reasoningDescription"]["lost"] + v["byAttribute"]["rung"]["lost"]
put("pv.lostAfterD", v["lost"], "values lost in the preview and in the save after D, new grid", "EXP-04", "results/exp04/before-B/summary.json", "30a3b21f6", den=v["expected"])
rows.sort(key=lambda r: ["historical, seven attributes", "historical, compatibility", "new, all nine attributes"].index(r[0]))
table("preview", rows)
g = attr["before.D"]
put("pv.differ", g["comparableAST"] - g["sameAST"], "comparable cases of the new grid whose references differ before D", "EXP-04", "results/exp04/before-D/summary.json", "e2c862c35", num=g["comparableAST"] - g["sameAST"], den=g["comparableAST"])
share("pv.differ.share", g["comparableAST"] - g["sameAST"], g["comparableAST"], "preview divergence D before D, new grid", "EXP-04", "results/exp04/before-D/summary.json", "e2c862c35")
d = load("exp08"); src = "results/exp08/summary.json"
put("rt.routes", d["routes"], "random routes", "EXP-08", src, "three revisions")
for k in ("before D", "before B", "after B"):
    v = d["subjects"][k]; key = k.replace(" ", "."); rev = {"before D": "e2c862c35", "before B": "30a3b21f6", "after B": HEAD}[k]
    for f in ("previewRejected", "savedRejected", "comparable", "sameRoute"):
        put(f"rt.{key}.{f}", v[f], f"{f}, {k}", "EXP-08", src, rev, den=d["routes"])
    put(f"rt.{key}.models", v["differs"].get("models", 0), f"comparable routes whose model references differ, {k}", "EXP-08", src, rev, num=v["differs"].get("models", 0), den=v["comparable"])
    put(f"rt.{key}.when", v["differs"].get("when", 0), f"comparable routes whose condition differs, {k}", "EXP-08", src, rev, num=v["differs"].get("when", 0), den=v["comparable"])
v = d["subjects"]["before D"]
share("rt.differ.share", v["differs"]["models"], v["comparable"], "preview divergence D before D, random routes", "EXP-08", src, "e2c862c35")
interval("rt.differ.ci", v["differs"]["models"], v["comparable"], "preview divergence D before D, random routes", "EXP-08", src, "e2c862c35")

# --- EXP-05 and 07: strings and numbers ------------------------------------------------------------------------------
d = load("exp05"); src = "results/exp05/summary.json"
for k in ("historical", "random"):
    v = d[k]; n = v["values"]
    put(f"st.{k}.n", n, f"distinct {k} strings", "EXP-05", src, "both sides of #10250")
    for o in ("same", "rejected", "different"):
        put(f"st.{k}.before.{o}", v["before"][o], f"{k} strings written into mode before D: {o}", "EXP-05", src, "e2c862c35", num=v["before"][o], den=n)
    put(f"st.{k}.after.same", v["after"]["same"], f"{k} strings written into mode after D: same", "EXP-05", src, "30a3b21f6", num=v["after"]["same"], den=n)
    put(f"st.{k}.six.same", v["sixAttributes"]["same"], f"{k} strings written into all six string attributes after B: same", "EXP-05", src, HEAD, num=v["sixAttributes"]["same"], den=n)
    put(f"st.{k}.blank", v["preview"]["blankModelLeftOut"], f"{k} strings that are blank as a model name, so that the preview leaves the row out", "EXP-05", src, HEAD, den=n)
    share(f"st.{k}.bad", n - v["before"]["same"], n, f"{k} strings damaged in mode before D", "EXP-05", src, "e2c862c35")
interval("st.random.ci", d["random"]["values"] - d["random"]["before"]["same"], d["random"]["values"], "random strings damaged in mode before D", "EXP-05", src, "e2c862c35")
table("strings", [[{"historical": "values of the original check", "random": "random strings"}[k], w, big(d[k]["values"]), *(big(x.get(o, 0)) for o in ("same", "rejected", "different"))] for k in ("historical", "random") for w, x in (("`mode`, before D", d[k]["before"]), ("`mode`, after D", d[k]["after"]), ("all six string attributes, after B", d[k]["sixAttributes"]))])
put("st.literals", len(d["literals"]), "spellings of a string that a DSL file can hold", "EXP-05", src, MAIN)
put("st.literals.kept", sum(x["kept"] for x in d["literals"]), "of these, kept by a save", "EXP-05", src, HEAD, den=len(d["literals"]))
d = load("exp07"); src = "results/exp07/summary.json"
W = d["weight"]
put("wt.random", d["populations"]["random"], "random weights", "EXP-07", src, "five subjects")
put("wt.boundary", d["populations"]["boundaries"], "boundary weights", "EXP-07", src, "five subjects")
for k, key, rev in (("save before #9250", "save9250", "ce89e0929"), ("preview before D", "previewD", "e2c862c35"), ("save after B", "saveB", HEAD), ("preview after B", "previewB", HEAD)):
    for p in ("boundaries", "random"):
        put(f"wt.{key}.{p}.rejected", W[k][p]["rejected"], f"{p} weights that cannot be read back, {k}", "EXP-07", src, rev, num=W[k][p]["rejected"], den=d["populations"][p])
        assert W[k][p]["different"] == 0

# --- EXP-06: where a block ends --------------------------------------------------------------------------------------
d = load("exp06"); src = "results/exp06/summary.json"
for k, what in (("documents", "valid documents"), ("goAgreesWithGenerator", "documents on which the Go lexer and the generator agree"), ("blocks", "blocks in the valid documents"), ("blocksWithSpecialBraces", "blocks with braces in a string or comment")):
    put(f"bl.{k}", d[k], what, "EXP-06", src, MAIN)
rows = []
for k, label in (("before C", "before C"), ("after C", "after C"), ("after B", "all fixes")):
    v = d["subjects"][k]; rev = {"before C": "c256272a8", "after C": "8177d6f3b", "after B": HEAD}[k]; key = k.replace(" ", ".")
    for f in ("correct", "tooShort", "tooLong", "unclosed", "headerNotFound", "plainCorrect", "plainBlocks"):
        put(f"bl.{key}.{f}", v[f], f"blocks: {f}, {k}", "EXP-06", src, rev, den=d["blocks"])
    rows.append([label, big(d["blocks"]), *(big(v[f]) for f in ("correct", "tooShort", "tooLong", "unclosed", "headerNotFound"))])
    assert v["wrongStart"] == 0
    put(f"bl.{key}.plainNotFound", v["plainBlocks"] - v["plainCorrect"], f"blocks without such braces whose header is not found, {k}", "EXP-06", src, rev, den=v["plainBlocks"])
table("blocks", rows)
m = d["malformed"]
put("ml.documents", m["documents"], "malformed documents", "EXP-06", src, MAIN); put("ml.rejected", m["rejectedByGo"], "of these, refused by the Go parser", "EXP-06", src, MAIN, den=m["documents"])
for k, key in (("before C", "before"), ("after C", "after")):
    for f in ("spanGiven", "spanStillRight", "refused", "thrown"):
        put(f"ml.{key}.{f}", m["subjects"][k][f], f"blocks of malformed documents: {f}, {k}", "EXP-06", src, {"before": "c256272a8", "after": "8177d6f3b"}[key], den=m["subjects"][k]["blocks"])

d = load("causes"); src = "results/causes/summary.json"; h, w = d["headers"], d["conditions"]
assert h["notFound"] == numbers["bl.after.B.headerNotFound"]["value"] and w["differ"] == numbers["rt.after.B.when"]["value"]
put("cs.headers", h["escapeInName"], "headers not found whose name is written with an escape", "EXP-06", src, HEAD, den=h["notFound"]); put("cs.headers.other", h["other"], "headers not found for another reason", "EXP-06", src, HEAD, den=h["notFound"])
put("cs.conditions", w["whiteSpaceInName"], "routes that differ and have white space other than single spaces inside a quoted name", "EXP-08", src, HEAD, den=w["differ"]); put("cs.conditions.other", w["other"], "routes that differ for another reason", "EXP-08", src, HEAD, den=w["differ"])

# --- EXP-09 and 10: repeated round trips, two languages ----------------------------------------------------------------
rows = []
for side, path, label in (("backend", "before-A", "before A"), ("backend", "after-A", "after A"), ("backend", "main", "`main`"), ("builder", "before-all", "before all four"), ("builder", "before-B", "after D"), ("builder", "after-B", "after B")):
    d = load(f"exp09/{path}"); v = next(iter(d[side].values())); src = f"results/exp09/{path}/summary.json"; key = f"rr.{side}.{path}"
    assert d["iterations"] == [1, 2, 5, 10, 25, 50, 100]
    for n in ("1", "100"):
        put(f"{key}.{n}.lost", v[n]["lost"], f"values lost after {n} round trips, {side}, {path}", "EXP-09", src, path, num=v[n]["lost"], den=v[n]["expected"])
        put(f"{key}.{n}.intact", v[n]["intact"], f"cases intact after {n} round trips, {side}, {path}", "EXP-09", src, path, num=v[n]["intact"], den=v[n]["tested"])
    same = len({json.dumps({k: x[k] for k in ("rejected", "kept", "lost", "altered", "intact")}) for x in v.values()}) == 1
    rows.append([{"backend": "Decompile and Compile", "builder": "Builder edit and save"}[side], label, big(v["1"]["expected"]), big(v["1"]["lost"]), big(v["100"]["lost"]), big(v["1"]["unreadable"]), big(v["100"]["unreadable"]), big(v["1"]["intact"]), big(v["100"]["intact"])])
    put(f"{key}.flat", same, f"every count is the same at all seven numbers of round trips, {side}, {path}", "EXP-09", src, path, "true or false", text="yes" if same else "no")
table("repeat", rows)
d = load("exp10"); src = "results/exp10/summary.json"; w, s = d["writers"], d["scanners"]
for k, v, what in (("references", w["references"], "random references written by both serializers"), ("equal", w["equal"], "of these, read back equal from both"), ("spelling", w["sameSpelling"], "of these, spelled alike"), ("soup", s["inputs"], "random token sequences"), ("soup.accepted", s["accepted"], "of these, accepted by the Go lexer"), ("soup.agree", s["agree"], "of the accepted, with the same block end in Go and TypeScript")):
    put(f"xl.{k}", v, what, "EXP-10", src, f"{MAIN}, {HEAD}")

# --- EXP-11: 100,000 documents -----------------------------------------------------------------------------------------
import collections, gzip
SEEDS = [11001, 11002, 11003, 11004, 11005]
per, count, causes, outcomes = {}, collections.Counter(), collections.Counter(), collections.Counter()
for seed in SEEDS:
    d = load(f"exp11/{seed}"); ref = d["reference"]; c = collections.Counter()
    for k in ("valid", "invalid", "rejectedValid", "acceptedInvalid", "misread"):
        count[f"ref.{k}"] += ref[k]
    count["documents"] += d["documents"]
    with gzip.open(ROOT / f"results/exp11/{seed}/cases.jsonl.gz", "rt") as f:
        for line in f:
            side, i, kind, feature, why, name, *_ = json.loads(line)
            c[side, kind] += 1; c[side, kind, "bad"] += bool(name)
            c[side, kind, "unexplained"] += bool(name) and not why
            if kind == "valid":
                outcomes[side, "rejected" if "rejected" in name else "dropped" if "dropped" in name else "references" if "references" in name else "other" if name.replace("preview", "").strip("+") else "preview only" if name else "none"] += 1
            if side == "after" and name:
                causes[why, name] += 1
            if side == "after" and "references" in name:
                c["after", "references"] += 1
    per[seed] = c
total = sum(per.values(), collections.Counter()); src = "results/exp11/*/cases.jsonl.gz"
put("pb.documents", count["documents"], "generated documents", "EXP-11", src, f"{HEAD} and before all fixes")
put("pb.seeds", len(SEEDS), "seeds", "EXP-11", src, "")
put("pb.invalid", count["ref.invalid"], "invalid documents", "EXP-11", src, MAIN); put("pb.invalid.accepted", count["ref.acceptedInvalid"], "invalid documents accepted by the Go parser", "EXP-11", src, MAIN)
put("pb.readable", count["ref.valid"], "valid and boundary documents", "EXP-11", src, MAIN); put("pb.misread", count["ref.misread"] + count["ref.rejectedValid"], "of these, refused or read differently from the generator", "EXP-11", src, MAIN)
for kind in ("valid", "boundary"):
    n = total["after", kind]; put(f"pb.{kind}", n, f"{kind} documents", "EXP-11", src, HEAD)
    for side, rev in (("before", "73c381109"), ("after", HEAD)):
        k = total[side, kind, "bad"]
        put(f"pb.{side}.{kind}", k, f"{kind} documents on which an edit breaks a property, {side}", "EXP-11", src, rev, num=k, den=n)
        share(f"pb.{side}.{kind}.share", k, n, f"{kind} documents on which an edit breaks a property, {side}", "EXP-11", src, rev)
        interval(f"pb.{side}.{kind}.ci", k, n, f"{kind} documents on which an edit breaks a property, {side}", "EXP-11", src, rev)
put("pb.after.failed", total["after", "valid", "bad"] + total["after", "boundary", "bad"], "documents on which an edit breaks a property, after the fixes", "EXP-11", src, HEAD, den=total["after", "valid"] + total["after", "boundary"])
put("pb.unexplained", total["after", "valid", "unexplained"] + total["after", "boundary", "unexplained"], "failures after the fixes without a known cause in the input", "EXP-11", src, HEAD)
put("pb.after.references", total["after", "references"], "documents after the fixes with a changed model reference", "EXP-11", src, HEAD, den=total["after", "valid"] + total["after", "boundary"])
table("seeds", [[seed, *(big(per[seed][x]) for x in (("before", "valid"), ("before", "valid", "bad"), ("after", "valid", "bad"), ("before", "boundary"), ("before", "boundary", "bad"), ("after", "boundary", "bad")))] for seed in SEEDS]
      + [["all", *(f"**{big(total[x])}**" for x in (("before", "valid"), ("before", "valid", "bad"), ("after", "valid", "bad"), ("before", "boundary"), ("before", "boundary", "bad"), ("after", "boundary", "bad")))]])
WHAT = {"dropped": "the edit is not applied", "rejected": "the saved text cannot be parsed", "other": "something beside the references changes", "references": "a model reference changes", "references+other": "a reference and something else change", "dropped+other": "the edit is not applied, something else changes"}
table("causes", [[why, WHAT.get(name, name), big(n)] for (why, name), n in causes.most_common()])
put("pb.causes", len({w for w, _ in causes}), "distinct causes of the failures after the fixes", "EXP-11", src, HEAD)
red = load("exp11")["failures"]
put("pb.reduced", len(red), "distinct failures reduced to a minimal document", "EXP-11", "results/exp11/summary.json", HEAD); assert all(x["stillFails"] for x in red)

# --- EXP-12: configurations in the upstream repository -----------------------------------------------------------------
d = load("exp12"); src = "results/exp12/summary.json"
for k, v, what in (("yaml", d["files"]["yaml"], "YAML files with modelRefs or decisions"), ("dsl", d["files"]["dsl"], "DSL files"), ("notLoaded", d["notLoaded"], "YAML files that the loader refuses"), ("unique", d["unique"], "distinct configurations"), ("decisions", d["decisions"], "decisions"), ("references", d["references"], "model references"), ("sources", d["builder"]["sources"], "texts edited in the Builder functions")):
    put(f"rw.{k}", v, what, "EXP-12", src, MAIN)
for k, key in (("without A", "without"), ("with A", "with")):
    v = d["backend"][k]
    for f in ("lost", "altered", "added", "expected", "intact"):
        put(f"rw.{key}.{f}", v[f], f"backend round trip {k}: {f}", "EXP-12", src, MAIN, den=v["tested"] if f == "intact" else v["expected"])
for a in ("reasoningDescription", "rung"):
    share(f"rw.share.{a}", d["distribution"][a], d["references"], f"model references of the project that set {a}", "EXP-12", src, MAIN)
table("distribution", [[DSL[a], big(d["references"] if a == "model" else d["distribution"][a]), pct((d["references"] if a == "model" else d["distribution"][a]) / d["references"])] for a in ATTRS])
b = d["builder"]
put("rw.edits", b["edits"], "priority edits, one per route", "EXP-12", src, "three revisions")
for k, key, rev in (("before all", "beforeAll", "73c381109"), ("before B", "beforeB", "30a3b21f6"), ("after B", "afterB", HEAD)):
    v = b["subjects"][k]
    for f, den in (("lost", v["expected"]), ("altered", v["expected"]), ("rejected", v["tested"]), ("previewDiffers", v["tested"]), ("documentsWithFailure", b["sources"])):
        put(f"rw.b.{key}.{f}", v[f], f"Builder edits of the project's configurations, {k}: {f}", "EXP-12", src, rev, num=v[f], den=den)
    put(f"rw.b.{key}.failedEdits", v["failures"].get("references", 0), f"edits that change a model reference, {k}", "EXP-12", src, rev, den=v["tested"])
    put(f"rw.b.{key}.expected", v["expected"], f"populated values over all edits, {k}", "EXP-12", src, rev)

# --- EXP-13: a real browser ------------------------------------------------------------------------------------------
rows = []
for name, label, rev in (("none-with-all-specs", "`main` without C and D, no B", MAIN + " without #9246 and #10250"), ("main-with-9178-specs", "`main`, no B", MAIN), ("int", "`main` with B", f"{MAIN} with {HEAD}")):
    p = ROOT / f"results/exp13/{name}.json"
    if p.exists():
        v = json.loads(p.read_text()); key = name.split("-")[0]
        put(f"br.{key}.runs", v["runs"], f"browser runs, {label}", "EXP-13", f"results/exp13/{name}.json", rev); put(f"br.{key}.passed", v["passedRuns"], f"of these, passed, {label}", "EXP-13", f"results/exp13/{name}.json", rev, den=v["runs"])
        by = collections.Counter(); ok = collections.Counter()
        for t, r in v["results"].items():
            by[t.split(".spec")[0]] += sum(r.values()); ok[t.split(".spec")[0]] += r.get("passed", 0)
        rows.append([label, *(f"{ok[s]} / {by[s]}" for s in ("builder-braces-in-strings", "builder-route-preview", "builder-route-model-options"))])
        put(f"br.{key}.tests", v["tests"], f"distinct browser tests, {label}", "EXP-13", f"results/exp13/{name}.json", rev)
table("browser", rows)

# --- EXP-14: which fix does what ----------------------------------------------------------------------------------------
c = {**load("exp14/without-A")["combinations"], **load("exp14/with-A")["combinations"]}; src = "results/exp14"
N = c["none"]["tested"]; put("ab.combinations", len(c), "combinations of the four fixes", "EXP-14", src, MAIN); put("ab.n", N, "random configurations", "EXP-14", src, MAIN)
put("ab.expected", c["none"]["expected"], "populated values in them", "EXP-14", src, MAIN)
names = ["none", "A", "B", "C", "D", "AB", "AC", "AD", "BC", "BD", "CD", "ABC", "ABD", "ACD", "BCD", "ABCD"]
rows = []
for k in names:
    v = c[k]
    for f in ("intact", "rejected", "silent", "lost", "previewDiffers", "dropped"):
        put(f"ab.{k}.{f}", v[f], f"{f} with fixes {k}", "EXP-14", src, f"{MAIN}, fixes: {k}", den=v["expected"] if f == "lost" else N)
    rows.append([k, big(v["intact"]), big(v["silent"]), big(v["rejected"]), big(v["dropped"]), big(v["lost"]), big(v["unreadable"]), big(v["previewDiffers"])])
table("ablation", rows)

# --- EXP-15: deliberate faults -----------------------------------------------------------------------------------------
if (ROOT / "results/exp15/summary.json").exists() and (ROOT / "results/exp15/go/summary.json").exists():
    d, g = load("exp15"), load("exp15/go"); rows = []
    M = [(m["mutant"], "Dashboard", sum(m["killedByUnitTests"].values()) if m["killedByUnitTests"] and not isinstance(next(iter(m["killedByUnitTests"].values())), list) else sum(x[0] for x in m["killedByUnitTests"].values()), sum(m["killedByProperties"].values())) for m in d["mutants"][1:]]
    M += [(m["mutant"], "Go", len(m["killedByGoTests"]), len(m["killedByGrid"])) for m in g["mutants"][1:]]
    assert not d["mutants"][0]["killedByUnitTests"] and not d["mutants"][0]["killedByProperties"] and not g["mutants"][0]["killedByGoTests"] and not g["mutants"][0]["killedByGrid"]
    code = lambda m: re.sub(r"\b(reasoning_description|reasoningDescription|rung|lora|modelRefs|MODEL|false|mode|weight)\b", r"`\1`", m)
    table("mutants", [[code(m), side, big(a) if a else "**0**", ("yes" if b else "**no**")] for m, side, a, b in M])
    src = "results/exp15"; rev = f"{MAIN} with {HEAD}"
    put("mu.n", len(M), "mutants", "EXP-15", src, rev); put("mu.documents", d["documents"], "documents for the Dashboard mutants", "EXP-15", src, rev)
    put("mu.unit", sum(a > 0 for _, _, a, _ in M), "mutants found by the project's tests", "EXP-15", src, rev, den=len(M)); put("mu.prop", sum(b > 0 for *_, b in M), "mutants found by this study's properties", "EXP-15", src, rev, den=len(M))
    put("mu.neither", sum(not a and not b for _, _, a, b in M), "mutants found by neither", "EXP-15", src, rev, den=len(M)); put("mu.onlyprop", sum(not a and b > 0 for _, _, a, b in M), "mutants found by the properties alone", "EXP-15", src, rev, den=len(M))

# --- EXP-16: cost -------------------------------------------------------------------------------------------------------
def ms(x): return f"{x / 1e6:.3g}" if x < 1e9 else f"{x / 1e6:,.0f}"
def span(x): return f"{ms(x['medianNs'])} [{ms(x['p5'])}, {ms(x['p95'])}]"
SIZES = ("1", "100", "10000"); FIXES = {"before": f"{MAIN} without C and D", "after": f"{MAIN} with {HEAD}"}
d, g, mem, alloc = load("exp16/dashboard"), load("exp16/go"), load("exp16/memory"), one("exp16/memory/go.json")
src = "results/exp16/dashboard/summary.json"; rows = []
for op in ("open form", "save", "preview", "find block"):
    for n in d["summary"][op]:
        v = d["summary"][op][n]; b, a = v["before"], v["after"]
        if n in SIZES:
            rows.append([op, big(int(n)), span(b), span(a), f"{a['medianNs'] / b['medianNs']:.2f}"])
        put(f"pf.{op.replace(' ', '')}.{n}.ratio", a["medianNs"] / b["medianNs"], f"median time of {op} with {n} models, all fixes against none of B, C, D", "EXP-16", src, FIXES["after"], "ratio", text=f"{a['medianNs'] / b['medianNs']:.2f}")
        for s, x in v.items():
            if s in FIXES:
                put(f"pf.{op.replace(' ', '')}.{n}.{s}", x["medianNs"] / 1e6, f"median time of {op} with {n} models, {s} B, C and D", "EXP-16", src, FIXES[s], "ms", text=ms(x["medianNs"]))
table("time", rows); rows = []
for op, label in (("parse", "parse"), ("compile", "compile"), ("decompile", "decompile"), ("ast-json", "syntax tree as JSON")):
    for n in SIZES:
        t, m = g["summary"][op][n], alloc["summary"][op][n]
        rows.append([label, big(int(n)), span(t), f"{m['bytes'] / 1e6:.3g}", big(round(m["allocs"]))])
        put(f"pf.go.{op}.{n}", t["medianNs"] / 1e6, f"median time of Go {op} with {n} models", "EXP-16", "results/exp16/go/summary.json", MAIN, "ms", text=ms(t["medianNs"]))
        put(f"pf.go.{op}.{n}.bytes", m["bytes"] / 1e6, f"memory allocated by Go {op} with {n} models", "EXP-16", "results/exp16/memory/go.json", MAIN, "MB", text=f"{m['bytes'] / 1e6:.3g}")
table("gotime", rows)
sizes = {r["models"]: r["sourceBytes"] for r in mem["runs"]}
put("pf.source.10000", sizes[10000] / 1e6, "length of a DSL text with one route of 10,000 models", "EXP-16", "results/exp16/memory/summary.json", "", "MB", text=f"{sizes[10000] / 1e6:.2g}")
for r in mem["runs"]:
    put(f"pf.mem.{r['models']}.{r['subject']}", r["heapBytes"] / 1e6, f"median heap growth of one save with {r['models']} models, {r['subject']} B, C and D", "EXP-16", "results/exp16/memory/summary.json", FIXES[r["subject"]], "MB", text=f"{r['heapBytes'] / 1e6:.3g}")
for r in load("exp16/memory-repeat")["runs"]:
    if r["models"] >= 1000 and r["subject"] == "after":
        put(f"pf.memRepeat.{r['models']}.after", r["heapBytes"] / 1e6, f"the same in the first repeat of 29 December 2026, {r['models']} models, after B, C and D", "EXP-16", "results/exp16/memory-repeat/summary.json", FIXES["after"], "MB", text=f"{r['heapBytes'] / 1e6:.3g}")
for k, what in (("load", "before"), ("loadAfter", "after")):
    put(f"pf.{k}", d[k], f"one-minute load average {what} the Dashboard timing", "EXP-16", src, "", "load", text=f"{d[k]:.1f}")
put("pf.reps", d["repetitions"], "repetitions per point", "EXP-16", src, "")

# --- EXP-17: regressions ----------------------------------------------------------------------------------------------------
rows = []
for check, label in (("unit", "Dashboard unit tests, passed"), ("types", "type check"), ("lint", "ESLint"), ("format", "Prettier, files to reformat"), ("build", "production build, first load and budget in KB"), ("go", "Go tests of `pkg/dsl` and `pkg/config`, passed")):
    cells = []
    for t, rev in (("main", MAIN), ("int", f"{MAIN} with {HEAD}")):
        s = f"results/exp17/{t}-{check}.json"
        if not (ROOT / s).exists():
            cells.append("same sources"); continue
        v = one(s[8:])
        if check in ("unit", "go"):
            f = sum(x.startswith("failed") for x in v["notPassed"])
            left = sum(x != "passed" for x in v["rerunAlone"].values()) if "rerunAlone" in v else f
            cells.append(f"{big(v['passed'] + f - left)} / {big(v['total'])}")
            for key, n, what in (("total", v["total"], "tests"), ("firstFailed", f, "failed in the full parallel run"), ("left", left, "still failing when run alone"), ("skipped", v["total"] - v["passed"] - f, "skipped")):
                put(f"rg.{t}.{check}.{key}", n, f"{label.removesuffix(', passed')}: {what}", "EXP-17", s, rev, den=v["total"])
        elif check == "format":
            cells.append(big(len(v["files"]))); put(f"rg.{t}.format", len(v["files"]), label, "EXP-17", s, rev)
        elif check == "build":
            assert v["built"]; cells.append(f"{v['firstLoadGzipKB']} / {v['budgetKB']:g}")
        else:
            assert v["exit"] == 0; cells.append("clean")
    rows.append([label, *cells])
table("regression", rows)
put("rg.new", one("exp17/int-unit.json")["total"] - one("exp17/main-unit.json")["total"], "unit tests that #9178 adds to the suite", "EXP-17", "results/exp17", HEAD)

# --- EXP-18: what is left --------------------------------------------------------------------------------------------------
c = load("exp18")["candidates"]; src = "results/exp18/summary.json"; after = {x["id"]: x for x in c if x["side"] == "after"}
ids = sorted({x["id"].split("-")[0] for x in c}, key=lambda s: int(s[1:]))
left = sorted({k.split("-")[0] for k, x in after.items() if x["reproduces"]}, key=lambda s: int(s[1:]))
put("rs.candidates", len(ids), "candidate defects", "EXP-18", src, f"{MAIN}, {HEAD}"); put("rs.left", len(left), "candidates that reproduce with all four fixes", "EXP-18", src, f"{MAIN}, {HEAD}", den=len(ids))
put("rs.notReproduced", ", ".join(k for k in ids if k not in left), "candidates that do not reproduce", "EXP-18", src, f"{MAIN}, {HEAD}", "identifiers")

# --- sizes of the patches ---------------------------------------------------------------------------------------------------
for f, p in {"A": "A-backend-9011", "B": "B-builder-9178", "C": "C-scanner-9246", "D": "D-serializer-10250"}.items():
    t = (ROOT / f"integration/patches/{p}.patch").read_text().splitlines()
    plus, minus = sum(l.startswith("+") and not l.startswith("+++") for l in t), sum(l.startswith("-") and not l.startswith("---") for l in t)
    put(f"sz.{f}.added", plus, f"production lines that {PR[f]} adds", "source", f"integration/patches/{p}.patch", PR[f]); put(f"sz.{f}.removed", minus, f"production lines that {PR[f]} removes", "source", f"integration/patches/{p}.patch", PR[f])
    put(f"sz.{f}.files", sum(l.startswith("diff ") for l in t), f"production files that {PR[f]} changes", "source", f"integration/patches/{p}.patch", PR[f])


if __name__ == "__main__":
    out = json.dumps({"numbers": numbers, "tables": tables}, indent=1, ensure_ascii=False)
    (ROOT / "report/numbers.json").write_text(out + "\n")
    print(f"{len(numbers)} numbers, {len(tables)} tables")
