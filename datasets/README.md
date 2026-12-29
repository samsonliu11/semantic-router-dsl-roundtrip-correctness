# Datasets

Every input is either generated here or fetched from the public upstream repository. The populations overlap and must not be added up.

| Dataset | File | Items | Kind | Used by |
| --- | --- | ---: | --- | --- |
| Historical matrix | `historical/matrix.jsonl.gz` | 3,240 | complete grid | EXP-04 |
| Historical compatibility cases | `historical/compatibility.jsonl.gz` | 243 | complete grid | EXP-04 |
| Historical strings | `historical/strings.jsonl.gz` | 5,451 | list | EXP-05 |
| Generated documents, seed 3001 | `synthetic/documents-3001.jsonl.gz` | 300 | sample | EXP-03 |
| Configurations, seed 14001, the first 200 of 2,000 | `synthetic/configurations-14001.jsonl.gz` | 200 | sample | EXP-14 |
| Digests of all generated corpora | `synthetic/corpora.csv` | 11 corpora | | EXP-03 to EXP-14 |
| Upstream configurations | `real-world/files.sha256` | paths and hashes | census | EXP-12 |

## Historical

The matrix and the strings were first written for pull request #10250, the compatibility cases for #9178. The published counts are 54 of
3,240, and 2,231 and 747 of 5,451. They are produced again here from the description of the inputs, and match. The matrix varies seven
settings of a model reference. It leaves out `reasoning_description` and `rung`, which B concerns.

## Synthetic

`algorithms/generate.mjs` builds a document as data and prints it. It therefore knows every value and the position of every block without
asking the parser. Large corpora are not stored: the seed and the generator give the same bytes, and `corpora.csv` holds their SHA-256.

```
node scripts/datasets.mjs --check
```

Settings are present with probability one half, much more often than in real files. Failure rates on these corpora are not rates for users.

## Real-world

The census covers the YAML and DSL files of upstream `main` at `2637c030b`. `scripts/setup.sh` fetches them and the list gives their
hashes. The files are Apache-2.0 and are not copied here. They are the project's public examples and test files, not configurations of
operators.

## Privacy

No dataset holds personal data, prompts, keys or traffic.
