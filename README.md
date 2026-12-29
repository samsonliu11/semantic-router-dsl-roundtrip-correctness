<!-- Filled by scripts/report.py from report/src/readme.template.md and report/numbers.json. Edit the template, not README.md. -->

<h1 align="center">Preserving Configuration Semantics<br>Across DSL Round Trips and Visual Editors<br>in vLLM Semantic Router</h1>

<p align="center"><strong>An empirical case study of four related defects, their fixes, and what still goes wrong</strong></p>

<p align="center">
  Samson Liu<br>
  Computing Science, Artificial Intelligence Option, University of Alberta<br>
  Technical report · Version 1.0.0 · Verified December 29, 2026<br>
  Independent research, not peer reviewed, not part of vLLM Semantic Router
</p>

<p align="center">
  <a href="#abstract">Abstract</a> |
  <a href="#main-findings">Findings</a> |
  <a href="#system-architecture">Architecture</a> |
  <a href="#method">Method</a> |
  <a href="#datasets">Datasets</a> |
  <a href="#results">Results</a> |
  <a href="#upstream-contributions">Upstream</a> |
  <a href="#remaining-limitations">Limitations</a> |
  <a href="#reproduction">Reproduction</a> |
  <a href="#downloads">Downloads</a> |
  <a href="#citation">Citation</a>
</p>

<p align="center">
  Report:
  <a href="report/report.en.md">English</a> (<a href="report/report.en.pdf">PDF</a>) |
  <a href="report/report.zh-CN.md">简体中文</a> (<a href="report/report.zh-CN.pdf">PDF</a>) |
  <a href="report/report.zh-TW.md">繁體中文</a> (<a href="report/report.zh-TW.pdf">PDF</a>)
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-blue"></a>
  <a href="https://github.com/samsonliu11/semantic-router-dsl-roundtrip-correctness/releases/tag/v1.0.0"><img alt="Release: v1.0.0" src="https://img.shields.io/badge/Release-v1.0.0-blue"></a>
  <a href="REPRODUCIBILITY.md"><img alt="Reproducibility: documented" src="https://img.shields.io/badge/Reproducibility-documented-blue"></a>
</p>

---

## Abstract

[vLLM Semantic Router](https://github.com/vllm-project/semantic-router) keeps one routing configuration as YAML, as text in its own
language (DSL), as a syntax tree, as JSON, and as the state of a visual form. Each conversion can drop or change a setting. This
repository studies four such defects and their fixes, by running the original Go and TypeScript code of nine upstream revisions against
an independent generator.

The four defects are separate, although they look alike. Before the fixes, raising a route's priority in the visual editor changed model
settings without any error in 59 of 300 generated documents, and made 174 unreadable. With all four
fixes, neither happens in 2,100 edits. Other defects remain: 18 of the 19 candidates in this
report still reproduce, and the list is not complete.

> [!IMPORTANT]
> The author of this study wrote the four fixes. **One of them, [#9178](https://github.com/vllm-project/semantic-router/pull/9178), was still
> open on 29 December 2026.** Most documents here are generated and much denser than real configurations, so their failure rates are not
> rates for users.

| Case | Issue | Fix | Defect | State on 29 December 2026 |
| --- | --- | --- | --- | --- |
| A | [#8978](https://github.com/vllm-project/semantic-router/issues/8978) | [#9011](https://github.com/vllm-project/semantic-router/pull/9011) | a YAML round trip loses `reasoning_description` | merged |
| B | [#9013](https://github.com/vllm-project/semantic-router/issues/9013) | [#9178](https://github.com/vllm-project/semantic-router/pull/9178) | a save in the visual editor loses `reasoning_description` and `rung` | **open**, approved |
| C | [#9174](https://github.com/vllm-project/semantic-router/issues/9174) | [#9246](https://github.com/vllm-project/semantic-router/pull/9246) | braces in strings and comments break the search for a block's end | merged |
| D | [#10102](https://github.com/vllm-project/semantic-router/issues/10102) | [#10250](https://github.com/vllm-project/semantic-router/pull/10250) | the preview shows something else than what is saved | merged |

## Main findings

| Question | Answer | Report |
| --- | --- | --- |
| Which conversion loses what? | Each step lost exactly the settings missing from its own hand-written list. | [11.1](report/report.en.md#111-reproduction-and-backend-round-trip-rq1) |
| Can an unrelated edit change model settings silently? | Yes, before the fixes. After them, still in 8 of 95,000 generated documents, all with Windows line ends. | [11.2](report/report.en.md#112-unrelated-edits-rq2), [11.6](report/report.en.md#116-generated-documents-rq2-rq7) |
| Did the preview show what was saved? | No: 5,508 of 6,156 comparable cases differed (89.5%). Now none does. | [11.3](report/report.en.md#113-preview-and-saved-text-rq3-rq5) |
| Is a matching preview enough? | **No.** With one shared serializer, preview and save agreed and both had lost the same 28,350 values. | [11.3](report/report.en.md#113-preview-and-saved-text-rq3-rq5) |
| Are all fixes needed? | Yes. Only with A, B and C are all 2,000 random configurations intact, and only D repairs the preview. | [12.1](report/report.en.md#121-sixteen-combinations) |
| Is the problem solved? | **Not completely.** An edit fails on 1,959 of 80,000 valid documents (2.4%), mostly because the editor does not find the block. | [15](report/report.en.md#15-failure-cases-and-remaining-defects) |

![Outcome of a priority edit, by revision](figures/fig08_edits.png)

*300 generated documents, one priority edit each. Fixing C removed the errors and exposed the silent losses that B then removed.*

## Motivation

An operator opens this route in the visual editor and changes only its priority:

```
MODEL "qwen3-8b" (reasoning = false, reasoning_description = "Prefer fast, direct answers.", rung = 1)
```

| | Saved text |
| --- | --- |
| Before B | `MODEL "qwen3-8b" (reasoning = false)` |
| After B | `MODEL "qwen3-8b" (reasoning = false, reasoning_description = "Prefer fast, direct answers.", rung = 1)` |

The shorter text is valid and loads without a warning. The model has lost its place on the route's ladder.

## System architecture

![Where a model reference travels, and where each case damaged it](figures/fig01_architecture.png)

*The path of a model reference. The letters mark the steps that the four cases concern.*

The editor does not print the whole document. It searches the text for one route and replaces its statements by what the form holds. A
setting that the form does not know is gone.

## Bug discovery

![Timeline of the four cases](figures/fig02_timeline.png)

Zi-Yi-Ming reported A. The author found B by following A's setting into the Dashboard, and C while testing B. guan404ming noticed D in a
review of B. **This is the order of discovery, not a chain of causes.** None of the four causes another.
[Section 5](report/report.en.md#5-bug-discovery-and-historical-reconstruction) separates direct causes, defects that hide others,
dependencies, and mere conflicts in the same lines.

## Method

- **Original code.** Each upstream revision's Go package and Dashboard modules run unchanged.
- **Independent oracle.** The generator builds a document as data, so it knows every value and every block boundary.
- **Controls.** The main checks also run on the code before each fix, and 25 deliberate faults test the tests.
- **Ablation.** All 16 combinations of the four fixes on one common base.
- **Scope.** The nine settings of a model reference, and the search for, name, description, priority and condition of a route. The report
  draws no conclusions about other settings.
- **Plan first.** The plan was frozen after the first of eighteen experiments. [All later changes](evidence/changes-after-freeze.md) are listed.

A populated value is kept, lost, altered or unreadable. The [formal model](report/report.en.md#6-formal-model-and-mathematical-analysis)
defines these and shows what a later step cannot repair.

## Datasets

| Population | Size | Kind |
| --- | ---: | --- |
| Historical matrix, without the two settings of B | 3,240 | complete grid |
| Historical compatibility cases, with both | 243 | complete grid |
| New grid, nine settings | 19,440 | complete grid |
| Strings, historical + random | 5,451 + 18,199 | list + sample |
| Generated documents | 100,000 | sample, 5 seeds |
| Configurations for the ablation | 2,000 | sample |
| Distinct configurations of the upstream repository that load | 162 | census |

The populations overlap and are never added up. [datasets/README.md](datasets/README.md) describes them. The upstream files are not copied
here; the repository holds their checksums.

## Results

### Which fixes are needed

| Fixes | Intact | Silent change | Refused | Edit dropped | Values lost | Values unreadable | Preview differs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| none | 111 | 1,795 | 94 | 80 | 6,487 | 2,307 | 1,907 |
| A | 485 | 1,233 | 282 | 184 | 2,700 | 7,639 | 1,907 |
| B | 150 | 1,756 | 94 | 80 | 5,318 | 2,307 | 1,907 |
| C | 128 | 1,872 | 0 | 0 | 6,725 | 0 | 1,907 |
| D | 111 | 1,795 | 94 | 80 | 6,487 | 2,307 | 0 |
| AB | 1,707 | 11 | 282 | 184 | 155 | 7,639 | 1,907 |
| AC | 354 | 1,646 | 0 | 0 | 3,428 | 0 | 1,907 |
| AD | 485 | 1,233 | 282 | 184 | 2,700 | 7,639 | 0 |
| BC | 167 | 1,833 | 0 | 0 | 5,556 | 0 | 1,907 |
| BD | 150 | 1,756 | 94 | 80 | 5,318 | 2,307 | 0 |
| CD | 128 | 1,872 | 0 | 0 | 6,725 | 0 | 0 |
| ABC | 2,000 | 0 | 0 | 0 | 0 | 0 | 1,907 |
| ABD | 1,707 | 11 | 282 | 184 | 155 | 7,639 | 0 |
| ACD | 354 | 1,646 | 0 | 0 | 3,428 | 0 | 0 |
| BCD | 167 | 1,833 | 0 | 0 | 5,556 | 0 | 0 |
| ABCD | 2,000 | 0 | 0 | 0 | 0 | 0 | 0 |

Each of 2,000 random configurations is decompiled, edited in the form, saved, compiled and merged.

### Preview against saved text

| Population | State | Cases | Same text | Both readable | Same references | Preview refused | Save refused | Values lost, preview | Values lost, save |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| historical, seven attributes | before D | 3,240 | 54 | 1,026 | 108 | 1,620 | 1,350 | 2,970 | 0 |
| historical, seven attributes | after D | 3,240 | 3,240 | 3,240 | 3,240 | 0 | 0 | 0 | 0 |
| historical, seven attributes | after B | 3,240 | 3,240 | 3,240 | 3,240 | 0 | 0 | 0 | 0 |
| historical, compatibility | before D | 243 | 0 | 108 | 0 | 81 | 81 | 702 | 378 |
| historical, compatibility | after D | 243 | 243 | 243 | 243 | 0 | 0 | 567 | 567 |
| historical, compatibility | after B | 243 | 243 | 243 | 243 | 0 | 0 | 0 | 0 |
| new, all nine attributes | before D | 19,440 | 648 | 6,156 | 648 | 9,720 | 8,100 | 30,294 | 15,120 |
| new, all nine attributes | after D | 19,440 | 19,440 | 19,440 | 19,440 | 0 | 0 | 28,350 | 28,350 |
| new, all nine attributes | after B | 19,440 | 19,440 | 19,440 | 19,440 | 0 | 0 | 0 | 0 |

### In the project's own files

Before B, 76 of 722 edits lost a value, in 10 of 176 texts. After B none does. Without A, a round trip of the
162 configurations loses 3 of the 1,531 values in their model references, with A none.

### Browser and regressions

The editor's own browser tests pass in 100 of 100 runs with all fixes and fail without them. The Dashboard's 2,118 unit tests pass, and
the type check and ESLint are clean. The regression rate against unmodified `main` is 0.

## Upstream contributions

The author wrote [#9011](https://github.com/vllm-project/semantic-router/pull/9011), [#9178](https://github.com/vllm-project/semantic-router/pull/9178),
[#9246](https://github.com/vllm-project/semantic-router/pull/9246) and [#10250](https://github.com/vllm-project/semantic-router/pull/10250). Others made these possible:

| Who | Contribution |
| --- | --- |
| Zi-Yi-Ming | reported A, accepted B and C, proposed to handle D apart from B |
| DsThakurRawat | opened the first fixes for A ([#8979](https://github.com/vllm-project/semantic-router/pull/8979)) and for half of B ([#9015](https://github.com/vllm-project/semantic-router/pull/9015)), reproduced the loss of `rung` |
| guan404ming | noticed that preview and save repeat one list, and proposed the shared serializer |
| Bevisy | confirmed D from the source |
| wilsonwu | wrote [#9250](https://github.com/vllm-project/semantic-router/pull/9250), whose number format D uses |

### Follow-up reports

These are open reports of remaining defects, **not fixes**. On 29 December 2026 none was accepted or assigned, and no fix had been submitted.

| Issue | Defect |
| --- | --- |
| [#10438](https://github.com/vllm-project/semantic-router/issues/10438) | a round trip replaces settings of a route's models by those of its candidate iteration |
| [#10443](https://github.com/vllm-project/semantic-router/issues/10443) | the Builder reports "Saved" for an edit that it did not write |
| [#10444](https://github.com/vllm-project/semantic-router/issues/10444) | the Builder misses valid block headers, or edits text inside a string |
| [#10445](https://github.com/vllm-project/semantic-router/issues/10445) | the preview hides an empty model row that the save writes |

The DSL, its compiler and the Dashboard are the work of the vLLM Semantic Router project. [references/upstream.md](references/upstream.md) links every statement.

## What did not work

- **Our hypothesis for silent changes failed.** At least one rare case remains after all fixes.
- **Whole routes still differ.** The preview shortens white space in 321 of 5,000 conditions.
- **A supposed conflict was none.** We had noted that B collided with C. A repeated merge shows that it collided with #9250.
- **Our grid missed a fault** that the project's own test finds.

## Remaining limitations

- The editor still finds a block's header with a regular expression. Indented routes, comments after a recipe's header and unusual escapes
  in names make it miss the block, and the edit is dropped.
- If a candidate iteration lists the same models as its route, a round trip can overwrite `reasoning`, `effort`, `mode` and `weight`.
- In the tested revision, unknown options in the DSL are ignored without a message. [#9856](https://github.com/vllm-project/semantic-router/pull/9856) by Bevisy was merged on
  29 December 2026 and reports them. It is not tested here.
- The study covers nine settings of model references in one project, on one operating system. It did not test routing decisions.
- The literature search was not systematic.

[Section 15](report/report.en.md#15-failure-cases-and-remaining-defects) lists the 18 remaining defects and limits that this
study covers, and [Section 17](report/report.en.md#17-threats-to-validity) the threats to validity.

## Installation

| For | Needed |
| --- | --- |
| Checking the results | Python 3.12, Node 25 |
| Running the experiments | Go 1.25, git, about 1.5 GB of disk; 6 GB for the browser and regression experiments |
| PDFs | XeLaTeX, Times New Roman, Menlo, Songti SC and TC |

```bash
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
```

Tested on macOS only.

## Reproduction

Check every number, table and report against the recorded results:

```bash
scripts/verify.sh
```

Build the upstream revisions and run the experiments again:

```bash
npm ci && scripts/setup.sh core && experiments/run_all.sh core
```

[REPRODUCIBILITY.md](REPRODUCIBILITY.md) lists versions, seeds, times and the full workflow. [BUILD.md](BUILD.md) explains the build.

**Traceability.** The results in the reports and in this page are filled in from [report/numbers.json](report/numbers.json), which names for
each its unit, denominator, source file, revision and experiment. [scripts/audit.py](scripts/audit.py) recounts them from raw rows with
separate code. [evidence/publication-audit.md](evidence/publication-audit.md) records the final audit.

<details>
<summary><strong>Repository contents</strong></summary>

| Path | Contents |
| --- | --- |
| `report/`, `figures/`, `references/` | reports, their sources, figures, literature, upstream history |
| `src/oracle/`, `src/harness/`, `src/refparser/` | Go program around the upstream package, harness for Go and TypeScript, independent reader for the audit |
| `algorithms/` | generator, metrics, reduction of failing inputs |
| `experiments/`, `scripts/` | plan and experiments, build, figures, reports, audits |
| `datasets/` | historical and generated inputs, checksums of the upstream configurations |
| `results/`, `evidence/` | raw rows and summaries; timeline, revisions, changes to the plan |
| `integration/` | the four production patches |
| `tests/` | tests of the generator, the metrics and the independent reader |

</details>

## Downloads

[Release v1.0.0](https://github.com/samsonliu11/semantic-router-dsl-roundtrip-correctness/releases/tag/v1.0.0):

| File | Contents |
| --- | --- |
| [report.en.pdf](https://github.com/samsonliu11/semantic-router-dsl-roundtrip-correctness/releases/download/v1.0.0/report.en.pdf) | report, English |
| [report.zh-CN.pdf](https://github.com/samsonliu11/semantic-router-dsl-roundtrip-correctness/releases/download/v1.0.0/report.zh-CN.pdf) | report, Simplified Chinese |
| [report.zh-TW.pdf](https://github.com/samsonliu11/semantic-router-dsl-roundtrip-correctness/releases/download/v1.0.0/report.zh-TW.pdf) | report, Traditional Chinese |
| [semantic-router-dsl-roundtrip-correctness-v1.0.0.zip](https://github.com/samsonliu11/semantic-router-dsl-roundtrip-correctness/releases/download/v1.0.0/semantic-router-dsl-roundtrip-correctness-v1.0.0.zip) | this repository |
| [SHA256SUMS](https://github.com/samsonliu11/semantic-router-dsl-roundtrip-correctness/releases/download/v1.0.0/SHA256SUMS) | hashes of the files of the release |

The [SHA256SUMS](SHA256SUMS) in this repository has the hash of every file here. `scripts/package.sh 1.0.0` builds the archive and checks an
extracted copy.

## References

The report cites 26 sources, listed in [references/references.md](references/references.md). Closest to this work:

- J. N. Foster et al. Combinators for bidirectional tree transformations. *ACM TOPLAS*, 2007. [doi:10.1145/1232420.1232424](https://doi.org/10.1145/1232420.1232424)
- T. Rendel, K. Ostermann. Invertible syntax descriptions: unifying parsing and pretty printing. *Haskell Symposium*, 2010. [doi:10.1145/1863523.1863525](https://doi.org/10.1145/1863523.1863525)
- T. Xu et al. Do not blame users for misconfigurations. *SOSP*, 2013. [doi:10.1145/2517349.2522727](https://doi.org/10.1145/2517349.2522727)
- Y. Zhang et al. Understanding and Detecting Software Upgrade Failures in Distributed Systems. *SOSP*, 2021. [doi:10.1145/3477132.3483577](https://doi.org/10.1145/3477132.3483577)

## Citation

```bibtex
@techreport{liu2026dslroundtrip,
  title       = {Preserving Configuration Semantics Across {DSL} Round Trips and Visual Editors in {vLLM} Semantic Router},
  author      = {Liu, Samson},
  institution = {Independent research},
  year        = {2026},
  month       = dec,
  note        = {Version 1.0.0},
  url         = {https://github.com/samsonliu11/semantic-router-dsl-roundtrip-correctness}
}
```

Metadata is in [CITATION.cff](CITATION.cff).

## License

[MIT](LICENSE), except for the material listed in [LICENSES.md](LICENSES.md): the upstream patches are Apache-2.0. Corrections are welcome; see
[CONTRIBUTING.md](CONTRIBUTING.md).

Claude, an AI model by Anthropic, was used for programming, analysis and drafting under the author's direction.
