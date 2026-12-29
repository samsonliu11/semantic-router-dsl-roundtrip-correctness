# Upstream patches

The production changes of the four fixes, without their tests, as differences to vLLM Semantic Router. They are offered under
[Apache-2.0](../LICENSE-APACHE-2.0), the license of that project. The author of this study wrote the four pull requests.

| Patch | From | Applies to |
| --- | --- | --- |
| `A-backend-9011.patch` | [#9011](https://github.com/vllm-project/semantic-router/pull/9011), merged | `73c381109` |
| `C-scanner-9246.patch` | [#9246](https://github.com/vllm-project/semantic-router/pull/9246), merged | `c256272a8` |
| `D-serializer-10250.patch` | [#10250](https://github.com/vllm-project/semantic-router/pull/10250), merged | `e2c862c35` |
| `B-builder-9178.patch` | [#9178](https://github.com/vllm-project/semantic-router/pull/9178), open on 29 December 2026, head `9f4cf1b89` | `30a3b21f6` |
| `B-builder-9178-before-10250.patch` | the same fix as it was before D existed, head `48f97186f` | `e2c862c35` |

`scripts/setup.sh` applies and reverses them on copies of upstream `main` for the ablation. They are not meant for installation: use a
release of the project itself.
