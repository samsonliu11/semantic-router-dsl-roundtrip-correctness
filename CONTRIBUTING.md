# Contributing

Corrections matter most: a wrong number, a wrong credit, a missing source, a defect that does not reproduce.

- **Defects in the router belong upstream.** Please report them to
  [vLLM Semantic Router](https://github.com/vllm-project/semantic-router), not here, and report anything that affects security
  privately, as that project's security policy asks.
- **Do not change recorded results.** `results/` and `experiments/plan.md` are a record. A correction goes next to them, with a note in
  `CHANGELOG.md`. A new run after a change to an experiment is listed in `evidence/changes-after-freeze.md`.
- **Decide first, then look.** A new experiment states its hypothesis and what would refute it before it runs.
- **Tests stay strict.** Fix the cause, not the assertion.
- **No number by hand.** Reports are filled from `report/numbers.json`, which `scripts/cite_numbers.py` writes with the source of every
  value. Change all three languages together; `scripts/report.py` stops if they disagree.
- **No private data.** Do not add configurations that are not public.

Before a change is done:

```
scripts/verify.sh
```

`README.md` is filled from `report/src/readme.template.md`. Edit the template.
