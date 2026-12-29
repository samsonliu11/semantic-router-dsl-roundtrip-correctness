"""Recounts the cited numbers that scripts/audit.py can check for arithmetic only, from new answers of the programs under test.

scripts/raw_answers.mjs writes the answers down without judging them. The judgement here shares no code with the harness: it has a
lexer of its own (src/refparser), its own comparison of settings, and reads YAML with js-yaml instead of the Go library.
Usage: recount.sh
"""
import array, collections, gzip, json, os, re, subprocess, sys
from pathlib import Path
R, D, LIB = Path(__file__).resolve().parent.parent, Path(os.environ["DUMP"]), os.environ["YAML"]
sys.path.insert(0, str(R / "src/refparser"))
import route
N = json.loads((R / "report/numbers.json").read_text())["numbers"]
ok, bad = [], []
def same(key, value):
    p = N[key]["value"]
    (ok if p == value or isinstance(value, float) and abs(p - value) < 1e-12 else bad).append((key, p, value))
def rows(name): return (json.loads(l) for l in open(D / f"{name}.jsonl"))
def units(s): return "".join(map(chr, array.array("H", s.encode("utf-16-le", "surrogatepass"))))
def lex(s):
    out, i = [], 0
    while i < len(s):
        m = route.TOKEN.match(s, i)
        if not m: return None
        if m.lastgroup != "skip" or s[i] == "#": out.append((m.lastgroup, m[0], i))
        i = m.end()
    return out
def blocks(s):
    """Top-level blocks as (start, end, has a brace in a string or a comment)."""
    t = lex(s)
    if t is None: return None
    out, depth, start, hard = [], 0, None, False
    for kind, text, at in t:
        if kind == "skip" or kind == "string":
            hard |= "{" in text or "}" in text
            if kind == "skip" or start is not None: 
                if kind == "skip" and start is None: hard = False
                continue
        if text == "{" and kind == "mark": depth += 1
        elif text == "}" and kind == "mark":
            depth -= 1
            if depth == 0 and start is not None: out.append((start, at + 1, hard)); start, hard = None, False
        elif depth == 0 and start is None: start, hard = at, False
    return out
filled = lambda v: v is False or v not in (None, "", 0)
KEYS = ["model", "reasoning", "effort", "mode", "reasoningDescription", "lora", "paramSize", "weight", "rung"]
vals = lambda r: {k: r[k] for k in KEYS if filled(r.get(k)) and r.get(k) is not None}
eq = lambda a, b: type(a) is bool and a is b or type(a) is not bool and type(b) is not bool and a == b
def score(want, got):
    c = collections.Counter()
    for i, w in enumerate(want):
        have = vals(got[i]) if got and i < len(got) else {}
        for k, v in vals(w).items(): c["expected"] += 1; c["lost" if k not in have else "kept" if eq(v, have[k]) else "altered"] += 1
    c["extra"] += max(0, len(got or []) - len(want))
    return c

# EXP-06
c = collections.Counter()
for d in rows("blocks"):
    s = units(d["src"]); mine = blocks(s); spans = [(b["start"], b["end"]) for b in d["spans"]]
    c["docs"] += 1; c["agree"] += [tuple(x) for x in d["go"]] == spans; assert [x[:2] for x in mine] == spans
    for b, m in zip(d["spans"], mine):
        if b["kind"] != "recipe":
            c["blocks"] += 1; c["hard"] += m[2]
            t = lex(s[m[0]:m[1]]); head = next(x for k, x, _ in (t[1:] if b["kind"] == "route" else t[2:]) if k in ("ident", "string"))
            odd = b["kind"] == "route" and head != b["name"] and head != json.dumps(b["name"], ensure_ascii=False)
            c["odd"] += odd and not m[2]; c["oddall"] += odd
same("bl.documents", c["docs"]); same("bl.goAgreesWithGenerator", c["agree"]); same("bl.blocks", c["blocks"]); same("bl.blocksWithSpecialBraces", c["hard"]); same("bl.before.C.plainBlocks", c["blocks"] - c["hard"]); same("bl.before.C.plainNotFound", c["odd"]); same("cs.headers", c["oddall"]); same("bl.after.C.headerNotFound", c["oddall"])
c = collections.Counter()
for d in rows("broken"):
    c["docs"] += 1; c["rejected"] += bool(d["goErrors"])
    for side, found in zip(("before", "after"), d["found"]):
        for b, f in zip(d["spans"], found):
            if b["kind"] == "recipe": continue
            assert not isinstance(f, str)
            c[side, "given" if f else "refused"] += 1
            if f: c[side, "right"] += f[0] == b["start"] and f[0] + len(units(f[1].rstrip())) == b["end"]
same("ml.documents", c["docs"]); same("ml.rejected", c["rejected"]); same("ml.after.refused", c["after", "refused"]); same("ml.after.spanGiven", c["after", "given"])
same("ml.before.spanGiven", c["before", "given"]); same("ml.before.spanStillRight", c["before", "right"])

# EXP-07: the saved text itself, read as a decimal
w = list(rows("weights")); same("wt.random", len(w))
for v, t in w:  # JSON integers above 2**53 stand for a double
    m = re.search(r"weight = ([+-]?[0-9.]+)\)", t); assert (float(m[1]) if m else 0.0) == float(v), (v, t)
# EXP-08
same("rt.routes", sum(bool(blocks(units(d["saved"])) and blocks(units(d["view"]))) for d in rows("routes")))
SPACE = "\\t\\n\\v\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff"  # what \\s means in JavaScript
odd = re.compile(rf"[{SPACE}]{{2,}}|(?! )[{SPACE}]")
same("cs.conditions", sum(any(odd.search(x) for x in re.findall(r'"(?:[^"\\]|\\.)*"', (re.search(r"^  WHEN (.*?)(?=\n\n|\n\}|\Z)", d["saved"], re.M | re.S) or [0, ""])[1], re.S)) for d in rows("routes")))
# EXP-05
k = n = 0
for d in rows("literals"):
    n += 1; got = route.read(re.sub(r"\n\n+", "\n", d["saved"])); k += got[0].get("reasoningDescription", "") == route.unquote(d["literal"])
same("st.literals", n); same("st.literals.kept", k)
# EXP-10
c = collections.Counter()
def refs_of(text):
    s, out = units(text), []
    for a, b, _ in blocks(s):
        if s.startswith("ROUTE", a):
            body = array.array("H", map(ord, s[a:b])).tobytes().decode("utf-16-le")
            t = route.tokens(body); i = [x[1] for x in t].index("MODEL"); item = []; depth = 0
            for kind, x in t[i + 1:]:
                if x == "(" and kind == "mark": depth += 1
                if x == ")" and kind == "mark": depth -= 1
                if kind == "end" or depth == 0 and (x == "}" and kind == "mark" or kind == "ident" and x.isupper()): break
                if x == "," and kind == "mark" and depth == 0: out.append(item); item = []
                else: item.append((kind, x))
            out.append(item)
    return out
def as_ref(item):
    name = item[0][1]; r = {"model": route.unquote(name) if name[0] == '"' else name}; raw = []
    for i in range(1, len(item) - 1):
        if item[i][1] == "=" and item[i][0] == "mark":
            key, (kind, v) = item[i - 1][1], item[i + 1]; raw.append(f"{key} = {v}"); r[route.NAMES.get(key, key)] = route.unquote(v) if kind == "string" else v == "true" if v in ("true", "false") else float(v)
    return r, sorted(raw)
for d in rows("languages"):
    g, t = refs_of(d["go"]), refs_of(d["ts"])
    assert len(g) == len(t) == 500, (len(g), len(t))
    for want, a, b in zip(d["refs"], g, t):
        (ra, sa), (rb, sb) = as_ref(a), as_ref(b); c["n"] += 1
        x, y, z = vals(ra), vals(rb), vals(want); c["equal"] += x == y == z; c["spelling"] += sa == sb
same("xl.references", c["n"]); same("xl.equal", c["equal"]); same("xl.spelling", c["spelling"])
c = collections.Counter()
for src, accepted, go, ts in rows("soup"):
    mine = lex(units(src)) is not None; c["n"] += 1; c["mine"] += mine; c["go"] += accepted; c["split"] += mine != bool(accepted)
    if accepted: c["agree"] += go == ts
same("xl.soup", c["n"]); same("xl.soup.accepted", c["mine"]); assert not c["split"] and c["agree"] == c["go"]

# EXP-02, from the values of each case
c = collections.Counter()
for l in gzip.open(R / "results/exp02/cases.jsonl.gz", "rt"):
    r = json.loads(l)
    if r["subject"] != "main-noA": continue
    other = {"model": "model-b", "reasoning": True, "reasoningDescription": "Second model"}
    if r["place"] == "modelRefs": c["refs"] += len(vals({**r["ref"], "reasoning": r["ref"].get("reasoning", False)})) + len(vals({**other, "rung": r["rung2"], "paramSize": "8b"}))
    else: c["iter"] += len(vals(r["ref"])) + len(vals(other))
same("be.refs.without.expected", c["refs"]); same("be.iter.without.expected", c["iter"])

# EXP-12: YAML read by js-yaml, not by the Go library
def yaml(texts):
    code = "const y=await import(process.env.LIB);const p=(y.default??y);let s='';for await(const c of process.stdin)s+=c;console.log(JSON.stringify(JSON.parse(s).map(t=>(p.parse?p.parse(t):p.load(t)))))"
    p = subprocess.run(["node", "--input-type=module", "-e", code], input=json.dumps(texts), capture_output=True, text=True, env={**os.environ, "LIB": LIB}); p.returncode and sys.exit(p.stderr[:900]); return json.loads(p.stdout)
real = list(rows("real")); seen, used = set(), []
for d in real:
    b = d["with"]["before"]
    if d["with"]["stage"] == "load" or not b or not any(x["refs"] for x in b): continue
    key = d["with"]["name"]
    if key not in seen: seen.add(key); used.append(d)
allrefs = [r for d in used for x in d["with"]["before"] for r in x["refs"]]
for a in ("reasoningDescription", "rung"):
    k = sum(filled(r.get(a)) and r.get(a) is not None for r in allrefs); same(f"rw.share.{a}", k / len(allrefs)); assert (N[f"rw.share.{a}"]["numerator"], N[f"rw.share.{a}"]["denominator"]) == (k, len(allrefs))
def dig(o, out):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == "modelRefs" and isinstance(v, list): out += v
            dig(v, out)
    elif isinstance(o, list): [dig(x, out) for x in o]
    return out
raw = [r for t in yaml([(Path(os.environ["BUILD"]) / "real" / d["file"]).read_text() for d in used]) for r in dig(t, [])]
print("raw YAML of the used files:", len(raw), "references,", sum("rung" in r for r in raw), "with rung,", sum("reasoning_description" in r for r in raw), "with reasoning_description; loaded", len(allrefs))
c = collections.Counter()
for d in used:
    for side in ("with", "without"):
        a = d[side]; s = collections.Counter()
        for i, x in enumerate(a["before"]): s += score(x["refs"], a["after"][i]["refs"] if a["after"] else [])
        c[side, "intact"] += bool(a["after"]) and not s["lost"] + s["altered"] + s["extra"]; c[side, "expected"] += s["expected"]
        c[side, "lost"] += s["lost"] if a["after"] else 0
same("rw.with.intact", c["with", "intact"]); same("rw.without.expected", c["without", "expected"]); same("rw.without.lost", c["without", "lost"])
s = collections.Counter(); names = {d["file"] for d in used}
for d in rows("edits"):
    if d["file"] not in names and not d["file"].endswith(".dsl"): continue  # duplicates of a used file
    if d["got"] is None: s["unread"] += 1
    for i, w in enumerate(d["want"]): s += score(w, d["got"][i] if d["got"] and i < len(d["got"]) else [])
print("edits:", dict(s))
same("rw.b.beforeB.expected", s["expected"]); same("rw.b.beforeB.lost", s["lost"])
# EXP-16: the length of the text; EXP-01: the published reproductions; EXP-18: candidates without any reproducing form
text = "SIGNAL keyword urgent {\n  keywords: [\"now\"]\n  operator: \"OR\"\n}\n\nROUTE r (description = \"ladder\") {\n  PRIORITY 1\n\n  WHEN keyword(\"urgent\")\n\n  MODEL " + ",\n        ".join(f'"model-{i}" (mode = "enabled", reasoning = {"false" if i % 2 else "true"}, effort = "high", reasoning_description = "Prefer \\"fast\\" answers.", lora = "adapter", weight = 0.25, rung = {i + 1})' for i in range(10000)) + "\n\n  RETENTION { move: \"up\" }\n}\n"
same("pf.source.10000", len(text) / 1e6)
b = [json.loads(l)["bytes"] for l in open(D / "bench.jsonl") if '"op":"parse"' in l]; assert all(f"{x / 1e6:.3g}" == N["pf.go.parse.10000.bytes"]["text"] for x in b), b; ok.append(("pf.go.parse.10000.bytes", b, ""))
rep = json.loads((D / "out/exp01/summary.json").read_text())["reproductions"]
rep = [x for x in rep if not (x["issue"] == 8978 and "Description" not in json.dumps(x["expected"]))]
for role in ("before", "after"): same(f"rep.{role}.n", sum(x["role"].startswith(role) for x in rep))
assert all(x["holds"] == (not x["role"].startswith("before")) for x in rep)
left = collections.defaultdict(bool)
for x in json.loads((D / "out/exp18/summary.json").read_text())["candidates"]:
    if x["side"] == "after": left[x["id"].split("-")[0]] |= x["reproduces"]
same("rs.notReproduced", ", ".join(k for k, v in left.items() if not v)); print("candidates", len(left), "left", sum(left.values()))
c = collections.Counter()
for seed in range(11001, 11006):
    for l in open(D / f"documents-{seed}.jsonl"):
        d = json.loads(l); invalid = d["i"] % 20 == 19; c["invalid" if invalid else "readable"] += 1
        if invalid: assert d["got"] is None; continue
        num = lambda r: {k: v if isinstance(v, (bool, str)) else float(v) for k, v in vals(r).items()}
        f = lambda rs: [(*r[:4], [num(x) for x in r[4]]) for r in rs]
        c["misread"] += d["got"] is None or f(d["want"]) != f(d["got"])
for k in ("invalid", "readable", "misread"): same(f"pb.{k}", c[k])
print(f"{len({k for k, *_ in ok})} numbers recounted from new answers and equal" + "".join(f"\nDIFFERENT {x}" for x in bad))
cited = {k for p in (R / "report/src").glob("*.md") for k in re.findall(r"\{\{(.+?)\}\}", p.read_text()) if ":" not in k and k != "references"}
print("cited, but not counted here:", ", ".join(k for k in ("pf.load", "pf.loadAfter", "rg.main.format") if k in cited), "(two loads of the machine, and Prettier: suites.sh main format)")
sys.exit(bool(bad))
