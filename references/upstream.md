# Upstream history

vLLM Semantic Router is an Apache-2.0 project of its own maintainers. This study is independent of it. States were read from
GitHub on 2026-12-29; [evidence/timeline.csv](../evidence/timeline.csv) has the times of the events below, in UTC.

## The four cases

| Case | Issue | Reported by | Fix | Author of the fix | State on 2026-12-29 |
| --- | --- | --- | --- | --- | --- |
| A | [#8978](https://github.com/vllm-project/semantic-router/issues/8978) | Zi-Yi-Ming | [#9011](https://github.com/vllm-project/semantic-router/pull/9011) | samsonliu11 | merged as [`ce89e0929`](https://github.com/vllm-project/semantic-router/commit/ce89e09290aaefe869ad001066c01b16bbd85380), issue closed |
| B | [#9013](https://github.com/vllm-project/semantic-router/issues/9013) | samsonliu11 | [#9178](https://github.com/vllm-project/semantic-router/pull/9178) | samsonliu11 | **open**, approved, not merged; head [`9f4cf1b89`](https://github.com/vllm-project/semantic-router/commit/9f4cf1b89bbf5037871a6fe5a86befcf9f1ac91c); issue open |
| C | [#9174](https://github.com/vllm-project/semantic-router/issues/9174) | samsonliu11 | [#9246](https://github.com/vllm-project/semantic-router/pull/9246) | samsonliu11 | merged as [`8177d6f3b`](https://github.com/vllm-project/semantic-router/commit/8177d6f3bf8522231143ff399774351777eccc79), issue closed |
| D | [#10102](https://github.com/vllm-project/semantic-router/issues/10102) | samsonliu11, after a review remark by guan404ming | [#10250](https://github.com/vllm-project/semantic-router/pull/10250) | samsonliu11 | merged as [`30a3b21f6`](https://github.com/vllm-project/semantic-router/commit/30a3b21f667834d3187e375e9170fc8918979241), issue closed |

samsonliu11 is the author of this report.

## What others contributed

| Who | What | Where |
| --- | --- | --- |
| Zi-Yi-Ming | reported A; accepted B and C and asked for C to be an issue of its own; proposed to track the shared serializer apart from #9178; reviewed #9178, #9246, #9250 and #10250 | [#8978](https://github.com/vllm-project/semantic-router/issues/8978), [on C](https://github.com/vllm-project/semantic-router/issues/9013#issuecomment-7775123453), [on D](https://github.com/vllm-project/semantic-router/pull/9178#issuecomment-7920020303) |
| DsThakurRawat | the first pull requests for A ([#8979](https://github.com/vllm-project/semantic-router/pull/8979), without candidate iterations) and for the `rung` half of B ([#9015](https://github.com/vllm-project/semantic-router/pull/9015)); reproduced the `rung` loss independently; closed both in favour of the complete fixes | [reproduction](https://github.com/vllm-project/semantic-router/issues/9013#issuecomment-7737972030) |
| guan404ming | saw that the preview repeats the list of the save and leaves out `mode` and `lora`, and proposed one shared serializer; reviewed #9178 and #10250 | [review remark](https://github.com/vllm-project/semantic-router/pull/9178#discussion_r4949981427) |
| Bevisy | confirmed D from the source and accepted it; reviewed #9011 and #9178 | [confirmation](https://github.com/vllm-project/semantic-router/issues/10102#issuecomment-8073936590) |
| wilsonwu | wrote [#9250](https://github.com/vllm-project/semantic-router/pull/9250), which made weights plain decimals in the saved text; reviewed #9178 | |
| TwilightTechie | reviewed #9178, #9246 and #9250 | |
| Xunzhuo | wrote [#9021](https://github.com/vllm-project/semantic-router/pull/9021), which repaired a test that failed on #9011 and on `main` alike | |

The DSL, its parser, compiler and decompiler, the Dashboard and its test fixtures are existing work of the project.

## Approvals of #9178

New commits dismiss earlier approvals in this repository.

| Head | Approved by | Then |
| --- | --- | --- |
| `b5dfb9682` | guan404ming, Bevisy, wilsonwu, TwilightTechie, 16 and 17 December | dismissed by the merge of `main` |
| `48f97186f` | Zi-Yi-Ming, TwilightTechie, 23 and 24 December | dismissed by the second merge |
| `9f4cf1b89` | Zi-Yi-Ming, wilsonwu, guan404ming, 28 December | current; all checks that ran have passed; the pull request still carries the label `pr/blocked` |

## Follow-up reports

The author reported four of the remaining defects on 28 December 2026. On 2026-12-29 all four were open and carried the label
`needs-acceptance`. None was accepted or assigned, and no fix had been submitted. They are reports, not fixes.

| Issue | Defects of Section 15 |
| --- | --- |
| [#10438](https://github.com/vllm-project/semantic-router/issues/10438) | R1 |
| [#10443](https://github.com/vllm-project/semantic-router/issues/10443) | the message "Saved" in R7, R8, R9 and R19 |
| [#10444](https://github.com/vllm-project/semantic-router/issues/10444) | the search for headers in R6, R7, R8 and R9 |
| [#10445](https://github.com/vllm-project/semantic-router/issues/10445) | R12 |

R3 to R5 are covered by the work of somebody else: Bevisy reported in [#9848](https://github.com/vllm-project/semantic-router/issues/9848) that unknown and mistyped options are
ignored, and fixed it in [#9856](https://github.com/vllm-project/semantic-router/pull/9856), merged on 2026-12-29 as
[`fb3409ce6`](https://github.com/vllm-project/semantic-router/commit/fb3409ce659eb27a92a379245ce66585267c5262). This study tested an earlier revision.

## Related reports in the same project

These are neighbours of the remaining defects:
[#4410](https://github.com/vllm-project/semantic-router/issues/4410) (the Builder dropped settings that its form does not show; its fix added the code that case B builds on),
[#9971](https://github.com/vllm-project/semantic-router/issues/9971), [#9972](https://github.com/vllm-project/semantic-router/pull/9972) and [#8932](https://github.com/vllm-project/semantic-router/pull/8932) (new attributes of model references).
