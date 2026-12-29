# Reproducibility

Measured on macOS 14.2.1 with an Intel Core i9-9880H (8 cores, 16 threads) and 16 GB of memory, using Go 1.25.14, Node.js 25.9.0 and
Python 3.12.9. No other system was tested.

```
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
```

## Check without rerunning the experiments: about a minute

```
scripts/verify.sh
```

It needs Python and Node.js, but neither Go nor the network. It

1. runs the tests of the generator, the metrics and the independent reader,
2. generates all corpora again and compares their SHA-256,
3. builds every number, table and Markdown report again from the results and compares them with the files here,
4. recounts published numbers from the raw rows with separate code (`scripts/audit.py`), and the tables of the finished reports in all
   three languages (`scripts/audit_tables.py`),
5. compares every file with `SHA256SUMS`.

## Run the experiments again

```
npm ci
scripts/setup.sh core
OUT=$PWD/build/results experiments/run_all.sh core
diff -r results build/results
```

`diff` then names only the directories that the core run does not cover: `exp13`, `exp15`, `exp16`, `exp17`.

| Step | Command | Time | Disk |
| --- | --- | --- | --- |
| Fetch and build, core | `scripts/setup.sh core` | 2 min | 1.5 GB |
| EXP-01 to 12, 14, 18, causes | `experiments/run_all.sh core` | 19 to 26 min, busy machine | 10 MB |
| Fetch and build, full | `scripts/setup.sh full` | about 5 min more | 2 GB more |
| EXP-13, 15, 17 | `experiments/run_all.sh full` | about 40 min | 1 GB |
| EXP-16, memory | `experiments/exp16.sh memory` | 2 min | |
| EXP-16, time | `experiments/exp16.sh time` | 7 min, quiet machine | |
| Figures, PDFs | `python scripts/figures.py && python scripts/report.py` | 2 min | |

Everything except EXP-13, EXP-16 and the seconds in EXP-17 is deterministic: a second run gives the same bytes. Times depend on the machine.
On a busy machine, unit tests in EXP-17 and browser tests in EXP-13 can hit their time limits.

## When the results were made

| Results | Run on |
| --- | --- |
| EXP-01 to 12, EXP-14, EXP-18 and `causes` | 29 December 2026, for this version |
| EXP-13, EXP-15, EXP-17 | 28 December 2026. Repeated on 29 December with the same results, except for which unit tests hit their time limit ([audit](evidence/publication-audit.md)) |
| EXP-16, time | 28 December 2026, one machine, not repeated for this version. These are historical measurements |
| EXP-16, memory | 28 December 2026. Measured twice more on 29 December, see `results/exp16/memory-repeat`, `results/exp16/memory-repeat-2` and Section 14 of the report |

The revisions under test are the same for both days.

EXP-13 needs `npx playwright install chromium` in `build/full/int/dashboard/frontend`, and the ports 3101 to 3103.

## Recount from new answers

`scripts/audit.py` counts again what the recorded rows contain. For numbers without such rows, `scripts/recount.sh` runs the programs under
test again, stores their answers and counts with separate code. It needs `scripts/setup.sh core` and takes about five minutes on a quiet
machine. Two cited numbers cannot be repeated, because they record the load of the machine at one moment.

## Seeds

| Experiment | Seed | Items |
| --- | --- | --- |
| EXP-03 | 3001 | 300 documents |
| EXP-05 | 5001 | 18,199 strings |
| EXP-06 | 6001 | 10,000 documents |
| EXP-07 | 7001 | random numbers |
| EXP-08 | 8001 | 5,000 routes |
| EXP-09 | 9001 | 200 cases per path |
| EXP-10 | 10001 | random references and texts |
| EXP-11 | 11001 to 11005 | 20,000 documents each |
| EXP-14 | 14001 | 2,000 configurations |
| EXP-15 | 11001 | the first 2,500 documents of EXP-11 |

EXP-02, EXP-04 and EXP-12 are complete enumerations and have no seed. The random generator is `algorithms/prng.mjs`.

## Revisions

[evidence/revisions.txt](evidence/revisions.txt) lists every upstream commit under test. Upstream `main` is the state of 28 December 2026.
Pull request #9178 is taken at its head `9f4cf1b89`. If it has been merged or changed since, these commits still show what was tested.
