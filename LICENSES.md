# Licenses

The text, figures, scripts, generators and results are by Samson Liu and released under the MIT license ([LICENSE](LICENSE)). The
material below is not MIT. It is offered under the license named in its row.

| Material | Where | Origin and license |
| --- | --- | --- |
| Upstream patches | `integration/patches/` | the production changes of pull requests [#9011](https://github.com/vllm-project/semantic-router/pull/9011), [#9178](https://github.com/vllm-project/semantic-router/pull/9178), [#9246](https://github.com/vllm-project/semantic-router/pull/9246) and [#10250](https://github.com/vllm-project/semantic-router/pull/10250) to vLLM Semantic Router. Apache-2.0. The patches contain lines of that project's source as context |
| Short excerpts of upstream source | `report/`, `README.md` | vLLM Semantic Router, Apache-2.0 |
| File names and paths of upstream configurations | `datasets/real-world/files.sha256`, `results/exp12/` | facts about vLLM Semantic Router's repository. The files themselves are not copied |

The historical matrix in `datasets/historical/` was written by the author for #10250 and #9178 and is regenerated here by
`experiments/grid.mjs`.

**Not redistributed.** vLLM Semantic Router itself, its Dashboard and its tests are fetched from the public repository by
`scripts/setup.sh`. Packages in `requirements.txt` and `package-lock.json` are installed from their registries.

**Independence.** vLLM Semantic Router is a project of its contributors. This study is not part of it and is not endorsed by it.

The Apache-2.0 text is in [LICENSE-APACHE-2.0](LICENSE-APACHE-2.0). License statements were last checked on 2026-12-29.
