// EXP-02: an unedited deploy (load, Decompile, Compile, MergeRoutingIntoBase, load) over a full grid of
// model reference attributes, in modelRefs and in candidateIterations.
import { CONTROLS, iteration, routerConfig, yamlRef } from '../algorithms/config.mjs'
import { T } from '../algorithms/generate.mjs'
import { emptyCount, outcome, tally } from '../algorithms/metrics.mjs'
import { astRoutes } from '../src/harness/check.mjs'
import { ask, parse, write } from '../src/harness/lib.mjs'

const grid = []
// Every combination of reasoning, mode and effort the loader accepts, with and without a reasoning family.
for (const [model, controls] of [['family-a', CONTROLS.family], ['model-a', CONTROLS.plain]]) for (const control of controls)
  for (const reasoningDescription of [undefined, 'Prefer fast, direct answers.', T, '  outer spaces  '])
    for (const lora of [undefined, 'adapter']) for (const weight of [undefined, 0.5, 1e-7, 100])
      grid.push({ model, ...control, reasoningDescription, lora, weight })
const other = { model: 'model-b', reasoning: true, reasoningDescription: 'Second model' }
const size = { 'model-b': '8b' }

const cases = []
for (const rung of [0, 1, 7]) for (const ref of grid) {
  const refs = [{ ...ref, rung }, { ...other, rung: rung ? rung + 1 : 0 }]
  cases.push({ place: 'modelRefs', refs, iterations: [], decision: { modelRefs: refs.map(yamlRef), ...(rung ? { retention: { move: 'up' } } : {}) } })
}
for (const ref of grid) // the iteration lists the models the decision lists, as config.yaml asks for
  cases.push({ place: 'candidateIterations', refs: [ref, other], iterations: [[ref, other]], decision: { modelRefs: [ref, other].map(yamlRef), candidateIterations: [iteration([ref, other])] } })

// One decision per case, 64 decisions per configuration: loading a configuration is the slow part.
const PER = 64, configs = []
for (let i = 0; i < cases.length; i += PER)
  configs.push(routerConfig(cases.slice(i, i + PER).map((c, k) => ({ name: `d${i + k}`, priority: 1, ...c.decision })), size))

const subjects = process.argv[2] ? [process.argv[2]] : ['73c381109', 'ce89e0929', 'main-noA', 'main'], summary = {}, rows = []
for (const subject of subjects) {
  const answers = await ask(subject, configs.map((src) => ({ op: 'merge', src, n: [1] })))
  const asts = await parse(subject, answers.map((a) => a.dsl ?? ''))
  const s = summary[subject] = { stages: {}, failedStage: {} }
  for (const a of answers) if (a.stage) s.failedStage[a.stage] = (s.failedStage[a.stage] ?? 0) + 1
  const count = (place, stage, got, want) => {
    const r = outcome([want], got && [got])
    tally(s.stages[`${place}/${stage}`] ??= emptyCount(), r, !got)
    return r.filter(([, x]) => x !== 'kept').map(([k, x]) => `${k}:${x}`)
  }
  cases.forEach((c, i) => {
    const a = answers[Math.floor(i / PER)], ast = asts[Math.floor(i / PER)], name = `d${i}`
    // The loader sets an omitted use_reasoning of a decision's model to false before anything is decompiled.
    const loaded = c.refs.map((r) => ({ ...r, reasoning: r.reasoning ?? false }))
    // param_size belongs to the model, whose own MODEL block carries it, so the reference's text has none.
    const sized = loaded.map((r) => (size[r.model] ? { ...r, paramSize: size[r.model] } : r))
    const after = a.after?.[1]?.find((d) => d.name === name)
    // The DSL text omits MODEL when an iteration stands for it, so the AST is counted for modelRefs only.
    const inText = c.place === 'modelRefs' ? count(c.place, 'decompiled text', ast.errors ? null : astRoutes(ast.ast).find((r) => r.route.name === name)?.route.models ?? [], loaded) : []
    const merged = count(c.place, 'merged configuration', after?.refs ?? null, sized)
    const inner = c.iterations.length ? count(c.place, 'merged iteration', after?.iterations?.[0] ?? null, c.iterations[0]) : []
    rows.push({ subject, i, place: c.place, ref: c.refs[0], rung2: c.refs[1].rung, inText, merged, inner })
  })
}
write('exp02', { cases: { modelRefs: cases.filter((c) => c.place === 'modelRefs').length, candidateIterations: grid.length }, subjects: summary }, { cases: rows })
