# Build

Nothing has to be built to check the recorded results. This page is for running the experiments again.

## Requirements

| Tool | Tested | For |
| --- | --- | --- |
| Go | 1.25.14 | the upstream package `pkg/dsl`, behind `src/oracle` |
| Node.js and npm | 25.9.0 | the Dashboard's functions and all experiments |
| Python | 3.12.9 | figures, numbers, reports, audits |
| git, patch, tar, shasum | macOS 14 | fetching and preparing the revisions |
| Chromium | through Playwright | EXP-13 only |
| XeLaTeX | TeX Live 2026 | PDFs only; needs Times New Roman, Menlo, Songti SC and Songti TC |

## Steps

```
scripts/setup.sh core      # upstream revisions, four Go programs, bundles, eight combinations of fixes
scripts/setup.sh full      # also three complete trees with their npm packages
```

`setup.sh` fetches the eleven commits in `evidence/revisions.txt` from the public repository. The experiments run nine of them; the first two states of #9178, `b5dfb9682` and `48f97186f`, are there for its history. `UPSTREAM` can name a local clone instead. It writes
only below `build/`, or the directory in `BUILD`, and into the caches of Go and npm. Finished steps are skipped, so it can be repeated.

What it makes:

| Path below `build/` | Contents |
| --- | --- |
| `sr.git` | the fetched commits |
| `bin/oracle-*` | upstream's Go package at three revisions, and `main` without A, each with the small program in `src/oracle` |
| `bundles/rev-*.mjs` | the Dashboard's modules at each revision, bundled for Node.js |
| `bundles/ab-*.mjs` | `main` with each combination of B, C and D, made with `integration/patches/` |
| `real/` | upstream's configurations, checked against `datasets/real-world/files.sha256` |
| `full/{main,int,none}` | complete trees: `main`, `main` with B, `main` without C and D |

The upstream sources are used unchanged except for these patches. Nothing is written to an existing checkout.

## Reports

```
python scripts/figures.py            # figures/
python scripts/cite_numbers.py       # report/numbers.json
python scripts/report.py             # README.md, report/*.md, report/*.pdf
```

`scripts/report.py --no-pdf` leaves the PDFs alone.

## Archive

`scripts/package.sh VERSION` writes `SHA256SUMS`, builds the ZIP next to the repository, unpacks it elsewhere and runs `scripts/verify.sh`
in the copy.
