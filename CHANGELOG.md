# Changelog

## 1.0.0 - 2026-12-29

First public release.

- Eighteen experiments on four upstream defects (#8978, #9013, #9174, #10102) and their fixes.
- Reports in English, Simplified Chinese and Traditional Chinese, filled from one file of numbers.
- `scripts/audit.py` recounts published numbers from raw rows with separate code, `scripts/audit_tables.py` checks the finished reports, and
  `scripts/recount.sh` recounts from new answers of the programs under test.
- `results/causes` compares the remaining failures of EXP-06 and EXP-08 with a property of their input.
- Changes to the plan are listed in `evidence/changes-after-freeze.md`.
