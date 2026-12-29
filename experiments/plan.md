# Experiment plan

Frozen on 2026-12-28, before EXP-02 to EXP-18 were run. Later changes are listed in
`evidence/changes-after-freeze.md`, not made here.

## What was known at the freeze

The four issues, the pull requests, their review history and the numbers their authors published were
known. EXP-01 had been run as the first check of the harness. A smoke test of the Go oracle had already
shown one residual defect: a decision whose candidate iteration lists the same models as its
`modelRefs` with different `use_reasoning` values. EXP-02 and EXP-18 therefore test that defect as a
known one, not as a prediction.

## Notation used by the metrics

A *populated attribute* is one of the model name, `reasoning`, `effort`, `mode`, `reasoningDescription`,
`lora`, `paramSize`, `weight` or `rung` of one model reference, with a value the Go AST can tell from
"unset". An explicit `reasoning = false` is populated. A zero number and an empty string are not,
because the Go types cannot represent the difference; they are counted separately.

For every populated attribute of every tested document exactly one outcome holds:

| Outcome | Meaning |
| --- | --- |
| kept | read back with the same value |
| lost | read back as unset |
| altered | read back with another value |
| unreadable | the parser rejects the whole document |

N_expected is the number of populated attributes in all tested documents, rejected ones included, so
the four outcomes add up to it. The rates are

- loss L = N_lost / N_expected, alteration A = N_altered / N_expected
- rejection P = N_rejected / N_tested, over documents
- preview divergence D = N_divergent / N_comparable, over routes whose preview and save both exist
- regression R = N_newly failing / N_passing before, over tests of an unchanged suite

A document is *intact* when every populated attribute is kept and none is added.

## Research questions

| | Question | Hypothesis | Experiments | Supported when |
| --- | --- | --- | --- | --- |
| RQ1 | Which transformations lose information? | Each case has its own losing step: A in Decompile and Compile, B in the AST-to-form copy and the save, C in block location, D in the preview | 01, 02, 03, 14 | each step loses only the predicted attributes, and restoring that step alone removes the loss |
| RQ2 | Can an unrelated visual edit alter configuration without a validation error? | Yes before the fixes, no after them for the nine attributes | 03, 11, 12 | silent changes > 0 before and = 0 after |
| RQ3 | How often do the preview and the saved block differ? | In most populated routes before #10250 | 04, 08 | measured D; no threshold |
| RQ4 | Does tracking strings and comments locate blocks correctly? | Yes for every document the Go lexer accepts | 06, 10, 15 | same spans as the generator and the Go lexer |
| RQ5 | Does one shared serializer remove the divergence for supported attributes? | Yes | 04, 08, 15 | D = 0 after, and D > 0 when the sharing is undone |
| RQ6 | Do the four fixes work together without regressions? | Yes | 13, 14, 17 | R = 0 against an unmodified baseline |
| RQ7 | What still fails? | Unsupported attributes and constructs outside model references | 12, 18 | open question, answered by a list |
| RQ8 | What do the fixes cost to run and to maintain? | No practically relevant run time; fewer places to change per attribute | 16 | measured |

## Subjects

| Name | Go package | Dashboard code |
| --- | --- | --- |
| before A / after A | `73c381109` / `ce89e0929` | |
| before C / after C | `main` | `c256272a8` / `8177d6f3b` |
| before D / after D | `main` | `e2c862c35` / `30a3b21f6` |
| before B / after B | `main` | `30a3b21f6` / `9f4cf1b89` |
| ablation | `main` with and without A | eight combinations of B, C and D on one common base |

`main` is `2637c030b825f62a7c40c2f0f64d486dd2b36e68`. A comparison of two historical revisions includes
every upstream change between them. Only the ablation isolates one fix.

## Experiments

| | Population | Seeds | Control |
| --- | --- | --- | --- |
| 01 | published reproductions; each fix's tests on its parent's sources | | the same after the fix |
| 02 | grid of config attributes, in `modelRefs` and in `candidateIterations` | | omitted attributes stay omitted |
| 03 | 300 generated documents x 7 edits that do not touch a model | 3001 | the edit itself is applied; other blocks keep their bytes |
| 04 | the historical 3,240 and 243 cases, regenerated; a full grid of all nine attributes | | plain-value cases |
| 05 | the historical 5,451 strings; the same in all six string attributes; 20,000 random strings; literals as an existing document can spell them | 5001 | strings that need no escape |
| 06 | 10,000 valid documents with braces, quotes and comment marks in strings and comments; 2,000 malformed ones, reported apart | 6001 | documents without special characters |
| 07 | 20,000 random doubles, boundary values, integers around 2^53 and 2^63 | 7001 | short decimals |
| 08 | the grid of 04 as text, parsed text, AST and compiled configuration; 5,000 whole routes | 8001 | |
| 09 | 200 documents, 1 to 100 round trips, backend and Builder loops | 9001 | |
| 10 | 20,000 random references written by Go and by TypeScript and read by Go; block spans of 06 | 10001 | |
| 11 | 100,000 documents: valid, boundary and invalid | 11001 to 11005 | the unfixed code on the same documents; invalid documents must be rejected |
| 12 | every YAML and DSL configuration in the upstream repository at `main` | | |
| 13 | the Builder specs in a real browser against the real compiler | | the same specs without the fix |
| 14 | 2,000 configurations x 16 combinations of A, B, C, D | 14001 | the combination with all four |
| 15 | mutants of the fixed code | | the unmutated code passes |
| 16 | 1 to 10,000 models | | warm-up runs dropped, order interleaved |
| 17 | the full frontend suite, type check, lint, formatting, build, Go DSL and config tests | | `main` without the fix |
| 18 | a list of candidate defects, each with a minimal input | | |

## Statistics

The grids are exhaustive over stated values, so their results are counts, not estimates, and get no
interval or significance test. The random corpora are samples from stated generators. A rate from them
gets a 95% Wilson interval, which speaks about the generator and not about real configurations. The
unit of analysis is the document. Repeating a deterministic run adds no evidence. Results of 11 are
also given per seed. Run times are compared by medians with the 5th and 95th percentile.

## Rules

- Regenerated historical numbers are reported beside the published ones, equal or not.
- The 3,240-case matrix does not vary `reasoning_description` or `rung`. It is not evidence for #9178's
  attributes.
- Overlapping populations are not added up.
- A failing property is reduced to a minimal input and kept with its seed, whatever its cause.
- An experiment that cannot be finished is reported as INCONCLUSIVE or NOT RUN.
- Zero failures in a population says nothing about inputs outside it.
