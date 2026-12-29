# Changes after the plan was frozen

The plan is `experiments/plan.md`. It was fixed before EXP-02 and has not been edited since. This repository begins with the published
version, so its history cannot prove that date. What was done differently, and why:

| Experiment | Change | Reason | Effect on the results |
| --- | --- | --- | --- |
| 02 | The generated configurations give `mode` only to models of a reasoning family, declare every LoRA adapter they use, and set `rung` only in decisions with `retention.move` | The first run stopped: the configuration loader refuses anything else | The grid covers what the loader accepts. Values that only the DSL allows are covered by 04, 05 and 11 |
| 02 | Two spellings with one meaning are treated as equal: an unset and a false `use_reasoning` after loading, and `param_size` on the model or on the reference | The first run counted them as changes. The loader's source shows that it treats them alike | Fewer false alarms. The differences themselves are described in the report |
| 09, 11, 14 | Split into parts that run side by side | Run time | None: every case is named by its seed and index |
| 10 | Weights of 2^63 and more moved from the shared population to a table of their own | Go cannot read back whole numbers of that size that it wrote itself, which hid every other comparison | Reported as residual defect R2 |
| 11 | Multi-line strings are written with escapes in documents with CRLF line ends | The generator's own line-end conversion changed the text it expected | The generator and the Go parser now agree on all 95,000 readable documents |
| 06 | On 28 December 2026 the rule that counts blocks with a brace in a string or comment was corrected | A second count with separate code found it: the old pattern also matched the text between two strings | 18,437 such blocks instead of 23,408, and 11,584 others instead of 6,613, of which 112 have a header that is not found. No outcome of a block changed |
| 13 | The specs also run on `main` without fixes C and D, and ten times on the final tree | The specs of C and D were otherwise never seen failing | More controls |
| 13 | Three of the first 20 runs (two with B, one without) hit the 30 s limit while the development server compiled its first page on a loaded machine. Both configurations were run again, and the results hold the second runs | Cold start | The first runs are described in the report |
| 15 | Mutants of the Go code were added to the eight Dashboard mutants that the plan names, and two that should change nothing | Fix A had no mutants | More mutants |
| 16 | The time half ran twice. During the first run other builds raised the load average from 5.8 to about 20, so the second run is reported | The plan asks for a quiet machine | The ratios between the two states differ by at most 0.13 between the runs. The first summary is kept in `results/exp16/dashboard-busy/` |
| 13 | The time limits for starting the server and for each test were raised for later runs | On a machine with a load above 100, the development server and the compiler did not start in time | None on the recorded results |
| 17 | The Go tests ran on `main` as well | The first run left them out, because B changes no Go file | Both states pass 3,601 of 3,602 tests |
| 17 | The files with failing tests were run again alone | Their failures were time limits on a loaded machine | Both outcomes are reported |
| causes | On 29 December 2026 a check was added that compares every remaining failure of EXP-06 and EXP-08 with one property of its input | It explains why these counts do not reach zero | Not in the plan. Written after the failures were known, so it describes them and tests no prediction |
