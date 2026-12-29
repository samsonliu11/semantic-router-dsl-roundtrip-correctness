# Results

One directory per experiment. `summary.json` holds the counts, `*.jsonl.gz` one JSON row per case. `scripts/audit.py` counts the rows again
and compares. Outcomes of a value: `kept`, `lost`, `altered`, `unreadable` (the text is refused), and `added` for one from nowhere.
A *state* such as `before B` names the revision in `evidence/revisions.txt`; the summary gives its hash. Flags are 0 or 1.

| File | Row |
| --- | --- |
| `exp01/tests-{A,B,C,D}.json` | tests that each fix brought along, run before and after it: names of the failed ones, totals |
| `exp02/cases.jsonl.gz` | `subject` (Go revision; `main-noA` is `main` without A), `i`, `place` (route or candidate iteration), `ref` and `rung2` (input), damage in the text (`inText`), after the merge (`merged`) and inside the iteration (`inner`) |
| `exp03/cases.jsonl.gz` | state, document, kind of edit, refused, any value damaged, edit not applied, everything else kept, then values kept, lost, altered, unreadable |
| `exp04/*/cases.jsonl.gz` | population, case, same text, same references, same configuration, damage in the preview, damage in the saved text, digests of both texts. `null`: at least one text was refused |
| `exp04/*/texts.jsonl.gz` | the same for the historical populations, with the input and both texts in full |
| `exp05/values.jsonl.gz` | population, string, outcome before D, value read back if different, outcome after D, right in all six string settings, right in the preview |
| `exp06/failures.jsonl.gz` | state, document, kind of block, name, outcome, true end, end found. Only blocks that were not found correctly |
| `exp07/weights.jsonl.gz` | writer, population, number, outcome, value read back if different |
| `exp08/differences.jsonl.gz` | state, route, `rejected` or the fields that differ. Only routes that differ |
| `exp09/*/cases.jsonl.gz` | path, state, number of round trips, case, values not kept |
| `exp10/writerFailures.jsonl.gz` | random strings that a writer did not preserve. Empty: there were none |
| `exp11/*/cases.jsonl.gz` | side, document, kind, feature, cause, violated properties joined by `+` (empty: none), then values expected, kept, lost, altered, unreadable, added |
| `exp12/files.jsonl.gz` | file, status (`used`, `duplicate`, `no references`, `not loaded` with the reason), digest of the loaded names and model references, decisions, references |
| `exp12/edits.jsonl.gz` | state, file, route, violated properties |
| `exp13/*.json` | runs of each browser test: passed, failed, timed out |
| `exp14/*/cases.jsonl.gz` | fixes, configuration, refused, intact, edit dropped, preview agrees, then values kept, lost, altered, unreadable, added |
| `exp15/summary.json`, `exp15/go/summary.json` | each fault, the tests that failed, and what our properties found. The first entry is the unmodified code |
| `exp16/memory/` | heap growth of one save in the Dashboard; bytes and allocations of one Go operation |
| `exp16/memory-repeat/`, `exp16/memory-repeat-2/` | the same, measured twice more on 29 December 2026 |
| `exp16/dashboard/`, `exp16/go/` | run times, with the load of the machine. `exp16/dashboard-busy/` is a first run that other programs disturbed; it is not used |
| `exp17/*.json` | one check of the whole project per file, without (`main`) and with B (`int`) |
| `causes/summary.json` | headers that EXP-06 misses and routes that differ in EXP-08 after B, each against one property of its input. `other` would be a failure without that property |
| `exp18/summary.json` | candidates for remaining defects: smallest input, observed, expected, reproduced or not |

`report/numbers.json` names for every published number its value, unit, numerator, denominator, source file, revision and experiment.
