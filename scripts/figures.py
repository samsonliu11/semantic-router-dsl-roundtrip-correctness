"""Draw the figures of the report from results/ and evidence/. Usage: figures.py [NAME...]"""
import csv
import datetime as dt
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.lines import Line2D
from matplotlib.patches import FancyBboxPatch, Patch

ROOT = Path(__file__).resolve().parent.parent
INK, MUTED, GRID, GRAY, LIGHT = "#191919", "#666666", "#e6e6e6", "#a8a8a8", "#d6d6d6"
BLUE, ORANGE, AQUA, PALE = "#257de0", "#f47230", "#00b894", "#eaf3fd"
CASE = {"A": BLUE, "B": ORANGE, "C": AQUA, "D": "#6a4ce2", "": MUTED}
SEQ = LinearSegmentedColormap.from_list("blue", ["#f3f7fc", "#9cc5f4", BLUE, "#0d4a94"])
ATTRS = ["model", "reasoning", "effort", "mode", "reasoningDescription", "lora", "paramSize", "weight", "rung"]
DSL = dict(zip(ATTRS, ["model name", "reasoning", "effort", "mode", "reasoning_description", "lora", "param_size", "weight", "rung"]))
plt.rcParams.update({
    "font.family": "sans-serif", "font.sans-serif": ["Helvetica Neue", "Arial", "DejaVu Sans"], "font.size": 9, "text.color": INK,
    "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED, "axes.edgecolor": GRID, "axes.titlesize": 9.5,
    "axes.titleweight": "bold", "axes.titlelocation": "left", "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True,
    "grid.color": GRID, "grid.linewidth": .8, "axes.axisbelow": True, "lines.linewidth": 2, "xtick.major.size": 0, "ytick.major.size": 0,
    "xtick.minor.size": 0, "ytick.minor.size": 0, "savefig.dpi": 200, "savefig.bbox": "tight", "text.parse_math": False})


def load(name):
    return json.loads((ROOT / "results" / name / "summary.json").read_text())


def save(fig, name, title, keys=()):
    h = fig.get_figheight()
    top = max(a.get_position().y1 for a in fig.axes) + .22 / h
    if any(a.get_title(loc="left") for a in fig.axes):
        top += .14 / h
    if keys:
        fig.legend(handles=list(keys), loc="lower left", bbox_to_anchor=(.02, top), ncol=len(keys), frameon=False, handlelength=1.4, borderaxespad=0)
        top += .27 / h
    fig.text(.02, top, title, fontsize=12, fontweight="bold", va="bottom")
    fig.savefig(ROOT / f"figures/{name}.png", metadata={"Software": None})
    plt.close(fig)


# --- diagrams -------------------------------------------------------------------------------------------------------
def canvas(w, h, xmax=100, ymax=50, ymin=0):
    fig, ax = plt.subplots(figsize=(w, h))
    fig.subplots_adjust(0, 0, 1, 1)
    ax.set(xlim=(0, xmax), ylim=(ymin, ymax)); ax.axis("off")
    return fig, ax


def box(ax, x, y, w, h, text, sub="", fc="#ffffff", ec=GRAY, size=9, ls="-"):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0,rounding_size=1", fc=fc, ec=ec, lw=1.3, ls=ls))
    lines = sub.count("\n") + 1 if sub else 0
    ax.text(x + w / 2, y + h / 2 + (1.25 * lines if sub else 0), text, ha="center", va="center", fontsize=size, fontweight="bold", linespacing=1.15)
    if sub:
        ax.text(x + w / 2, y + h / 2 - 1.5, sub, ha="center", va="center", fontsize=7.4, color=MUTED, linespacing=1.3)


def arrow(ax, a, b, text="", dx=0, dy=1.2, color=MUTED, ls="-", rad=0, ha="center", size=7.6):
    ax.annotate("", b, a, arrowprops=dict(arrowstyle="-|>", color=color, lw=1.3, ls=ls, shrinkA=0, shrinkB=0, connectionstyle=f"arc3,rad={rad}"))
    if text:
        ax.text((a[0] + b[0]) / 2 + dx, (a[1] + b[1]) / 2 + dy, text, ha=ha, va="center", fontsize=size, color=INK, linespacing=1.25)


def mark(ax, x, y, case):
    ax.scatter([x], [y], s=190, color=CASE[case], zorder=5, edgecolors="#ffffff", linewidths=1.5)
    ax.text(x, y - .1, case, color="#ffffff", ha="center", va="center", fontsize=8.5, fontweight="bold", zorder=6)


def architecture():
    fig, ax = canvas(8.8, 4.3)
    ax.add_patch(FancyBboxPatch((0, 25.5), 100, 23, boxstyle="round,pad=0,rounding_size=1", fc="#fafafa", ec=GRID))
    ax.add_patch(FancyBboxPatch((0, .5), 100, 22, boxstyle="round,pad=0,rounding_size=1", fc="#fafafa", ec=GRID))
    ax.text(1.2, 46.4, "Router, Go (pkg/dsl, pkg/config)", fontsize=8, color=MUTED); ax.text(1.2, 20.4, "Dashboard Builder, TypeScript", fontsize=8, color=MUTED)
    box(ax, 2, 31, 15, 11, "YAML config", "modelRefs,\ncandidateIterations"); box(ax, 28, 31, 16, 11, "DSL text", "ROUTE, MODEL,\nMODEL_REFS"); box(ax, 56, 31, 15, 11, "Go AST", "ModelRef"); box(ax, 83, 31, 15, 11, "AST as JSON", "ModelRefJSON")
    arrow(ax, (17, 39), (28, 39), "Decompile"); arrow(ax, (28, 34), (17, 34), "Compile,\nmerge", dy=-2.3); arrow(ax, (44, 36.5), (56, 36.5), "Parse"); arrow(ax, (71, 36.5), (83, 36.5), "ProgramToJSON")
    box(ax, 83, 5, 15, 11, "Dashboard AST", "types/dsl.ts"); box(ax, 56, 5, 15, 11, "Form state", "RouteModelInput"); box(ax, 28, 10.6, 16, 7, "Saved ROUTE block", size=8.5); box(ax, 28, 2, 16, 7, "Preview in the form", size=8.5)
    arrow(ax, (90.5, 31), (90.5, 16), "HTTP", dx=4); arrow(ax, (83, 10.5), (71, 10.5), "astModel-\nToInput", dy=2.7); arrow(ax, (56, 12.5), (44, 14), "updateRoute", dy=1.9); arrow(ax, (56, 8.5), (44, 6), "routeDsl-\nPreview", dy=-2.9)
    arrow(ax, (36, 17.6), (36, 31), "replaces the block found by findBlock,\nthen the whole text is parsed again", dx=1.2, dy=-.5, ha="left")
    mark(ax, 22.5, 42.6, "A"); mark(ax, 77, 6.3, "B"); mark(ax, 50, 17.6, "B"); mark(ax, 34.2, 28.4, "C"); mark(ax, 26.6, 5.5, "D")
    save(fig, "fig01_architecture", "Where a model reference travels, and where each case damaged it")


def pipeline():
    fig, ax = canvas(8.8, 2.5, ymax=28.5)
    names = [("c", "configuration"), ("t", "DSL text"), ("a", "abstract\nsyntax tree"), ("j", "JSON"), ("f", "form state")]
    for i, (n, s) in enumerate(names):
        box(ax, 2 + 20.5 * i, 17, 12, 10, n, s, size=11)
    for i, f in enumerate(["Dec", "Par", "Jsn", "Opn"]):
        arrow(ax, (14 + 20.5 * i, 22), (22.5 + 20.5 * i, 22), f, dy=1.7, size=9)
    box(ax, 63.5, 1.5, 12, 8, "t′", "saved text", size=11); box(ax, 84, 1.5, 12, 8, "v", "preview", size=11); box(ax, 2, 1.5, 12, 8, "c′", "deployed\nconfiguration", size=11)
    arrow(ax, (87, 17), (75.5, 8), "Sav", dx=-2.5, dy=1.2, size=9); arrow(ax, (90, 17), (90, 9.5), "Prv", dx=3, dy=0, size=9); arrow(ax, (63.5, 5.5), (14, 5.5), "Com, then merge into c", dy=1.6, size=9)
    arrow(ax, (28.5, 17), (63.5, 8.5), "t is input as well", dy=1.8, dx=2, color=GRAY, ls="--", size=8)
    save(fig, "fig04_pipeline", "The transformations, in the order an edit applies them")


def losses():
    """Outcome of every attribute at every step before the fixes, from EXP-02, 04, 05 and 07."""
    b = load("exp02")["subjects"]["73c381109"]["stages"]["modelRefs/merged configuration"]["byAttribute"]
    grid = {k: load(f"exp04/{k}")["populations"]["grid"] for k in ("before-D", "before-B", "after-B")}
    steps = [("Backend\nbefore A", b)]
    steps += [("Saved text\nbefore D", grid["before-D"]["saved"]["byAttribute"]), ("Preview\nbefore D", grid["before-D"]["preview"]["byAttribute"]), ("Saved text\nbefore B", grid["before-B"]["saved"]["byAttribute"]),
              ("Preview\nbefore B", grid["before-B"]["preview"]["byAttribute"]), ("Both, all\nfixes", grid["after-B"]["saved"]["byAttribute"])]
    m = np.array([[(s[a]["lost"] / (s[a]["expected"] - s[a]["unreadable"])) if s[a]["expected"] > s[a]["unreadable"] else 0 for _, s in steps] for a in ATTRS])
    fig, ax = plt.subplots(figsize=(7.6, 3.9))
    ax.imshow(m, cmap=SEQ, vmin=0, vmax=1, aspect="auto"); ax.grid(False)
    ax.set_xticks(range(len(steps)), [n for n, _ in steps]); ax.set_yticks(range(len(ATTRS)), [DSL[a] for a in ATTRS]); ax.xaxis.tick_top()
    for i in range(len(ATTRS)):
        for j in range(len(steps)):
            ax.text(j, i, f"{100 * m[i, j]:.0f}%" if m[i, j] else "0", ha="center", va="center", color="#ffffff" if m[i, j] > .7 else INK if m[i, j] else MUTED, fontsize=8.5)
    ax.set_xticks(np.arange(-.5, len(steps)), minor=True); ax.set_yticks(np.arange(-.5, len(ATTRS)), minor=True); ax.grid(which="minor", color="#ffffff", lw=2)
    for s in ax.spines.values():
        s.set_visible(False)
    h = fig.get_figheight(); fig.text(.02, ax.get_position().y1 + .52 / h, "Share of populated values that were lost, where the text could be read", fontsize=12, fontweight="bold")
    fig.savefig(ROOT / "figures/fig07_losses.png", metadata={"Software": None}); plt.close(fig)


def timeline():
    with open(ROOT / "evidence/timeline.csv") as f:
        rows = list(csv.DictReader(f))
    lanes = {"A": 4, "B": 3, "C": 2, "D": 1, "": 0}
    fig, ax = plt.subplots(figsize=(8.8, 3.5))
    shape = {"issue": "o", "pull request": "s", "merge": "D", "review": "|", "integration": "^"}
    for r in rows:
        t = dt.datetime.fromisoformat(r["utc"].replace("Z", "+00:00"))
        ax.plot([t], [lanes[r["case"]]], shape[r["kind"]], ms={"review": 13, "issue": 10}.get(r["kind"], 7), mew=2 if r["kind"] == "review" else 1, color=CASE[r["case"]], mec=CASE[r["case"]] if r["kind"] == "review" else "#ffffff", zorder=4 if r["kind"] == "issue" else 3)
    when = lambda s: dt.datetime.fromisoformat(s + "+00:00")
    end = when("2026-12-29T06:00")
    for c, (a, b) in {"A": ("2026-12-15T06:51", "2026-12-16T14:33"), "B": ("2026-12-15T14:11", None), "C": ("2026-12-16T15:09", "2026-12-20T08:24"), "D": ("2026-12-16T17:10", "2026-12-27T19:34")}.items():
        ax.plot([when(a), when(b) if b else end], [lanes[c]] * 2, color=CASE[c], lw=5, alpha=.22, solid_capstyle="butt", zorder=1)
    notes = [("2026-12-15T06:51", 4, "#8978", 0, 9), ("2026-12-16T14:33", 4, "#9011 merged", 8, -3), ("2026-12-15T14:11", 3, "#9013", 0, 9), ("2026-12-16T15:25", 3, "#9178", 0, -15), ("2026-12-23T05:35", 3, "takes in #9246, #9250", 0, 9),
             ("2026-12-28T01:09", 3, "takes in #10250", 0, -15), ("2026-12-16T15:09", 2, "#9174", 0, 9), ("2026-12-17T12:28", 2, "#9246", 0, -15), ("2026-12-20T08:24", 2, "merged", 8, -3), ("2026-12-16T17:10", 1, "review remark\non #9178", 0, -22), ("2026-12-25T16:42", 1, "#10102", 0, 9),
             ("2026-12-27T07:46", 1, "#10250", 0, -15), ("2026-12-27T19:34", 1, "merged", 8, -3), ("2026-12-17T15:10", 0, "#9250 by another author merged", 8, -3), ("2026-12-28T21:20", 0, "four follow-up issues,\n#9856 by another author merged", -10, -7)]
    for t, y, s, dx, dy in notes:
        ax.annotate(s, (when(t), y), (dx, dy), textcoords="offset points", fontsize=7.8, ha="left" if dx > 0 else "right" if dx else "center", color=INK)
    ax.set_yticks([4, 3, 2, 1, 0], ["A  backend", "B  Builder form", "C  block scanner", "D  preview", "related"]); ax.set_ylim(-.6, 4.7)
    ax.set_xlim(when("2026-12-14T18:00"), when("2026-12-29T14:00")); ax.xaxis.set_major_locator(mdates.DayLocator(interval=2)); ax.xaxis.set_major_formatter(lambda v, _: f"{mdates.num2date(v).day} Dec")
    ax.grid(axis="y", visible=False)
    k = [Line2D([], [], ls="", marker=m, ms=8 if n != "review" else 12, mew=2 if n == "review" else 1, color=MUTED, label=n) for n, m in shape.items()]
    save(fig, "fig02_timeline", "December 2026: issues, fixes and reviews (UTC)", k)


def relations():
    fig, ax = canvas(8.8, 3.4, ymax=40, ymin=2)
    kinds = {"needs": (INK, "-"), "hides or reveals": (BLUE, "-"), "same lines, text conflict": (ORANGE, "--"), "found while working on": (GRAY, ":")}
    box(ax, 3, 27, 20, 11, "A  backend", "reasoning_description\n#9011, merged", ec=CASE["A"]); box(ax, 40, 27, 20, 11, "B  Builder form", "both attributes\n#9178, open", ec=CASE["B"]); box(ax, 77, 27, 20, 11, "D  preview", "one serializer\n#10250, merged", ec=CASE["D"]); box(ax, 40, 4, 20, 11, "C  block scanner", "strings and comments\n#9246, merged", ec=CASE["C"])
    box(ax, 77, 4, 20, 11, "#9250", "plain decimals,\nby wilsonwu, merged", ec=GRAY)
    def rel(a, b, kind, text="", **k): arrow(ax, a, b, text, color=kinds[kind][0], ls=kinds[kind][1], **k)
    rel((40, 35), (23, 35), "needs", "for reasoning_description,\nnot for rung", dy=2.5); rel((23, 30), (40, 30), "hides or reveals", "makes the\nform's loss visible", dy=-2.7)
    rel((60, 35), (77, 35), "found while working on", "review of B", dy=1.3); rel((77, 30), (60, 30), "same lines, text conflict", "resolved in\n9f4cf1b89", dy=-2.7)
    rel((50, 27), (50, 15), "found while working on", "work on B", dx=-1, dy=0, ha="right"); rel((77, 12.5), (60, 27.4), "same lines, text conflict", "resolved in\n48f97186f", dx=-3.5, dy=-2.2, ha="right")
    rel((13, 27), (40, 9), "hides or reveals", "descriptions with braces\nnow reach the scanner", dx=-3, dy=-2.5, ha="right"); rel((87, 15), (87, 27), "needs", "D prints weights\nwith its function", dx=1, dy=0, ha="left")
    save(fig, "fig03_relations", "How the fixes relate: four defects, not one chain", [Line2D([], [], color=c, ls=l, label=n) for n, (c, l) in kinds.items()])


def scanner():
    fig, ax = canvas(8.8, 2.4, ymax=27, ymin=2)
    box(ax, 38, 9, 24, 10, "structure", "{ adds 1, } takes 1 away;\nat 0 the block ends"); box(ax, 4, 9, 18, 10, "comment", "braces and quotes\ncount for nothing"); box(ax, 78, 9, 18, 10, "string", "braces and #\ncount for nothing")
    arrow(ax, (38, 16.5), (22, 16.5), "#", dy=1.5, size=10); arrow(ax, (22, 11.5), (38, 11.5), "line end", dy=-1.6); arrow(ax, (62, 16.5), (78, 16.5), '"', dy=1.5, size=10); arrow(ax, (78, 11.5), (62, 11.5), '" without a \\ before it', dy=-1.6)
    ax.annotate("", (92, 19), (83, 19), arrowprops=dict(arrowstyle="-|>", color=MUTED, lw=1.3, connectionstyle="arc3,rad=-.9")); ax.text(87.5, 25.2, "\\ skips the next character", ha="center", fontsize=7.6)
    ax.text(50, 3.6, "Before #9246 there was only the middle state: every brace counted.", ha="center", fontsize=8.5, color=MUTED)
    save(fig, "fig05_scanner", "The three states of the corrected block scanner")


def corrected():
    fig, ax = canvas(8.8, 3.7, ymax=42)
    for y, title in ((23, "Before"), (1, "After")):
        ax.add_patch(FancyBboxPatch((0, y), 100, 18, boxstyle="round,pad=0,rounding_size=1", fc="#fafafa", ec=GRID)); ax.text(1.4, y + 15.4, title, fontsize=9, fontweight="bold", color=MUTED)
    box(ax, 10, 27, 17, 9, "Form state", "7 attributes + family"); box(ax, 40, 33, 25, 6.4, "list in serializeRouteBody", size=8); box(ax, 40, 24.6, 25, 6.4, "list in routeDslPreview", size=8); box(ax, 78, 33, 18, 6.4, "saved MODEL", size=8.5); box(ax, 78, 24.6, 18, 6.4, "previewed MODEL", size=8.5)
    arrow(ax, (27, 33), (40, 36)); arrow(ax, (27, 30), (40, 27.8)); arrow(ax, (65, 36.2), (78, 36.2), "7 attributes, mode raw", dy=1.6, size=7.2); arrow(ax, (65, 27.8), (78, 27.8), "4 attributes", dy=1.6, size=7.2)
    box(ax, 10, 5, 17, 9, "Form state", "9 attributes + family", fc=PALE, ec=BLUE); box(ax, 40, 5, 25, 9, "serializeModelRef", "quoteDSLString, formatDslNumber", fc=PALE, ec=BLUE); box(ax, 78, 11, 18, 6.4, "saved MODEL", size=8.5); box(ax, 78, 2.6, 18, 6.4, "previewed MODEL", size=8.5)
    arrow(ax, (27, 9.5), (40, 9.5)); arrow(ax, (65, 11), (78, 14.2)); arrow(ax, (65, 8), (78, 5.8))
    save(fig, "fig06_corrected", "One serializer instead of two lists of attributes")


def evolution():
    fig, ax = canvas(8.8, 3, ymax=36, ymin=3)
    ax.plot([2, 98], [27, 27], color=GRAY, lw=2); ax.text(2, 34.8, "main", fontsize=8.5, color=MUTED)
    for x, n, s in ((6, "ce7fc153a", "base"), (30, "#9246, #9250", "scanner, decimals"), (68, "#10250", "shared serializer")):
        ax.scatter([x], [27], s=70, color=MUTED, zorder=4, edgecolors="#ffffff"); ax.text(x, 29.3, n, ha="center", fontsize=8.5, fontweight="bold"); ax.text(x, 31.8, s, ha="center", fontsize=7.6, color=MUTED)
    ax.plot([6, 14, 98], [27, 13, 13], color=CASE["B"], lw=2); ax.text(2, 15.5, "#9178", fontsize=8.5, color=INK)
    for x, n, s in ((17, "b5dfb9682", "both attributes added to the\ntypes, the form copy and\nthe serializer of the save"), (48, "48f97186f", "merge of main; conflict in the\nline that writes the weight"), (83, "9f4cf1b89", "merge of main; the two lines move\ninto serializeModelRef, so the\npreview shows them too")):
        ax.scatter([x], [13], s=90, color=CASE["B"], zorder=4, edgecolors="#ffffff"); ax.text(x + (1.6 if x > 20 else 0), 15.3, n, ha="left" if x > 20 else "center", fontsize=8.5, fontweight="bold"); ax.text(x, 10.6, s, ha="center", va="top", fontsize=7.6, color=MUTED, linespacing=1.3)
    for a, b in ((30, 48), (68, 83)):
        ax.plot([a, b], [27, 13], color=GRAY, lw=1.4, ls="--")
    for x, y, s in ((31.5, 14.1, "4 approvals, dismissed"), (69, 14.1, "2 approvals, dismissed"), (96, 10.9, "3 approvals")):
        ax.text(x, y, s, ha="center", fontsize=7.2, color=MUTED)
    save(fig, "fig16_evolution", "How pull request #9178 changed until 28 December 2026")


# --- results --------------------------------------------------------------------------------------------------------
def stacked(ax, labels, parts, total):
    """Horizontal bars. parts: list of (values, colour)."""
    left = np.zeros(len(labels))
    if not ax.yaxis_inverted():
        ax.invert_yaxis()
    for values, colour in parts:
        ax.barh(range(len(labels)), values, left=left, color=colour, height=.58, edgecolor="#ffffff", lw=1.5)
        for i, v in enumerate(values):
            if v / total > .055:
                ax.text(left[i] + v / 2, i, f"{v:,}", ha="center", va="center", fontsize=8.2, color=INK if colour in (LIGHT, ORANGE) else "#ffffff")
        left += values
    ax.set_yticks(range(len(labels)), labels); ax.set_xlim(0, total); ax.grid(axis="y", visible=False)


OUTCOMES = [Patch(color=LIGHT, label="intact"), Patch(color=BLUE, label="changed without an error"), Patch(color=ORANGE, label="saved text cannot be parsed")]


def edits():
    s = load("exp03")["subjects"]
    names = {"before all": "before all four", "after A": "after A", "before C": "after #9250", "before D": "after C", "before B": "after D", "after B": "after B"}
    rows = [s[k]["edits"]["priority"] for k in names]
    fig, ax = plt.subplots(figsize=(7.6, 2.7))
    silent, rejected = [r["silent"] for r in rows], [r["rejected"] for r in rows]
    stacked(ax, list(names.values()), [([300 - a - b for a, b in zip(silent, rejected)], LIGHT), (silent, BLUE), (rejected, ORANGE)], 300)
    ax.set_xlabel("generated documents, one priority edit each")
    save(fig, "fig08_edits", "What a priority edit did to the model references", OUTCOMES)


def preview():
    before, mid = load("exp04/before-D")["populations"], load("exp04/before-B")["populations"]
    rows, labels = [], []
    for state, d in (("before D", before), ("after D", mid)):
        for pop, n in (("matrix", 3240), ("grid", 19440)):
            v = d[pop]; bad = v["cases"] - v["comparableAST"]
            rows.append((v["sameAST"] / n, (v["comparableAST"] - v["sameAST"]) / n, bad / n)); labels.append(f"{n:,} cases, {state}")
    r = load("exp08")["subjects"]
    for k, state in (("before D", "before D"), ("before B", "after D")):
        v = r[k]; n = 5000
        rows.append(((v["comparable"] - v["differs"].get("models", 0)) / n, v["differs"].get("models", 0) / n, (n - v["comparable"]) / n)); labels.append(f"5,000 random routes, {state}")
    order = [0, 2, 1, 3, 4, 5]
    fig, ax = plt.subplots(figsize=(7.6, 2.8))
    left = np.zeros(6)
    for part, colour in enumerate((LIGHT, BLUE, ORANGE)):
        v = np.array([100 * rows[i][part] for i in order]); ax.barh(range(6), v, left=left, color=colour, height=.58, edgecolor="#ffffff", lw=1.5)
        for i, x in enumerate(v):
            if x > 5.5:
                ax.text(left[i] + x / 2, i, f"{x:.1f}%", ha="center", va="center", fontsize=8.2, color=INK if colour != BLUE else "#ffffff")
        left += v
    ax.set_yticks(range(6), [labels[i] for i in order]); ax.invert_yaxis(); ax.set_xlim(0, 100); ax.grid(axis="y", visible=False); ax.xaxis.set_major_formatter(lambda v, _: f"{v:g}%")
    save(fig, "fig09_preview", "Does the preview state the same model references as the saved text?", [Patch(color=LIGHT, label="same"), Patch(color=BLUE, label="different"), Patch(color=ORANGE, label="one of the two cannot be parsed")])


def strings():
    d = load("exp05")
    fig, axes = plt.subplots(1, 2, figsize=(8.2, 1.9), sharey=True, gridspec_kw={"wspace": .08})
    for ax, k, t in ((axes[0], "historical", "Values of the original check"), (axes[1], "random", "Random strings")):
        v = d[k]; n = v["values"]
        stacked(ax, ["mode, before D", "mode, after D", "all six, after B"], [([v["before"]["same"], v["after"]["same"], v["sixAttributes"]["same"]], LIGHT), ([v["before"]["different"], 0, 0], BLUE), ([v["before"]["rejected"], 0, 0], ORANGE)], n)
        ax.set_title(f"{t} ({n:,})"); ax.xaxis.set_major_locator(plt.MaxNLocator(5)); ax.xaxis.set_major_formatter(lambda x, _: f"{x:,.0f}")
    save(fig, "fig10_strings", "Strings written into the DSL and read back", [Patch(color=LIGHT, label="same string"), Patch(color=BLUE, label="another string"), Patch(color=ORANGE, label="text cannot be parsed")])


def drift():
    fig, axes = plt.subplots(1, 2, figsize=(8.2, 2.7), sharey=True, gridspec_kw={"wspace": .08})
    for ax, side, title, lines in ((axes[0], "backend", "Decompile and compile", (("before-A", "before A", ORANGE), ("after-A", "after A", BLUE))),
                                   (axes[1], "builder", "Builder edit and save", (("before-all", "before all four", ORANGE), ("before-B", "after A, C and D", AQUA), ("after-B", "after B", BLUE)))):
        for path, label, colour in lines:
            v = next(iter(load(f"exp09/{path}")[side].values())); n = [int(k) for k in v]
            y = [100 * x["kept"] / x["expected"] for x in v.values()]
            ax.plot(n, y, "o-", color=colour, ms=5, mec="#ffffff", clip_on=False)
            ax.annotate(f"{label}, {y[-1]:.1f}%", (n[-1], y[-1]), (0, 7 if y[-1] > 99 or y[-1] < 60 else -14), textcoords="offset points", ha="right", fontsize=8.2)
        ax.set_xscale("log"); ax.set_xticks([1, 2, 5, 10, 25, 50, 100], ["1", "2", "5", "10", "25", "50", "100"]); ax.minorticks_off(); ax.set(ylim=(0, 114), xlabel="round trips", title=title); ax.set_yticks(range(0, 101, 20)); ax.yaxis.set_major_formatter(lambda v, _: f"{v:g}%")
    save(fig, "fig11_drift", "Populated values left after repeated round trips")


def ablation():
    c = {**load("exp14/without-A")["combinations"], **load("exp14/with-A")["combinations"]}
    get = lambda s: c["".join(sorted(s)) or "none"]
    cols, rows = ["", "A", "B", "AB"], ["", "D", "C", "CD"]
    m = np.array([[get(r + k)["intact"] for k in cols] for r in rows])
    fig, ax = plt.subplots(figsize=(6.2, 2.9)); ax.imshow(m, cmap=SEQ, vmin=0, vmax=2000, aspect="auto"); ax.grid(False)
    ax.set_xticks(range(4), ["neither", "A", "B", "A and B"]); ax.set_yticks(range(4), ["neither", "D", "C", "C and D"])
    for i in range(4):
        for j in range(4):
            ax.text(j, i, f"{m[i, j]:,}", ha="center", va="center", color="#ffffff" if m[i, j] > 900 else INK)
    ax.set_xticks(np.arange(-.5, 4), minor=True); ax.set_yticks(np.arange(-.5, 4), minor=True); ax.grid(which="minor", color="#ffffff", lw=2)
    for s in ax.spines.values():
        s.set_visible(False)
    save(fig, "fig12_ablation", "Configurations left intact, of 2,000, by the fixes applied")


def mutants():
    d, g = load("exp15"), load("exp15/go")
    rows = [(m["mutant"], bool(m["killedByUnitTests"]), bool(m["killedByProperties"])) for m in d["mutants"][1:]] + [(m["mutant"], bool(m["killedByGoTests"]), bool(m["killedByGrid"])) for m in g["mutants"][1:]]
    fig, ax = plt.subplots(figsize=(6.4, 6.2)); n = len(d["mutants"]) - 1
    y = [i + (.8 if i >= n else 0) for i in range(len(rows))]
    for i, (name, *found) in zip(y, rows):
        for j, f in enumerate(found):
            ax.scatter([j], [i], s=95, marker="o", color=BLUE if f else "#ffffff", edgecolors=BLUE if f else ORANGE, linewidths=1.6, zorder=3)
    ax.set_yticks(y, [r[0] for r in rows]); ax.set_xticks([0, 1], ["project's\ntests", "this study's\nproperties"]); ax.xaxis.tick_top(); ax.set_xlim(-.6, 1.6); ax.set_ylim(max(y) + .6, -.6)
    ax.axhline(n - .1, color=GRID, lw=1); ax.text(1.65, (n - 1) / 2, "Dashboard", rotation=270, va="center", color=MUTED, fontsize=8.5); ax.text(1.65, (y[n] + y[-1]) / 2, "Go", rotation=270, va="center", color=MUTED, fontsize=8.5)
    ax.grid(axis="x", visible=False); h = fig.get_figheight(); t = ax.get_position().y1 + .45 / h
    fig.legend(handles=[Line2D([], [], ls="", marker="o", ms=9, color=BLUE, label="found"), Line2D([], [], ls="", marker="o", ms=9, mfc="#ffffff", mec=ORANGE, mew=1.6, label="not found")], loc="lower left", bbox_to_anchor=(.02, t), ncol=2, frameon=False, borderaxespad=0)
    fig.text(.02, t + .27 / h, "Which deliberate faults were found", fontsize=12, fontweight="bold"); fig.savefig(ROOT / "figures/fig13_mutants.png", metadata={"Software": None}); plt.close(fig)


def performance():
    d, g = load("exp16/dashboard")["summary"], load("exp16/go")["summary"]
    fig, axes = plt.subplots(1, 2, figsize=(8.4, 3.2), sharey=True, gridspec_kw={"wspace": .1})
    def line(ax, v, colour, label, ls="-", dy=0):
        x = [int(k) for k in v]; q = list(v.values())
        ax.plot(x, [a["medianNs"] / 1e6 for a in q], "o", ls=ls, color=colour, ms=5, mec="#ffffff"); ax.fill_between(x, [a["p5"] / 1e6 for a in q], [a["p95"] / 1e6 for a in q], color=colour, alpha=.12, lw=0)
        ax.annotate(label, (x[-1], q[-1]["medianNs"] / 1e6), (7, dy), textcoords="offset points", fontsize=8.2, va="center", annotation_clip=False)
    ends = {"save": 0, "preview": 5, "open form": 0, "find block": -5}
    for (op, dy), colour in zip(ends.items(), (BLUE, ORANGE, AQUA, "#6a4ce2")):
        for s, ls in (("before", ":"), ("after", "-")):
            line(axes[0], {k: v[s] for k, v in d[op].items()}, colour, op if s == "after" else "", ls, dy)
    for (op, dy), colour in zip({"compile": 10, "ast-json": 0, "parse": -10, "decompile": 0}.items(), (BLUE, ORANGE, AQUA, "#6a4ce2")):
        line(axes[1], g[op], colour, {"ast-json": "tree as JSON"}.get(op, op), dy=dy)
    for ax, t in zip(axes, ("Dashboard, Node.js", "Backend, Go")):
        ax.set(xscale="log", yscale="log", xlabel="models in the route", title=t, xlim=(.8, 60000 if ax is axes[0] else 60000)); ax.set_xticks([1, 10, 100, 1000, 10000], ["1", "10", "100", "1,000", "10,000"]); ax.minorticks_off()
        ax.yaxis.set_major_formatter(lambda v, _: f"{v:g} ms")
    save(fig, "fig14_performance", "Median time per operation, with the 5th to 95th percentile", [Line2D([], [], color=MUTED, ls="-", label="with all fixes"), Line2D([], [], color=MUTED, ls=":", label="without B, C and D")])


def memory():
    m, g = load("exp16/memory")["runs"], json.loads((ROOT / "results/exp16/memory/go.json").read_text())["summary"]
    fig, ax = plt.subplots(figsize=(6.2, 3))
    for s, ls in (("before", ":"), ("after", "-")):
        v = [r for r in m if r["subject"] == s]; ax.plot([r["models"] for r in v], [r["heapBytes"] / 1e6 for r in v], "o", ls=ls, color=BLUE, ms=5, mec="#ffffff")
    ax.annotate("Dashboard save", (v[-1]["models"], v[-1]["heapBytes"] / 1e6), (7, 0), textcoords="offset points", fontsize=8.2, va="center")
    for (op, dy), c in zip({"compile": 4, "decompile": 0}.items(), (ORANGE, AQUA)):
        x = [int(k) for k in g[op]]; ax.plot(x, [q["bytes"] / 1e6 for q in g[op].values()], "o-", color=c, ms=5, mec="#ffffff"); ax.annotate(f"Go {op}", (x[-1], g[op][str(x[-1])]["bytes"] / 1e6), (7, dy), textcoords="offset points", fontsize=8.2, va="center")
    ax.set(xscale="log", yscale="log", xlabel="models in the route", xlim=(.8, 60000)); ax.set_xticks([1, 10, 100, 1000, 10000], ["1", "10", "100", "1,000", "10,000"]); ax.minorticks_off(); ax.yaxis.set_major_formatter(lambda v, _: f"{v:g} MB")
    save(fig, "fig15_memory", "Memory allocated by one operation", [Line2D([], [], color=MUTED, ls="-", label="with all fixes"), Line2D([], [], color=MUTED, ls=":", label="Dashboard without B, C and D")])


ALL = [architecture, pipeline, losses, timeline, relations, scanner, edits, preview, strings, drift, ablation, mutants, performance, memory, corrected, evolution]
if __name__ == "__main__":
    (ROOT / "figures").mkdir(exist_ok=True)
    for f in ALL:
        if len(sys.argv) < 2 or f.__name__ in sys.argv[1:]:
            f()
            print(f.__name__)
