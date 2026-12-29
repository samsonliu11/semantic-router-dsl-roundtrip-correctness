# Publication audit

Version 1.0.0, 29 December 2026. The author's own audit, made with the AI assistance named in Appendix J of the report, not an external
review.

## What was checked

| Check | Result |
| --- | --- |
| Numbers | 412 of 539 published numbers were recounted and are equal, among them 109 of the 152 cited in the texts. `scripts/audit.py` counts from raw rows with code of its own. `scripts/recount.sh` recounts 40 of the other 43 from new answers of the programs under test, again with separate code. Prettier was run again for one. Two record the load of the machine at one moment and cannot be repeated |
| Tables | 1,185 cells of Tables 1 to 13 in the three finished reports agree with the raw rows |
| Languages | the same numbers, tables, figures, formulas, citations and section counts in English, Simplified and Traditional Chinese |
| Core workflow from an empty directory, 29 December 2026 | `npm ci`, `scripts/setup.sh core` and `experiments/run_all.sh core`, with upstream commits from GitHub and packages from npm. All 60 result files are byte for byte the published ones. Both steps together took 29 minutes |
| Full build and EXP-13, EXP-15, EXP-17, 29 December 2026 | Built with `scripts/setup.sh full` on top of an existing core build. EXP-13 and EXP-15 give the recorded results. In EXP-17 the type check, ESLint, Prettier, the bundle sizes and the Go tests give the recorded results. Of the unit tests, 3 on `main` and 3 with B hit a time limit on the busy machine, instead of 6 and 5. Run alone they pass, one of them only at the second attempt. The published files are the recorded ones of 28 December |
| EXP-16, memory, 29 December 2026 | Measured twice more. Go allocations agree within 2%. In the first repeat, the heap growth of the Dashboard with all fixes is 118 MB instead of 98.4 MB for 10,000 models, and 7.15 MB instead of 6.65 MB for 1,000. The second repeat gives the original values. All three measurements are published, and Section 14 of the report says so |
| Corpora | the generators give the stored files and the 11 recorded digests again |
| Texts of EXP-04 | 20,898 previews and saved texts are read by an independent reader, `src/refparser`. It refuses the same texts as the Go parser and finds the same losses |
| PDFs | no missing glyph, no empty page, no line beyond the margin by more than 3 pt |
| Patches | each applies without conflict to the base named in `integration/README.md` |
| Upstream states | read from GitHub on 29 December 2026: issues, pull requests, approvals, checks and merges |
| Links | all local links and headings resolve |
| Private data | no local user names, machine paths, host names, e-mail addresses, tokens or session links in any file, compressed files, PDF text and image metadata included |
| Licenses | see `LICENSES.md`. No upstream source file, test or configuration is copied, apart from the lines in the patches |

## Corrections before publication

- EXP-06 first counted 23,408 blocks with a brace in a string or comment, and 6,613 others. The pattern also matched text between two
  strings. The right counts are 18,437 and 11,584, and the header of 112 of the latter is not found. The outcome of every block stays the same.
- R1 affects five settings, not four: `rung` is dropped too, and a ladder then cannot be loaded.
- `experiments/exp16.sh` ignored `OUT` and would have overwritten the recorded measurements. `scripts/suites.sh` went on when its tree was missing.
  Both are corrected.
- A claim in the README about silent changes named the whole configuration. It was measured for model settings and now says so.

## What was not checked

- Any system other than macOS, and the one Go test that needs Helm.
- The run times of EXP-16 a second time. They were measured on 28 December 2026.
- R1 to R5, R14, R16 and R17 in a browser. R1 to R5 are defects of the Go code.
- The state of upstream after 29 December 2026, and the revision with #9856.
- Settings outside the scope of Section 9 of the report. It draws no conclusions about them.
- Nobody but the author has reviewed this study.
