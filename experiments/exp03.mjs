// EXP-03: seven Builder edits that do not touch a model, on generated documents.
import { document, render, routes } from '../algorithms/generate.mjs'
import { emptyCount, outcome, tally } from '../algorithms/metrics.mjs'
import { astRoutes, expectedRefs, plain, same } from '../src/harness/check.mjs'
import { frontend, openForm, parse, save, write } from '../src/harness/lib.mjs'

const DOCS = 300, SEED = 3001
// Each edit names the route fields it may change.
const EDITS = {
  'save without a change': [[], () => {}],
  priority: [['priority'], (f) => { f.priority += 1 }],
  description: [['description'], (f) => { f.description = 'Edited "text" {' }],
  condition: [['when'], (f) => { f.tree = { type: 'domain', name: 'edited' } }],
  'plugin added': [['plugins'], (f) => { f.plugins.push({ name: 'system_prompt', fields: { system_prompt: 'added } here' } }) }],
  'plugins removed': [['plugins'], (f) => { f.plugins = [] }],
  algorithm: [['algorithm'], (f) => { f.algorithm = { algoType: 'static', fields: { note: 'edited' } } }],
}
const SUBJECTS = { 'before all': '73c381109', 'after A': 'ce89e0929', 'before C': 'c256272a8', 'before D': 'e2c862c35', 'before B': '30a3b21f6', 'after B': '9f4cf1b89' }

const docs = Array.from({ length: DOCS }, (_, i) => document(`${SEED}/${i}`)), texts = docs.map(render)
const asts = await parse('main', texts.map((t) => t.src))
const drop = (ast, target, keys) => {
  const copy = structuredClone(ast), hit = astRoutes(copy)[target].route
  for (const k of [...keys, 'models']) delete hit[k]
  return plain(copy)
}
const summary = {}, rows = []
for (const [label, revision] of Object.entries(SUBJECTS)) {
  const fe = await frontend(`rev-${revision}`), runs = []
  docs.forEach((doc, i) => {
    const target = i % routes(doc).length, { recipe, route } = astRoutes(asts[i].ast)[target]
    for (const [edit, [keys, change]] of Object.entries(EDITS)) {
      const form = openForm(fe, route)
      change(form)
      runs.push({ i, target, edit, keys, form, name: route.name, recipe, out: save(fe, texts[i].src, route.name, form, recipe) })
    }
  })
  const after = await parse('main', runs.map((r) => r.out))
  const s = summary[label] = { revision, edits: {} }
  runs.forEach((r, k) => {
    const e = s.edits[r.edit] ??= { ...emptyCount(), silent: 0, applied: 0, otherKept: 0 }
    const got = after[k].errors ? null : astRoutes(after[k].ast)
    const result = outcome(expectedRefs(docs[r.i]), got?.map((x) => x.route.models ?? []) ?? null)
    tally(e, result, !got)
    const bad = result.some(([, x]) => x !== 'kept')
    const dropped = r.out === texts[r.i].src || (got && r.keys[0] && same(plain(got[r.target].route[r.keys[0]]), plain(astRoutes(asts[r.i].ast)[r.target].route[r.keys[0]])))
    const kept = got && same(drop(asts[r.i].ast, r.target, r.keys), drop(after[k].ast, r.target, r.keys))
    if (got && bad) e.silent++ // the configuration changed, and no parser error says so
    if (got && !dropped) e.applied++
    if (kept) e.otherKept++
    rows.push([label, r.i, r.edit, got ? 0 : 1, bad ? 1 : 0, dropped ? 1 : 0, kept ? 1 : 0, ...['kept', 'lost', 'altered', 'unreadable'].map((x) => result.filter(([, y]) => y === x).length)])
  })
}
write('exp03', { seed: SEED, documents: DOCS, subjects: summary }, { cases: rows })
