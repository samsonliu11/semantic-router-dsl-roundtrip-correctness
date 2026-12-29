# Preserving Configuration Semantics Across DSL Round Trips and Visual Editors in vLLM Semantic Router

An independent technical research report and an empirical software engineering case study of four related defects.

Samson Liu, Computing Science, Artificial Intelligence Option, University of Alberta. Version 1.0.0, 29 December 2026.

The author wrote the four fixes studied here. This work is not peer reviewed, and neither the university nor the vLLM Semantic Router project has endorsed it.

## Abstract

vLLM Semantic Router keeps one routing configuration in several forms: YAML, a text language (DSL), a syntax tree in Go, JSON, and the state of a visual form. Every conversion between them can drop or change a setting. We study four defects of this kind, reported between 15 December 2026 and 25 December 2026, and their fixes. Three fixes are merged. The fourth, pull request #9178, is approved but still open.

We run the original code of nine upstream revisions, in Go and in TypeScript, on published reproductions, exhaustive grids, 100,000 generated documents, and the 162 distinct configurations in the upstream repository that load.

- **The four defects are separate.** Each sits in another step: the Go decompiler and compiler (A), the visual form (B), the search for the end of a block (C), and the preview (D). No fix repairs the defect of another.
- **An unrelated edit could change a configuration without an error.** On 300 generated documents, raising a route's priority changed model settings silently in 59 and produced unreadable text in 174 before the fixes. With all four fixes neither happens in 2,100 edits of seven kinds.
- **Preview and saved text disagreed in 89.5%** of the 6,156 grid cases where both could be read. With one shared function they agree in all 19,440.
- **Agreement is not preservation.** After fix D and before fix B, preview and save agreed everywhere and both had lost the same 28,350 values.
- **Defects remain.** Of the 19 candidate defects in this report, 18 reproduce with all four fixes, and the list is not complete. Four follow-up issues are open upstream, without a fix so far. An edit still fails on 2.4% of the ordinary generated documents, mostly because the visual editor does not find the block it should edit.

In the project's own configuration files the lost settings are rare: 76 of 722 edits, in 10 of 176 texts, lost a value before fix B.

## 1. Introduction

A configuration that can be edited in several ways has to survive the way from one form to the other and back. In vLLM Semantic Router, an operator can write YAML, write the DSL, or fill in a form in the Dashboard, called the Builder. The project converts between these on every import, edit and deployment.

This is the smallest example. A route holds this statement:

```
MODEL "qwen3-8b" (reasoning = false, reasoning_description = "Prefer fast, direct answers.", rung = 1)
```

The operator opens the route in the Builder, changes only its priority, and saves. Before the fix, the saved text says:

```
MODEL "qwen3-8b" (reasoning = false)
```

Nothing is reported. The text is valid, the configuration loads, and the model has lost its place on the route's ladder and the description that a model selector may read.

Four issues describe faults of this kind. We refer to them by letters.

| Case | Issue | Fix | What went wrong | State on 29 December 2026 |
| --- | --- | --- | --- | --- |
| A | [#8978](https://github.com/vllm-project/semantic-router/issues/8978) | [#9011](https://github.com/vllm-project/semantic-router/pull/9011) | a YAML to DSL to YAML round trip drops `reasoning_description` | merged |
| B | [#9013](https://github.com/vllm-project/semantic-router/issues/9013) | [#9178](https://github.com/vllm-project/semantic-router/pull/9178) | a save in the Builder drops `reasoning_description` and `rung` | **open**, approved |
| C | [#9174](https://github.com/vllm-project/semantic-router/issues/9174) | [#9246](https://github.com/vllm-project/semantic-router/pull/9246) | braces in strings and comments confuse the search for a block's end | merged |
| D | [#10102](https://github.com/vllm-project/semantic-router/issues/10102) | [#10250](https://github.com/vllm-project/semantic-router/pull/10250) | the preview shows another `MODEL` statement than the one that is saved | merged |

B is the main case. Its loss passes through four places in the code, but it is one defect, and we count it once.

**Contributions.** A reconstruction of the four defects from source, issues and reviews, which separates cause from coincidence. A small formal model that says which conversions can be repaired at which step. Eighteen experiments that run the original code of each revision against an independent generator, with all 16 combinations of the four fixes. A list of remaining defects, which is not complete. We do not claim that the method is new. Our literature search was not systematic.

## 2. Related Work

**Round trips.** Lenses [1] and Boomerang [2] build both directions of a conversion from one description, with laws that say what a round trip must keep. Czarnecki et al. [3] survey such bidirectional transformations across fields. Round-trip engineering keeps models and code in step [4, 5]. The router has the older design: each direction is written by hand. Our round-trip property is close to the lens law that writing back an unchanged view changes nothing.

**Printers and parsers.** Invertible syntax descriptions [6] and FliPpr [7] derive a parser and a printer from one source, and Narcissus [8] derives verified encoders and decoders. CompCert [9] and validated parsers [10] prove preservation for a whole compiler or a parser. Fix D takes a small step in this direction: two printers become one. It derives nothing and proves nothing.

**Configuration errors.** Many failures in the field come from configuration mistakes [11, 13], and systems often accept them silently [12]. In our cases the tool makes the mistake, not the user. Work on schema evolution [14] and on software upgrades [15] studies a related fault, in which one side learns a new field and the other does not. That is how B arose.

**Testing.** We use random generation with reduction of failing inputs [16, 20, 21], comparison of two implementations [17], relations between runs in place of a full specification [18, 19], and mutation testing [22, 23]. Our own generator, which knows the correct answer because it built the document, serves as the oracle. The report follows guidelines for case studies [24].

## 3. Problem Formulation

A *populated value* is a setting of one model reference that differs from "not set" in the Go syntax tree. We track nine: the model name, `reasoning`, `effort`, `mode`, `reasoning_description`, `lora`, `param_size`, `weight` and `rung`. For each populated value of each tested document, exactly one thing happens. It is *kept*, *lost* (read back as not set), *altered* (read back with another value), or *unreadable* (the parser refuses the whole document).

What "not set" means has to be fixed first, because the forms differ.

| In the DSL text | In the syntax tree and the form | After a save in the Builder |
| --- | --- | --- |
| option missing | not set | still missing |
| `reasoning = false` | false, distinct from not set | kept |
| `weight = 0`, `rung = 0`, an empty string | not distinguishable from not set in Go | the option leaves the text; the tree is equal |
| null | cannot be written in the DSL; JSON leaves such fields out | |
| default value | the loader, not the DSL, turns a missing `use_reasoning` into false | missing |
| unknown option, or `rung = 1.0` | ignored by the parser without a diagnostic | the option leaves the text |
| syntax error | the document is refused | |

The third row and the last two are limits of the existing design. We count them separately and never as preserved. Eight questions guide the study.

| | Question | Expected before the experiments |
| --- | --- | --- |
| RQ1 | Which conversions lose information? | one step for each case |
| RQ2 | Can an unrelated visual edit change a configuration without an error? | yes before the fixes, no after them |
| RQ3 | How often do preview and saved text disagree? | in most populated routes before D |
| RQ4 | Does tracking strings and comments find the right end of a block? | yes, for every text the Go lexer accepts |
| RQ5 | Does one shared serializer remove the disagreement? | yes, for the settings it knows |
| RQ6 | Do the four fixes work together without regressions? | yes |
| RQ7 | What still fails? | unsupported settings and constructs outside model references |
| RQ8 | What do the fixes cost? | no noticeable run time; fewer places to change |

The plan with its criteria was frozen before the second experiment ([experiments/plan.md](../experiments/plan.md)). This repository begins with the published version, so its history cannot prove that date. Every later change is listed in [evidence/changes-after-freeze.md](../evidence/changes-after-freeze.md).

## 4. Existing Architecture

![Where a model reference travels, and where each case damaged it](../figures/fig01_architecture.png)

*Figure 1. The path of a model reference through the system at the time of the reports. The letters mark the steps that the four cases concern.*

**Go side.** `Decompile` writes a loaded configuration as DSL text. The parser builds a syntax tree, `Compile` turns the tree into configuration, and a merge puts the result back into the base configuration. The tree is also exported as JSON. The Dashboard runs the same Go code, compiled to WebAssembly.

**Dashboard side.** The Builder reads the JSON tree into a form (`astModelToInput`). A save does not print the whole document. It finds the route's block in the text by a regular expression for the header and a scan for the closing brace, writes a new body from the form, and keeps the settings of the old block that the form does not know (`keepRouteSettingsOutsideForm`). While the user types, a second function prints a preview (`routeDslPreview`).

Three properties of this design matter below. The same list of model settings was written out by hand in many places: in Go types, in TypeScript types, in the copy to the form, and in two printers. The `MODEL` statement counts as known to the form, so it is replaced as a whole, and whatever the form lacks is gone. And the text search repeats a part of the lexer in another language.

## 5. Bug Discovery and Historical Reconstruction

![Timeline of the four cases](../figures/fig02_timeline.png)

*Figure 2. Issues, pull requests, reviews and merges, in UTC. The rows are cases, not steps of one sequence. Source: [evidence/timeline.csv](../evidence/timeline.csv).*

| Case | Found by | Root cause | Why it was not noticed |
| --- | --- | --- | --- |
| A | Zi-Yi-Ming, by comparing configurations before and after a round trip | the setting was missing from the Go tree, parser, compiler and decompiler | the parser ignores unknown options, and the round trip reports nothing |
| B | the author, by following A's setting into the Dashboard | the setting was missing from the TypeScript types, the copy to the form and the printer, and the save replaces the statement | the saved text is valid |
| C | the author, while testing B with descriptions that contain braces | three scans counted every brace, also inside strings and comments | a pair of braces in one string cancels out |
| D | guan404ming, in a review of B | the preview had its own, shorter list of settings and did not write `reasoning = false`; the save wrote `mode` without escaping it | preview and save had never been compared |

### 5.1 Four defects, not one chain

![How the fixes relate](../figures/fig03_relations.png)

*Figure 3. Relations between the cases. Only the black arrows are technical dependencies.*

It is tempting to tell this as one story in which each bug leads to the next. The evidence does not support that. We separate six kinds of relation.

- **Direct causes.** Each case has its own, in the table above. None of the four causes another.
- **Independent defects.** B lost `rung` with or without A, because the Go side had always kept it. C damaged documents that never mention a model setting. D misprinted `mode` and `lora`, which A and B do not touch.
- **Hidden by another defect.** The Builder could not lose `reasoning_description` visibly while the Go parser dropped it first. A made the second half of B observable. It did not create it.
- **Found during other work.** C came up while B was tested, and D while B was reviewed. This is how they were found, not why they exist.
- **Shared weakness.** In A, B and D the same list was kept by hand in several places. In C the rules of the lexer were repeated in a second language. The weakness is the same: knowledge that exists twice.
- **Dependencies and text conflicts.** B needs A for `reasoning_description`. D prints weights with a function from pull request [#9250](https://github.com/vllm-project/semantic-router/pull/9250) by wilsonwu. B also collided twice with other changes in the same lines, once with #9250 and once with D. These collisions say nothing about cause.

We had first noted a conflict between B and C. A repeated merge shows that this was wrong. C's patch applies cleanly to B's first version; the conflict came from #9250, which was merged into the same file at about the same time.

### 5.2 Earlier contributions

DsThakurRawat opened the first pull requests for A ([#8979](https://github.com/vllm-project/semantic-router/pull/8979)) and for the `rung` half of B ([#9015](https://github.com/vllm-project/semantic-router/pull/9015)), reproduced the `rung` loss independently, and closed both in favour of the complete fixes. #8979 did not cover candidate iterations. Zi-Yi-Ming reported A, accepted B and C, and proposed to handle the shared serializer apart from B. guan404ming made the remark that led to D and proposed the shared function. Bevisy confirmed D from the source. [references/upstream.md](../references/upstream.md) links each statement.

## 6. Formal Model and Mathematical Analysis

![The transformations](../figures/fig04_pipeline.png)

*Figure 4. The conversions in the order in which an edit applies them. The save receives the old text as well as the form.*

### 6.1 Definitions

Let *C* be the set of loaded configurations, *T* the DSL texts, *A* the syntax trees, *J* the JSON documents and *F* the form states. The conversions are

```math
\begin{aligned}
\mathrm{Dec}&: C \to T, & \mathrm{Par}&: T \to A \cup \{\bot\}, & \mathrm{Jsn}&: A \to J, & \mathrm{Opn}&: J \to F,\\
\mathrm{Sav}&: T \times F \to T, & \mathrm{Prv}&: F \to T, & \mathrm{Com}&: A \times C \to C .
\end{aligned}
```

⊥ stands for a refused text, and Com includes the merge into the base configuration. The projection *π* maps a configuration, tree or form to its list of model references with the nine settings. An edit is a function *e* on forms. It is *unrelated* when *π*(*e*(*f*)) = *π*(*f*). Four properties are wanted:

```math
\begin{aligned}
\text{round trip:}\quad & \pi(\mathrm{Com}(\mathrm{Par}(\mathrm{Dec}(c)), c)) = \pi(c)\\
\text{unrelated edit:}\quad & \pi(\mathrm{Par}(\mathrm{Sav}(t, e(f)))) = \pi(\mathrm{Par}(t)), \quad f = \mathrm{Opn}(\mathrm{Jsn}(\mathrm{Par}(t)))\\
\text{preview:}\quad & \pi(\mathrm{Par}(\mathrm{Prv}(f))) = \pi(\mathrm{Par}(\mathrm{Sav}(t, f)))\\
\text{stability:}\quad & R(R(c)) = R(c), \quad R(c) = \mathrm{Com}(\mathrm{Par}(\mathrm{Dec}(c)), c)
\end{aligned}
```

### 6.2 Rates

*N*<sub>expected</sub> counts the populated values of all tested documents, refused ones included. *N*<sub>tested</sub> counts documents, and *N*<sub>comparable</sub> counts routes whose preview and save can both be parsed.

```math
L = \frac{N_{\mathrm{lost}}}{N_{\mathrm{expected}}},\quad
A = \frac{N_{\mathrm{altered}}}{N_{\mathrm{expected}}},\quad
P = \frac{N_{\mathrm{rejected}}}{N_{\mathrm{tested}}},\quad
D = \frac{N_{\mathrm{divergent}}}{N_{\mathrm{comparable}}},\quad
R = \frac{N_{\mathrm{newly\ failing}}}{N_{\mathrm{passing\ before}}}
```

*L* and *A* do not include unreadable values, which we report beside them. A low *L* can therefore hide a high *P*, and Section 11.2 shows such a case.

### 6.3 What a later step cannot repair

**Proposition 1.** Let *h* be a function on a set *X*, and let *x* and *y* be two elements with *h*(*x*) = *h*(*y*) and *π*(*x*) ≠ *π*(*y*). Then no function *g* satisfies *π*(*g*(*h*(*z*))) = *π*(*z*) for all *z* in *X*.

*Proof.* If *g* did, then *π*(*x*) = *π*(*g*(*h*(*x*))) = *π*(*g*(*h*(*y*))) = *π*(*y*), a contradiction.

Apply this to B with *h* = Opn. Before the fix, two statements that differ only in `rung` gave the same form. The new `MODEL` statement is computed from the form alone, so no change to the printer could have restored `rung`. The copy to the form had to change as well. The proposition assumes that *g* sees only *h*(*z*). The save also receives the old text, so another repair was possible in principle: take the missing settings from there. The Builder does this for settings outside the form. For a list of models that the user can reorder, this would need a rule that says which old model belongs to which new one.

**Proposition 2.** Let *s* be a deterministic function from one model entry to text, and let preview and save both print the list *m* as `MODEL` followed by *s*(*m*<sub>1</sub>), …, *s*(*m*<sub>n</sub>) with the same separators. If no entry has a blank name, the two statements are equal.

*Proof.* Both are the same function of the same list.

The condition on blank names is needed, because the preview leaves such entries out and the save does not. The proposition does **not** say that the statement is right. If *s* omits a setting, both omit it. Revision `30a3b21f6`, after D and before B, is an example (Section 11.3). So the preview property and the unrelated-edit property are independent, and each needs its own test.

**Repeated round trips.** If *R* removes a fixed set of settings and keeps the others, then *R*(*R*(*c*)) = *R*(*c*). The loss is complete after the first round trip and does not grow. This is a prediction about the code, which Section 11.5 tests.

## 7. Proposed Corrections

**A, #9011.** Adds the setting to the Go tree, its JSON form, the parser, the compiler and the decompiler, for model references and for candidate iterations. When an iteration lists the same models as the route, `Decompile` leaves out the `MODEL` statement. The fix makes this depend on equal descriptions too.

**B, #9178.** Adds both settings at three places: the type declarations, `astModelToInput`, and the printer. These are 10 production lines. The first version put the printing into the save alone. After D was merged, the two printing statements moved into the shared function, and the preview gained both settings with them.

![The scanner](../figures/fig05_scanner.png)

*Figure 5. The states of the corrected scan.*

**C, #9246.** Replaces three copies of a brace counter by one function, `findBlockClose`, that skips strings with their escapes and line comments. It is a scanner for one question, where a block ends. It is not a parser: it does not find headers, check syntax or notice a brace of the wrong kind.

**D, #10250.** Moves the printing of one model into `serializeModelRef`, which the save and the preview both call, and escapes `mode` like the other strings.

![Before and after D](../figures/fig06_corrected.png)

*Figure 6. One printer in place of two. The list of settings still exists in the types and in the copy to the form.*

| Fix | Production files | Lines added | Lines removed |
| --- | ---: | ---: | ---: |
| A | 6 | 63 | 39 |
| B | 3 | 10 | 0 |
| C | 2 | 46 | 65 |
| D | 2 | 22 | 23 |

## 8. Experimental Setup

**Code under test.** We run upstream's own code without changes. For each revision, its Go package `pkg/dsl` is compiled with a small program that reads requests and writes answers, and its Dashboard modules are bundled for Node. The functions tested are those that the application calls. The merged state is upstream `main` at `2637c030b`. "All fixes" is that state plus #9178 at `9f4cf1b89`.

**Two kinds of comparison.** Revisions before and after a fix show what users had. They also contain other upstream changes. Only the ablation in Section 12, which adds and removes the four patches on one base, isolates a fix.

**Oracle.** The generator builds a document as a data structure, prints it with its own printer and records every value and every block boundary. Expected results come from there, not from the code under test. In EXP-11 the Go parser read all 95,000 readable documents exactly as the generator intended (0 differences) and refused all 5,000 invalid ones.

| | Experiment | Result |
| --- | --- | --- |
| EXP-01 | published reproductions; each fix's tests on the old sources | PASSED |
| EXP-02 | YAML round trip of model references in Go | PASSED |
| EXP-03 | seven unrelated edits | PASSED |
| EXP-04 | combinations of settings, preview against save | PASSED |
| EXP-05 | strings and escapes | PASSED |
| EXP-06 | block boundaries | PASSED, with 405 headers not found |
| EXP-07 | numbers | PASSED |
| EXP-08 | preview against save for whole routes | PASSED for models, FAILED for conditions |
| EXP-09 | 1 to 100 round trips | PASSED |
| EXP-10 | Go against TypeScript | PASSED |
| EXP-11 | 100,000 generated documents | **FAILED** on 2.4% of valid and 36.1% of boundary documents |
| EXP-12 | model references in the configurations of the upstream repository | PASSED |
| EXP-13 | the real Builder in a browser | PASSED |
| EXP-14 | ablation | PASSED |
| EXP-15 | mutation testing | PASSED |
| EXP-16 | run time and memory | PASSED |
| EXP-17 | regression checks | PASSED |
| EXP-18 | remaining defects | 18 of 19 reproduce |

PASSED means that the result met the criterion of the plan. FAILED means that it did not, and Section 15 explains why.

**Environment.** One laptop, Intel Core i9-9880H with 16 threads and 16 GB of memory, macOS 14.2.1, Go 1.25.14, Node 25.9.0, Python 3.12.9. Versions of all tools are in Appendix D.

**Statistics.** The grids are complete for the values they list, so their results are counts without intervals or tests. The random corpora are samples from our generators. Their rates get a 95% Wilson interval [25], which describes the generator and not the configurations of real users. The same document run twice counts once.

## 9. Dataset Description

| Population | Size | Kind | Used in |
| --- | ---: | --- | --- |
| Historical matrix, seven settings, `rung` and `reasoning_description` **not** included | 3,240 | complete grid | EXP-04 |
| Historical compatibility cases with both settings | 243 | complete grid | EXP-04 |
| New grid, all nine settings | 19,440 | complete grid | EXP-04 |
| Historical strings | 5,451 | list | EXP-05 |
| Random strings | 18,199 | sample | EXP-05 |
| YAML decisions, model references and candidate iterations | 1,344 + 448 | complete grid | EXP-02 |
| Documents of EXP-11: valid, boundary, invalid | 80,000 + 15,000 + 5,000 | sample, 5 seeds | EXP-11 |
| Configurations of the ablation | 2,000 | sample | EXP-14 |
| Distinct configurations of the upstream repository | 162 | census | EXP-12 |

The historical populations were made during the work on #10250 and #9178. We rebuilt them from their description. They overlap with the new grid, so we never add them up. The generated documents contain recipes, signals, routes, comments, multi-line strings, escapes, Unicode and all nine settings. They are much denser than real files.

**What is included.** The report is about the nine settings of a model reference and the route text around them. An experiment or a candidate defect belongs to it when it concerns a model reference, the search for a route's block, or a route's name, description, priority or condition. Within this scope we report every failure that we found. Other settings are outside it. EXP-03, EXP-08 and EXP-11 compare them in the syntax tree, as a control for edits in the Builder, and the report makes no other statement about them. It is not a complete list of the defects of the project.

**Real configurations.** We took all 398 YAML files with decisions and all 14 DSL files from upstream `main`. The loader refuses 203 of the YAML files on their own, most of them because they are fragments, templates or inputs for tests of invalid files. After duplicates are removed, 162 remain, with 485 decisions and 647 model references.

*Table 1. How often the project's own configurations use each setting, per model reference.*

| Setting | References | Share |
| --- | ---: | ---: |
| model name | 647 | 100% |
| `reasoning` | 642 | 99.2% |
| `effort` | 135 | 20.9% |
| `mode` | 10 | 1.5% |
| `reasoning_description` | 3 | 0.5% |
| `lora` | 18 | 2.8% |
| `param_size` | 60 | 9.3% |
| `weight` | 15 | 2.3% |
| `rung` | 1 | 0.2% |

The two settings that B lost are the two rarest. These files are examples, tests and deployment templates. We have no data on private deployments.

## 10. Evaluation Metrics

Section 6.2 defines the rates. Four more terms are used.

- A document is *intact* when every populated value is kept and none is added.
- A change is *silent* when the text can be parsed and a model reference differs. Refused text is counted apart, because the user sees an error.
- An edit is *dropped* when the saved text does not contain it.
- A test *finds* a mutant when it fails on the mutant and passes on the unchanged code.

Two values are equal when the Go tree holds the same value, so spelling does not matter. Numbers are compared as 64-bit floats.

## 11. Main Results

### 11.1 Reproduction and backend round trip (RQ1)

All 6 runs of the published reproductions on old code show the reported fault, and all 5 on fixed code are correct. Each fix's own tests fail on the sources before it:

*Table 2. Tests in the files that each pull request changed, run on the sources before and after the fix.*

| Case | Fix | Before | After | Tests | Failed before | Failed after |
| --- | --- | --- | --- | ---: | ---: | ---: |
| A | #9011 | `73c381109` | `ce89e0929` | 7 | 5 | 0 |
| B | #9178 | `30a3b21f6` | `9f4cf1b89` | 31 | 27 | 0 |
| C | #9246 | `c256272a8` | `8177d6f3b` | 108 | 78 | 0 |
| D | #10250 | `e2c862c35` | `30a3b21f6` | 30 | 14 | 0 |

In the YAML round trip of 1,344 decisions, the code without A lost 2,352 of 13,408 populated values. These are all 2,352 descriptions and nothing else. In candidate iterations it lost 784 of 3,296, again exactly the descriptions. With A it loses none, alters none and adds none. Omitted descriptions stay omitted.

![Share of values lost per setting and step](../figures/fig07_losses.png)

*Figure 7. Share of populated values that were lost, among the texts that could be read. Data: EXP-02, EXP-04.*

Each step lost only what its hand-written list lacked. The preview lost half of the `reasoning` values, namely every explicit false. This supports the hypothesis of RQ1.

### 11.2 Unrelated edits (RQ2)

We open one route of each of 300 documents, raise its priority, and save.

*Table 3. Outcome of the priority edit. The first three counts are documents, the last four are populated values.*

| State | Revision | Cannot be parsed | Changed silently | Intact | Lost | Altered | Unreadable | All values |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| before all four | `73c381109` | 174 | 59 | 67 | 201 | 26 | 5,704 | 9,727 |
| after A | `ce89e0929` | 174 | 59 | 67 | 201 | 26 | 5,704 | 9,727 |
| after #9250 | `c256272a8` | 154 | 78 | 68 | 275 | 28 | 5,043 | 9,727 |
| after C | `e2c862c35` | 6 | 260 | 34 | 732 | 15 | 161 | 9,727 |
| after D | `30a3b21f6` | 0 | 266 | 34 | 748 | 0 | 0 | 9,727 |
| after B | `9f4cf1b89` | 0 | 0 | 300 | 0 | 0 | 0 | 9,727 |

![Outcome of a priority edit](../figures/fig08_edits.png)

*Figure 8. The same counts for documents. A has no effect here, because these documents start as DSL text and the settings it adds are lost in the form.*

Before the fixes, most edits broke the document, and the user saw an error. C removed almost all of these errors, and the number of **silent** changes rose from 78 to 260. C did not cause those losses. The earlier error had covered them. Only B removes them. With all fixes, none of 2,100 edits of seven kinds ends in an unreadable text or a changed model reference. In 11 of 300 documents the priority edit was not applied at all, for reasons that Section 15 lists.

### 11.3 Preview and saved text (RQ3, RQ5)

*Table 4. Preview against save. "Same text" compares the MODEL statements, "same references" what the Go parser reads from them.*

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

![Preview against save](../figures/fig09_preview.png)

*Figure 9. Agreement of preview and save. Data: EXP-04, EXP-08.*

Before D, preview and save had the same text in 54 of 3,240 historical cases, as #10250 states. In the new grid the divergence was *D* = 5,508 / 6,156 = 89.5%. On 5,000 random routes it was 3,284 of 3,532, or 93.0% (interval 92.09% to 93.78%). After D it is zero in every population.

The rows "after D" show why agreement is not enough. Preview and save agree in all 19,440 cases, and both lose 28,350 values, all of them `reasoning_description` or `rung`. After B, nothing is lost.

The historical matrix does not vary these two settings. That it still passes after B shows that B did not disturb the other seven. It is no evidence for the two new ones, which rests on the compatibility cases and the new grid.

### 11.4 Finding the end of a block (RQ4)

*Table 5. Where `findBlock` ends 30,021 blocks in 10,000 valid documents.*

| State | Blocks | Correct | Too short | Too long | No end found | Header not found |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| before C | 30,021 | 12,364 | 13,592 | 751 | 2,909 | 405 |
| after C | 30,021 | 29,616 | 0 | 0 | 0 | 405 |
| all fixes | 30,021 | 29,616 | 0 | 0 | 0 | 405 |

The generator and the Go lexer agree on all 10,000 documents. 18,437 blocks have a brace in a string or comment. For the other 11,584, no end was ever wrong, but 112 headers were not found. After C, every block whose header is found ends in the right place. On 20,000 random token sequences, of which the Go lexer accepts 7,185, the TypeScript scan and the Go lexer agree each time. So RQ4 is supported for the end of a block, but not for its start: C did not change how headers are found.

In 2,000 malformed documents, of which Go refuses 1,993, the old scan gave 4,892 block ends, and 2,153 were right. The new scan gives 5,171, all right, and refuses the other 770.

### 11.5 Strings, numbers and repetition

![Strings](../figures/fig10_strings.png)

*Figure 10. Strings written into `mode` and read back. Data: EXP-05.*

*Table 6. Strings that come back unchanged, are refused, or come back as another string.*

| Values | Written into | Values tested | Same | Refused | Another string |
| --- | --- | ---: | ---: | ---: | ---: |
| values of the original check | `mode`, before D | 5,451 | 2,473 | 2,231 | 747 |
| values of the original check | `mode`, after D | 5,451 | 5,451 | 0 | 0 |
| values of the original check | all six string attributes, after B | 5,451 | 5,451 | 0 | 0 |
| random strings | `mode`, before D | 18,199 | 7,837 | 5,124 | 5,238 |
| random strings | `mode`, after D | 18,199 | 18,199 | 0 | 0 |
| random strings | all six string attributes, after B | 18,199 | 18,199 | 0 | 0 |

The three historical counts, 2,231 refused, 747 different and 5,451 correct after the fix, come out exactly as #10250 states. The preview leaves out rows whose model name is blank, so 38 of the historical and 40 of the random values never appear there.

Weights had a separate fault. JavaScript prints small and large numbers with an exponent, which the DSL does not have. 6,978 of 20,000 random weights could not be read back from a save before #9250, and the same 6,978 from a preview before D. Afterwards every weight is exact.

![Repeated round trips](../figures/fig11_drift.png)

*Figure 11. Values left after up to 100 round trips. The lines are flat. Data: EXP-09.*

*Table 7. Repeated round trips on 200 cases each. Every count is the same at 1, 2, 5, 10, 25, 50 and 100 trips.*

| Loop | State | Values | Lost, 1 trip | Lost, 100 trips | Unreadable, 1 trip | Unreadable, 100 trips | Intact, 1 trip | Intact, 100 trips |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Decompile and Compile | before A | 2,180 | 227 | 227 | 0 | 0 | 44 | 44 |
| Decompile and Compile | after A | 2,180 | 0 | 0 | 0 | 0 | 200 | 200 |
| Decompile and Compile | `main` | 2,180 | 0 | 0 | 0 | 0 | 200 | 200 |
| Builder edit and save | before all four | 6,141 | 105 | 105 | 3,396 | 3,396 | 40 | 40 |
| Builder edit and save | after D | 6,141 | 481 | 481 | 0 | 0 | 26 | 26 |
| Builder edit and save | after B | 6,141 | 0 | 0 | 0 | 0 | 200 | 200 |

All damage is done in the first trip, as Section 6.3 predicts. Of 20,000 random model references printed by both languages, Go reads all 20,000 back equal from both. 15,986 are also spelled alike.

### 11.6 Generated documents (RQ2, RQ7)

EXP-11 edits one route in each of 100,000 documents and checks five properties: the edit is applied, the text can be parsed, model references are kept, everything else is kept, and preview and save state the same references.

*Table 8. Documents that break at least one property, per seed.*

| Seed | Valid | Fail before | Fail after | Boundary | Fail before | Fail after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 11001 | 16,000 | 15,934 | 374 | 3,000 | 2,780 | 1,070 |
| 11002 | 16,000 | 15,927 | 418 | 3,000 | 2,766 | 1,090 |
| 11003 | 16,000 | 15,934 | 436 | 3,000 | 2,793 | 1,102 |
| 11004 | 16,000 | 15,936 | 356 | 3,000 | 2,762 | 1,069 |
| 11005 | 16,000 | 15,921 | 375 | 3,000 | 2,786 | 1,089 |
| all | **80,000** | **79,652** | **1,959** | **15,000** | **13,887** | **5,420** |

Among valid documents the failure rate falls from 99.6% (99.52% to 99.61%) to 2.4% (2.34% to 2.56%). Among boundary documents, each of which has one unusual feature by design, it falls from 92.6% to 36.1% (35.37% to 36.91%). **The hypothesis that no failure would remain is refuted.** Every remaining failure has a cause that can be read from the input:

*Table 9. Failures with all four fixes, by the feature of the document that explains them.*

| Feature | What happens | Documents |
| --- | --- | ---: |
| indented top-level blocks | the edit is not applied | 2,109 |
| description with outer spaces | something beside the references changes | 1,880 |
| name spelled with other escapes | the edit is not applied | 1,175 |
| comment after the recipe header | the edit is not applied | 1,107 |
| header text in a multi-line string | the saved text cannot be parsed | 1,097 |
| CRLF inside a string of the recipe | a reference and something else change | 8 |
| CRLF inside a string of the recipe | something beside the references changes | 2 |
| comment after the recipe header | the edit is not applied, something else changes | 1 |

In 8 documents a model reference changes without an error: a Windows line end inside a multi-line description of *another* route of the same recipe becomes a Unix line end. For RQ2 this means that the strict answer after the fixes is still "yes", at least in this rare situation.

### 11.7 Configurations of the project (RQ7)

Without A, the round trip of the 162 configurations loses 3 of 1,531 values, all three descriptions that occur, in one file. With A it loses none. 160 configurations are intact. The other two are test files without `modelRefs`, which gain a model from their candidate iteration. The project documents this behaviour.

Then we raise the priority of every route in 176 texts, 722 edits in all. Before B, 76 edits in 10 texts lost 556 of 69,584 values. This includes all values of the document, which are counted again for each edit. After B none is lost. The preview differed from the save in 415 of 722 edits before D and in 0 after it. No brace in these files confuses the old scan. C matters for text that users write, not for these examples.

### 11.8 Browser and regressions (RQ6)

*Table 10. Passing runs of the Builder's browser tests, in Chromium with the real Builder and the real Go compiler.*

| Tree | Tests of C | Tests of D | Tests of B |
| --- | ---: | ---: | ---: |
| `main` without C and D, no B | 0 / 8 | 0 / 4 | 0 / 8 |
| `main`, no B | 8 / 8 | 4 / 4 | 0 / 8 |
| `main` with B | 40 / 40 | 20 / 20 | 40 / 40 |

Each test fails without its fix, with the reported symptom, and passes with it. All 100 runs with all fixes pass. In a first round on a busy machine, three of 20 runs reached the limit of 30 seconds while the development server compiled its first page. We repeated both configurations, and the table holds the second round. Only the sign-in, the settings and unrelated API calls of the Dashboard are replaced by fixed answers in these tests.

*Table 11. Checks of the whole project with and without B.*

| Check | `main` | `main` with B |
| --- | --- | --- |
| Dashboard unit tests, passed | 2,087 / 2,087 | 2,118 / 2,118 |
| type check | clean | clean |
| ESLint | clean | clean |
| Prettier, files to reformat | 71 | 71 |
| production build, first load and budget in KB | 271.6 / 255 | 271.6 / 255 |
| Go tests of `pkg/dsl` and `pkg/config`, passed | 3,601 / 3,602 | 3,601 / 3,602 |

One Go test is skipped, because it needs Helm, which this machine lacks. In the first parallel run, 6 unit tests on `main` and 5 with B hit a time limit. Run alone, they all pass. The 71 files that Prettier would change and the exceeded size budget exist on `main` as well. The regression rate is *R* = 0. B adds 31 tests. The Go tests give the same result on `main` and with B, which changes no Go file. `golangci-lint` 2.13.2 with the project's configuration reports nothing in `pkg/dsl` and `pkg/config` on `main`.

| | Verdict |
| --- | --- |
| RQ1 | Supported. Each step lost exactly the settings that its own list lacked. |
| RQ2 | Yes before the fixes. Supported after them for 2,100 edits in EXP-03, **refuted** in EXP-11 for 8 documents with Windows line ends. |
| RQ3 | In 89.5% of grid cases and 93.0% of random routes before D. |
| RQ4 | Supported for the end of a block. Headers are a separate matter. |
| RQ5 | Supported for model references. Conditions still differ in 321 of 5,000 routes. |
| RQ6 | Supported. |
| RQ7 | 18 defects or limits, in Section 15. |
| RQ8 | See Section 14. |

## 12. Ablation Studies

### 12.1 Sixteen combinations

Each of 2,000 random configurations goes the whole way: decompile, open in the Builder, raise a priority, save, compile, merge. All variants share one base, so that only the named fixes differ.

*Table 12. Outcome by the set of applied fixes. The last three columns count values, values, and configurations.*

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

![Ablation](../figures/fig12_ablation.png)

*Figure 12. Intact configurations by the fixes applied.*

- **A, B and C are all needed.** Only the combinations that contain all three keep every configuration intact.
- **A and B need each other.** A alone reaches 485 intact configurations, B alone 150, both 1,707.
- **A without C makes more texts unreadable**, 282 instead of 94. Descriptions that A now keeps can contain braces, and those reach the old scan.
- **D changes no saved text here.** Its effect is on the preview alone: 1,907 of 2,000 differ without it, none with it. The unescaped `mode` does not show, because the loader accepts only two values for it.

### 12.2 Deliberate faults

We put 25 faults into the fixed code, one at a time, and ran the project's tests and our properties on each.

*Table 13. Deliberate faults, the number of project tests that fail, and whether our properties notice.*

| Fault | Side | Failing tests | Found by our properties |
| --- | --- | ---: | --- |
| serializer omits `reasoning_description` | Dashboard | 21 | yes |
| serializer omits `rung` | Dashboard | 25 | yes |
| form copy omits `reasoningDescription` | Dashboard | 21 | yes |
| form copy omits `rung` | Dashboard | 20 | yes |
| serializer omits `lora` | Dashboard | 6 | yes |
| `false` treated as unset | Dashboard | 9 | yes |
| `mode` not escaped | Dashboard | 1 | yes |
| `reasoning_description` not escaped | Dashboard | 7 | yes |
| `weight` not formatted | Dashboard | 5 | yes |
| wrong option name for `reasoning_description` | Dashboard | 21 | yes |
| scanner ignores comments | Dashboard | 35 | yes |
| scanner ignores strings | Dashboard | 49 | yes |
| scanner ignores escapes in strings | Dashboard | 2 | yes |
| preview has its own serializer | Dashboard | 15 | yes |
| settings outside the form are dropped | Dashboard | 4 | yes |
| zero `rung` treated as unset | Dashboard | 1 | **no** |
| scan starts at the header instead of its brace | Dashboard | **0** | **no** |
| parser ignores `reasoning_description` | Go | 4 | yes |
| AST JSON omits `reasoningDescription` | Go | 1 | yes |
| compiler drops it from `modelRefs` | Go | 4 | yes |
| compiler drops it from iterations | Go | 2 | yes |
| decompiler drops it from `modelRefs` | Go | 4 | yes |
| decompiler drops it from iterations | Go | 2 | yes |
| decompiler writes it unescaped | Go | 1 | yes |
| `MODEL` omitted although descriptions differ | Go | 1 | **no** |

![Mutants](../figures/fig13_mutants.png)

*Figure 13. Which faults were found, and by what.*

The project's tests find 24 of 25 faults and our properties 22. No fault is found by our properties alone. Three deserve a comment.

- *Zero `rung` treated as unset* escapes our properties, because a zero is not a populated value by our definition.
- *`MODEL` omitted although descriptions differ* escapes our grid, which has no decision whose route and iteration carry different descriptions. The project's own test covers it.
- *Scan starts at the header instead of its brace* escapes both. We had expected this. The corrected scan skips strings, so the result is the same, and the fault changes nothing.

## 13. Robustness and Sensitivity Analysis

**Seeds.** Table 8 shows the five seeds separately. The failure rates after the fixes lie close together, so the result does not depend on one seed.

**Density.** Our documents set each option with a probability of one half. Real files set `reasoning_description` in 0.5% and `rung` in 0.2% of references (Table 1). A rate from generated documents must not be read as a rate for users. The real files give the better picture of frequency: 10 of 176 texts were affected by B.

**Different edits.** The seven edits of EXP-03 damage the model references in the same way. What counts is that the route is saved, not what was changed.

**Spelling.** Eighteen ways to write a string, among them octal and Unicode escapes and line breaks, all keep their value through a save (18 of 18).

**Historical numbers.** We recomputed the numbers that #10250 and #9178 had published.

| Published | Recomputed here | Same? |
| --- | --- | --- |
| #10250: 14 of 30 unit tests fail before | 14 of 30 | yes |
| #10250: both browser tests fail before | 0 of 4 runs of the two tests pass | yes |
| #10250: the browser tests pass 20 of 20 | 20 of 20 on the tree with B | yes, on a later tree |
| #10250: 54 of 3,240 equal before, all after | 54 and 3,240 of 3,240 | yes |
| #10250: of 5,451 strings 2,231 refused and 747 different before, none after | 2,231, 747, all 5,451 same | yes |
| #9178: the 3,240 cases still agree | 3,240 | yes |
| #9178: 243 further cases agree | 243 | yes |
| #9178: ten production lines | 10 | yes |

## 14. Performance and Scalability

The laptop was not idle. Its load average was 5.4 before the Dashboard half and 3.3 after it. Both states were measured in turn within every repetition, so their ratio is more reliable than either time. The allocations in Go do not depend on the load. These are historical measurements from 28 December 2026. The times were not repeated for this version.

![Run time](../figures/fig14_performance.png)

*Figure 14. Median time per operation against the number of models in a route, with percentiles 5 to 95. Data: EXP-16.*

*Table 14. Dashboard functions, milliseconds, median and percentiles 5 to 95 of 60 repetitions.*

| Operation | Models | Without B, C, D | With all fixes | Ratio |
| --- | ---: | ---: | ---: | ---: |
| open form | 1 | 0.000325 [0.00024, 0.000478] | 0.000367 [0.000268, 0.000534] | 1.13 |
| open form | 100 | 0.00489 [0.00341, 0.0111] | 0.00514 [0.00368, 0.0106] | 1.05 |
| open form | 10,000 | 0.688 [0.468, 1.61] | 0.751 [0.498, 1.72] | 1.09 |
| save | 1 | 0.0514 [0.0442, 0.0757] | 0.0636 [0.0488, 0.0884] | 1.24 |
| save | 100 | 3.27 [2.92, 3.74] | 3.86 [3.5, 4.46] | 1.18 |
| save | 10,000 | 391 [347, 468] | 452 [403, 564] | 1.16 |
| preview | 1 | 0.00207 [0.0015, 0.00285] | 0.00323 [0.00274, 0.00451] | 1.56 |
| preview | 100 | 0.0881 [0.0612, 0.112] | 0.214 [0.156, 0.279] | 2.43 |
| preview | 10,000 | 12.3 [9.74, 24.7] | 32 [24, 45] | 2.62 |
| find block | 1 | 0.00353 [0.00296, 0.00494] | 0.00445 [0.00384, 0.0062] | 1.26 |
| find block | 100 | 0.0991 [0.0812, 0.145] | 0.148 [0.124, 0.213] | 1.49 |
| find block | 10,000 | 9.72 [8.5, 14] | 14.4 [12.6, 21.3] | 1.48 |

*Table 15. Go functions on `main`. The last two columns are medians per operation.*

| Operation | Models | Milliseconds | MB allocated | Allocations |
| --- | ---: | ---: | ---: | ---: |
| parse | 1 | 0.223 [0.217, 0.236] | 0.0628 | 688 |
| parse | 100 | 19.4 [18.9, 19.9] | 3.87 | 39,108 |
| parse | 10,000 | 1,524 [1,496, 1,592] | 391 | 3,875,613 |
| compile | 1 | 0.251 [0.242, 0.259] | 0.0722 | 726 |
| compile | 100 | 19.2 [18.8, 19.7] | 3.92 | 39,158 |
| compile | 10,000 | 1,644 [1,603, 1,727] | 395 | 3,875,707 |
| decompile | 1 | 0.0108 [0.00976, 0.013] | 0.00744 | 35 |
| decompile | 100 | 0.423 [0.399, 0.468] | 0.191 | 1,635 |
| decompile | 10,000 | 48.4 [46.9, 49.8] | 20.5 | 169,814 |
| syntax tree as JSON | 1 | 0.237 [0.234, 0.244] | 0.0635 | 695 |
| syntax tree as JSON | 100 | 19.4 [19.1, 20.3] | 3.98 | 39,230 |
| syntax tree as JSON | 10,000 | 1,767 [1,713, 1,803] | 398 | 3,885,680 |

![Memory](../figures/fig15_memory.png)

*Figure 15. Memory allocated by one operation. For the Dashboard it is the growth of the heap, a lower bound where the garbage collector runs meanwhile, as from 1,000 models on.*

**Run time.** Time grows in proportion to the number of models. A save of a route with ten models takes 0.281 ms without the three fixes and 0.326 ms with them. The fixed save also writes two more settings per model, so part of the difference is text that was missing before. The preview takes 2.43 times as long for 100 models, because it now escapes strings and formats numbers as the save does. It still needs only 0.214 ms. Finding a block costs 1.49 times as much, since the scan now looks at quotes and comments. For ten models, every difference is far below a millisecond.

**Memory.** A save with 10,000 models lets the heap grow by 98.4 MB instead of 65.5 MB, for a text of 1.7 MB. In Go, parsing dominates: it allocates 391 MB for the same text, and compiling hardly more. The fixes did not change this. We measured memory twice more on 29 December 2026 ([first repeat](../results/exp16/memory-repeat/summary.json), [second repeat](../results/exp16/memory-repeat-2/summary.json)). The Go allocations agree within 2%, and the heap growth within 6%, with one exception: in the first repeat, with all fixes and 1,000 and 10,000 models, it was 7.15 and 118 MB instead of 6.65 and 98.4 MB. The second repeat gave the original values again. We did not find out why the first one differed, so the growth at these sizes is a rough figure.

**Maintenance.** A new setting of a model reference needed a change in two printers before D, and needs one now. It must still be added by hand to the Go tree, its JSON form, the parser, the compiler, two decompiler functions, the TypeScript types and the copy to the form. Nothing in the build fails when one is forgotten.

## 15. Failure Cases and Remaining Defects

These reproduce with all four fixes on the revisions that we tested. None was part of the four issues. The list holds what we found within the scope of Section 9 and is not complete. The identifiers are those of [EXP-18](../results/exp18/summary.json).

| | What happens | Where |
| --- | --- | --- |
| R1 | if a candidate iteration lists the same models as the route, the round trip replaces the route's `reasoning`, `effort`, `mode` and `weight` by those of the iteration, and drops `rung`, after which a ladder cannot be loaded | Go decompiler |
| R2 | a whole weight from 2^63 on is written in a form that the parser refuses | Go decompiler |
| R3, R4, R5 | an unknown option, `reasoning_family`, or a `rung` with a decimal point is ignored without a message, and a save removes it | Go parser |
| R6 | if a line in a multi-line string looks like the header of the route, the edit goes into the string | Builder |
| R7 | an edit of an indented top-level route is dropped | Builder |
| R8 | an edit in a recipe with a comment after its header is dropped | Builder |
| R9 | an edit of a route whose name uses other escapes than the Dashboard writes is dropped | Builder |
| R10 | an edit in a recipe turns Windows line ends in its strings into Unix ones | Builder |
| R11 | a save removes spaces around a route's description | Builder |
| R12 | an empty row in the list of models is saved as `MODEL ""`, and the preview does not show it | Builder |
| R13 | comments inside an edited route are removed | Builder |
| R14 | a `rung` above 2^53 is rounded | JSON, JavaScript |
| R16 | a byte that is not valid UTF-8 becomes a replacement character | JSON |
| R17 | explicit zeros and empty strings leave the text | design of the Go tree |
| R18 | the preview shortens white space inside a quoted signal name | preview |
| R19 | an edit of a route that comes from a `DECISION_TREE` is dropped | Builder |

A candidate R15, that a second `MODEL` statement would be lost, did not reproduce.

R1 is the most important of these. It is the same gap that A closed for `reasoning_description`, still open for five other settings. For four of them it changes deployed values without a message; without `rung`, the loader refuses the configuration. R6 to R9 explain most failures of EXP-11. They share a cause: the header is still found by a regular expression. R13 and R17 may be accepted limits of the design. We tested the mutation functions directly for R6 to R19. Afterwards we repeated R6 to R9, R11 to R13, R18 and R19 in Chromium, with the same results. In R7, R8, R9 and R19 the Builder even reports "Saved". For R10, the normal editor already turned Windows line ends into Unix ones when we pasted text, so the case needs the plain-text fallback editor.

**State upstream.** We read these states on 29 December 2026.

| Report | Covers | Reported by | Accepted | Assigned | Fix |
| --- | --- | --- | --- | --- | --- |
| [#10438](https://github.com/vllm-project/semantic-router/issues/10438) | R1 | the author | no | no | none submitted |
| [#10443](https://github.com/vllm-project/semantic-router/issues/10443) | R7, R8, R9, R19: the message "Saved" | the author | no | no | none submitted |
| [#10444](https://github.com/vllm-project/semantic-router/issues/10444) | R6, R7, R8, R9: the search for headers | the author | no | no | none submitted |
| [#10445](https://github.com/vllm-project/semantic-router/issues/10445) | R12 | the author | no | no | none submitted |
| [#9848](https://github.com/vllm-project/semantic-router/issues/9848) | unknown and mistyped options, as in R3 to R5 | Bevisy | yes | yes | [#9856](https://github.com/vllm-project/semantic-router/pull/9856) by Bevisy, **merged** on 29 December 2026 |

The four issues of the author are reports, not fixes. They mention local trial changes, which were never submitted and are neither contained nor evaluated here. #9856 was merged after the revision that we tested, and we have not run our experiments on it. R3 to R5 therefore describe `2637c030b`. The other entries have not been reported as issues.

**Causes.** We read each cause from the input, without looking at the result. It explains all 7,379 failures of EXP-11. In EXP-06, all 405 missing headers belong to names written with an escape that the Dashboard does not write. In EXP-08, all 321 routes that differ after B have white space inside a quoted name that the preview shortens ([results/causes](../results/causes/summary.json)). This shows where the failures occur. It does not prove that a certain change of the code would remove them.

**What did not work.** Our own hypothesis for RQ2 failed. An early version of the generator broke its own multi-line strings in documents with Windows line ends, which looked like a defect of the router until we compared it with the Go parser. The first run of EXP-02 counted harmless spellings as changes.

## 16. Integration and Upstream Contribution History

![Evolution of #9178](../figures/fig16_evolution.png)

*Figure 16. The three states of #9178.*

B's pull request was opened before C and D were merged and had to follow them. Its first version, `b5dfb9682`, was approved four times. #9250 then changed the line that prints the weight, next to the lines that B adds. The merge `48f97186f` resolved this and took in C, and the approvals were dismissed, as the project's rules require after new commits. Two reviewers approved again. D then moved the whole printer. The merge `9f4cf1b89` put B's two statements into the shared function, and the approvals were dismissed a second time. Zi-Yi-Ming, wilsonwu and guan404ming approved this version on 28 December 2026.

On 29 December 2026 #9178 was still open. No check had failed, and it carried the label `pr/blocked`. We make no prediction about its merge.

One review question shaped the result. The shared printer could have been part of #9178. Zi-Yi-Ming proposed to track it separately, and D became an issue and a pull request of its own. This kept both changes small, at the price of a second merge.

## 17. Threats to Validity

**Construct.** Nine settings stand for "configuration semantics". Whether the router then routes differently was not tested. A lost `rung` matters only for routes that use the ladder, and a lost description only where a selector reads it.

**Internal.** The author wrote the fixes, the tests and this study. We reduce this risk with an oracle that shares no code with the fixes, with old revisions as controls, with mutants, and with all raw results published. A mistaken idea of the DSL would affect both the generator and our reading of the results. The Go parser is the check on that.

**Comparisons of revisions** contain other upstream changes. Table 3 shows #9250 as a state of its own for this reason. Only Section 12 isolates the fixes.

**External.** This is one project and one kind of defect. The generated documents are denser than real ones, and the real files are public examples. We cannot say how many users were affected.

**Conclusion.** Zero failures in a population says nothing about inputs outside it. The intervals describe generators.

## 18. Limitations

- #9178 is not merged. Its final form may still change.
- Everything ran on one operating system. The browser tests used Chromium only.
- The Dashboard functions ran in Node, outside the browser, except in EXP-13.
- `reasoning_family` is not among the nine settings, because the Go parser does not read it.
- The report draws no conclusions about settings outside the scope of Section 9, and other defects may exist.
- The literature search was not systematic.

## 19. Future Work

1. Compare all settings in `candidateIterationsCoverModelRefs`, not three (R1).
2. Repeat EXP-18 on a revision with #9856, which reports unknown `MODEL` options (R3 to R5). Such a report would have exposed A at once.
3. Use the positions that the Go parser already puts into the JSON tree to find a block, in place of a regular expression (R6 to R9).
4. Add a test that fills every field of a model reference by reflection and sends it through the whole path. It would fail as soon as a setting is added at one place and forgotten at another.
5. Generate the TypeScript types and the copy to the form from the Go types.

## 20. Conclusion

Four defects had similar symptoms and different causes. A visual editor that replaces a statement it does not fully understand loses what it does not understand, and it does so silently. The four fixes stop this for the nine settings of a model reference on every population we tested, apart from Windows line ends in recipes. They work together, and no test of the project broke.

Two lessons go beyond this project. A preview that agrees with the saved text can agree on the wrong text. And a fix that removes an error message can reveal a silent loss underneath, so the count of silent failures should be watched while the count of visible ones falls.

The remaining work is mostly in one place: the editor should ask the parser where a block is, and should not search for it.

## References

1. J. N. Foster, M. B. Greenwald, J. T. Moore, B. C. Pierce, A. Schmitt. Combinators for bidirectional tree transformations. *ACM TOPLAS* 29(3), 17, 2007. [doi:10.1145/1232420.1232424](https://doi.org/10.1145/1232420.1232424)
2. A. Bohannon, J. N. Foster, B. C. Pierce, A. Pilkiewicz, A. Schmitt. Boomerang: resourceful lenses for string data. *POPL* 2008, 407–419. [doi:10.1145/1328438.1328487](https://doi.org/10.1145/1328438.1328487)
3. K. Czarnecki, J. N. Foster, Z. Hu, R. Lämmel, A. Schürr, J. F. Terwilliger. Bidirectional Transformations: A Cross-Discipline Perspective. *ICMT* 2009, 260–283. [doi:10.1007/978-3-642-02408-5_19](https://doi.org/10.1007/978-3-642-02408-5_19)
4. M. Antkiewicz, K. Czarnecki. Framework-Specific Modeling Languages with Round-Trip Engineering. *MoDELS* 2006, 692–706. [doi:10.1007/11880240_48](https://doi.org/10.1007/11880240_48)
5. L. Angyal, L. Lengyel, H. Charaf. A Synchronizing Technique for Syntactic Model-Code Round-Trip Engineering. *ECBS* 2008, 463–472. [doi:10.1109/ECBS.2008.33](https://doi.org/10.1109/ECBS.2008.33)
6. T. Rendel, K. Ostermann. Invertible syntax descriptions: unifying parsing and pretty printing. *Haskell Symposium* 2010, 1–12. [doi:10.1145/1863523.1863525](https://doi.org/10.1145/1863523.1863525)
7. K. Matsuda, M. Wang. FliPpr: A Prettier Invertible Printing System. *ESOP* 2013, 101–120. [doi:10.1007/978-3-642-37036-6_6](https://doi.org/10.1007/978-3-642-37036-6_6)
8. B. Delaware, S. Suriyakarn, C. Pit-Claudel, Q. Ye, A. Chlipala. Narcissus: correct-by-construction derivation of decoders and encoders from binary formats. *PACMPL* 3(ICFP), 2019. [doi:10.1145/3341686](https://doi.org/10.1145/3341686)
9. X. Leroy. Formal verification of a realistic compiler. *Communications of the ACM* 52(7), 107–115, 2009. [doi:10.1145/1538788.1538814](https://doi.org/10.1145/1538788.1538814)
10. J.-H. Jourdan, F. Pottier, X. Leroy. Validating LR(1) Parsers. *ESOP* 2012, 397–416. [doi:10.1007/978-3-642-28869-2_20](https://doi.org/10.1007/978-3-642-28869-2_20)
11. Z. Yin, X. Ma, J. Zheng, Y. Zhou, L. N. Bairavasundaram, S. Pasupathy. An empirical study on configuration errors in commercial and open source systems. *SOSP* 2011, 159–172. [doi:10.1145/2043556.2043572](https://doi.org/10.1145/2043556.2043572)
12. T. Xu, J. Zhang, P. Huang, J. Zheng, T. Sheng, D. Yuan, Y. Zhou, S. Pasupathy. Do not blame users for misconfigurations. *SOSP* 2013, 244–259. [doi:10.1145/2517349.2522727](https://doi.org/10.1145/2517349.2522727)
13. T. Xu, Y. Zhou. Systems Approaches to Tackling Configuration Errors: A Survey. *ACM Computing Surveys* 47(4), 2015. [doi:10.1145/2791577](https://doi.org/10.1145/2791577)
14. C. A. Curino, H. J. Moon, C. Zaniolo. Graceful database schema evolution: the PRISM workbench. *PVLDB* 1(1), 761–772, 2008. [doi:10.14778/1453856.1453939](https://doi.org/10.14778/1453856.1453939)
15. Y. Zhang, J. Yang, Z. Jin, U. Sethi, K. Rodrigues, S. Lu, D. Yuan. Understanding and Detecting Software Upgrade Failures in Distributed Systems. *SOSP* 2021, 116–131. [doi:10.1145/3477132.3483577](https://doi.org/10.1145/3477132.3483577)
16. K. Claessen, J. Hughes. QuickCheck: a lightweight tool for random testing of Haskell programs. *ICFP* 2000, 268–279. [doi:10.1145/351240.351266](https://doi.org/10.1145/351240.351266)
17. X. Yang, Y. Chen, E. Eide, J. Regehr. Finding and understanding bugs in C compilers. *PLDI* 2011, 283–294. [doi:10.1145/1993498.1993532](https://doi.org/10.1145/1993498.1993532)
18. T. Y. Chen, F.-C. Kuo, H. Liu, P.-L. Poon, D. Towey, T. H. Tse, Z. Q. Zhou. Metamorphic Testing: A Review of Challenges and Opportunities. *ACM Computing Surveys* 51(1), 2018. [doi:10.1145/3143561](https://doi.org/10.1145/3143561)
19. E. T. Barr, M. Harman, P. McMinn, M. Shahbaz, S. Yoo. The Oracle Problem in Software Testing: A Survey. *IEEE TSE* 41(5), 507–525, 2015. [doi:10.1109/TSE.2014.2372785](https://doi.org/10.1109/TSE.2014.2372785)
20. A. Zeller, R. Hildebrandt. Simplifying and isolating failure-inducing input. *IEEE TSE* 28(2), 183–200, 2002. [doi:10.1109/32.988498](https://doi.org/10.1109/32.988498)
21. J. Regehr, Y. Chen, P. Cuoq, E. Eide, C. Ellison, X. Yang. Test-case reduction for C compiler bugs. *PLDI* 2012, 335–346. [doi:10.1145/2254064.2254104](https://doi.org/10.1145/2254064.2254104)
22. Y. Jia, M. Harman. An Analysis and Survey of the Development of Mutation Testing. *IEEE TSE* 37(5), 649–678, 2011. [doi:10.1109/TSE.2010.62](https://doi.org/10.1109/TSE.2010.62)
23. R. Just, D. Jalali, L. Inozemtseva, M. D. Ernst, R. Holmes, G. Fraser. Are mutants a valid substitute for real faults in software testing? *FSE* 2014, 654–665. [doi:10.1145/2635868.2635929](https://doi.org/10.1145/2635868.2635929)
24. P. Runeson, M. Höst. Guidelines for conducting and reporting case study research in software engineering. *Empirical Software Engineering* 14, 131–164, 2009. [doi:10.1007/s10664-008-9102-8](https://doi.org/10.1007/s10664-008-9102-8)
25. E. B. Wilson. Probable Inference, the Law of Succession, and Statistical Inference. *JASA* 22(158), 209–212, 1927. [doi:10.1080/01621459.1927.10502953](https://doi.org/10.1080/01621459.1927.10502953)
26. T. Bray (ed.). The JavaScript Object Notation (JSON) Data Interchange Format. RFC 8259, 2017. [doi:10.17487/RFC8259](https://doi.org/10.17487/RFC8259)

## Appendix A. Reproduction Instructions

```
npm ci && scripts/verify.sh            # checks every number, table and report against the recorded results
scripts/setup.sh core                  # builds the upstream revisions
experiments/run_all.sh core            # runs EXP-01 to EXP-12, EXP-14, EXP-18 and the causes check
scripts/setup.sh full && experiments/run_all.sh full   # adds the browser, mutation and regression experiments
experiments/exp16.sh memory; experiments/exp16.sh time   # time on a quiet machine
```

[REPRODUCIBILITY.md](../REPRODUCIBILITY.md) lists versions, seeds, run times and disk use.

## Appendix B. Complete Bug Timeline

[evidence/timeline.csv](../evidence/timeline.csv) holds 30 events with time, person and link. [references/upstream.md](../references/upstream.md) holds the approvals of #9178 by revision.

## Appendix C. Source-Level Change Analysis

| Fix | Function or type | Change |
| --- | --- | --- |
| A | `ModelRef`, `ModelRefJSON`, `rawToModelRef`, `appendModelRef`, `compileCandidateIteration`, `decisionToRoute`, `configModelRefToDSLModelRef`, `modelRefOptions`, `candidateIterationModelRefOptions` | carry `reasoning_description` |
| A | `candidateIterationsCoverModelRefs` | compares descriptions too |
| B | `RouteModelInput`, `ASTModelRef` | declare both settings |
| B | `astModelToInput` | copies both |
| B | `serializeModelRef` | prints both |
| C | `findBlockClose`, `blockSpan` | new; replace the loops in `findBlock`, `findBlockFromIndex` and `mutateBuilderRecipeSource` |
| D | `serializeModelRef` | new; called by `serializeRouteBody` and `routeDslPreview` |

The production patches are in [integration/patches/](../integration/patches/).

## Appendix D. Experimental Configuration

| Seeds | Tools |
| --- | --- |
| EXP-03: 3001; EXP-05: 5001; EXP-06: 6001; EXP-07: 7001; EXP-08: 8001; EXP-09: 9001; EXP-10: 10001; EXP-11: 11001 to 11005; EXP-14: 14001 | Go 1.25.14, Node 25.9.0, esbuild 0.28.1, Python 3.12.9, matplotlib 3.11.2, Chromium through Playwright |

[evidence/revisions.txt](../evidence/revisions.txt) holds the full commit identifiers.

## Appendix E. Regression Test Inventory

| Tests | Belongs to |
| --- | --- |
| `reasoning_description_roundtrip_test.go` and changes in Go DSL tests | A |
| `editorRoute.test.ts`, `builder-route-model-options.spec.ts` | B |
| `dslMutations.test.ts`, `builderPageRoutingScopeSupport.stringLiterals.test.ts`, `builder-braces-in-strings.spec.ts` | C |
| `editorRoutePreview.test.ts`, `builder-route-preview.spec.ts` | D |
| `dslRouteBlock.test.ts` | existing, run as a control |

## Appendix F. Historical and Current CI Evidence

| Pull request | Upstream checks |
| --- | --- |
| #9011 | One Go test failed at first. The same test failed on `main`, and [#9021](https://github.com/vllm-project/semantic-router/pull/9021) by Xunzhuo repaired it. No failed check on the final head. |
| #9246, #10250 | No failed check on the final heads. |
| #9178 | On `9f4cf1b89`: 10 checks passed, 2 neutral, 49 skipped, none failed. |

Skipped checks belong to parts of the project that the change does not touch. The results in Table 11 are our own.

## Appendix G. Negative Results

- EXP-11 did not reach zero failures (Section 11.6).
- EXP-08 did not reach equal conditions in preview and save (R18).
- The expected conflict between B and C did not exist (Section 5.1).
- Candidate R15 did not reproduce.

## Appendix H. Data Dictionary

[results/README.md](../results/README.md) describes every result file and column. [report/numbers.json](numbers.json) names, for each number in this report, its value, unit, numerator, denominator, source file, tested revision and experiment.

## Appendix I. Remaining Defects

The minimal input, the observed and the expected result of each entry in Section 15 are in [results/exp18/summary.json](../results/exp18/summary.json).

## Appendix J. Artifact Integrity

`SHA256SUMS` covers every file. `scripts/audit.py` recounts the results from raw rows with separate code in another language, and `scripts/audit_tables.py` checks the numbers in the finished reports. [evidence/publication-audit.md](../evidence/publication-audit.md) records the last audit.

**AI assistance.** Claude, an AI model by Anthropic, was used for programming, analysis and drafting under the author's direction.
