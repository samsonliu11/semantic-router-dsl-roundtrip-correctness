// EXP-01: the reproductions published in the four issues, before and after each fix.
import { ask, compile, frontend, modelStatement, openForm, parse, preview, routeRefs, save, write } from '../src/harness/lib.mjs'

const config = (ref) => JSON.stringify({
  version: 'v0.5',
  providers: { defaults: { model: 'model-a' }, models: [{ name: 'model-a', backend_refs: [{ name: 'fake-a', endpoint: '127.0.0.1:8000', protocol: 'http' }] }] },
  recipes: [{ name: 'default', decisions: [{ name: 'answer', priority: 1, modelRefs: [ref] }] }],
  entrypoints: [{ model_names: ['vllm-sr/auto'], recipe: 'default', default: true }],
})
const rows = []
const record = (issue, revision, role, observed, expected) =>
  rows.push({ issue, revision, role, observed, expected, holds: JSON.stringify(observed) === JSON.stringify(expected) })

// #8978: YAML -> DSL -> YAML, for a populated and for an omitted description.
for (const [revision, role] of [['73c381109', 'before'], ['ce89e0929', 'after'], ['main', 'main']])
  for (const ref of [{ model: 'model-a', use_reasoning: false, reasoning_description: 'Prefer fast, direct answers.' }, { model: 'model-a', use_reasoning: false }]) {
    const [a] = await ask(revision, [{ op: 'merge', src: config(ref), n: [1] }])
    record(8978, revision, role, a.after[1][0].refs, a.decisions[0].refs)
  }

// #9013: save the published route after changing only its priority.
const published = 'ROUTE r {\n  PRIORITY 1\n\n  MODEL "qwen3-8b" (reasoning = false, reasoning_description = "Prefer fast, direct answers.", rung = 1)\n}\n'
for (const [oracle, fe, role] of [['73c381109', '73c381109', 'before #9011'], ['main', '30a3b21f6', 'before'], ['main', '9f4cf1b89', 'after']]) {
  const ui = await frontend(`rev-${fe}`)
  const [answer] = await parse(oracle, [published])
  const form = openForm(ui, answer.ast.routes[0])
  form.priority = 5
  record(9013, `${oracle}+${fe}`, role, modelStatement(save(ui, published, 'r', form)), modelStatement(published))
}

// #9174: the published plugin string, and its mirror image with an unmatched opening brace.
for (const [text, note] of [['close } here', 'published'], ['open { here', 'opening brace']]) {
  const src = `ROUTE r {\n  PRIORITY 1\n  PLUGIN system_prompt {\n    system_prompt: "${text}"\n  }\n}\n\nROUTE other {\n  PRIORITY 2\n}\n`
  for (const [fe, role] of [['c256272a8', 'before'], ['8177d6f3b', 'after']]) {
    const ui = await frontend(`rev-${fe}`)
    const out = ui.mutations.updateRoute(src, 'r', { priority: 5, models: [], plugins: [{ name: 'system_prompt', fields: { system_prompt: text } }] })
    const [a] = await parse('main', [out])
    record(9174, fe, `${role}, ${note}`, { diagnostics: a.diags?.filter((d) => /unexpected/.test(d)) ?? [], priorities: a.errors ? null : a.ast.routes.map((r) => r.priority) }, { diagnostics: [], priorities: [5, 2] })
  }
}

// #10102: preview and save of one published model.
const models = [{ model: 'example-model', reasoning: false, lora: 'example-adapter' }]
for (const [fe, role] of [['e2c862c35', 'before'], ['30a3b21f6', 'after']]) {
  const ui = await frontend(`rev-${fe}`)
  const view = ui.route.routeDslPreview('example', '', 1, '', models, undefined, [])
  const saved = ui.mutations.updateRoute('ROUTE example {\n  PRIORITY 1\n  MODEL "example-model"\n}\n', 'example', { priority: 1, models, plugins: [] })
  record(10102, fe, role, modelStatement(view), modelStatement(saved))
}
write('exp01', { reproductions: rows })
