// EXP-09: drift over 1 to 100 round trips, on the backend and through the Builder.
import { document, render, routes } from '../algorithms/generate.mjs'
import { randomConfig, routerConfig } from '../algorithms/config.mjs'
import { emptyCount, intact, outcome, tally } from '../algorithms/metrics.mjs'
import { random } from '../algorithms/prng.mjs'
import { astRoutes, expectedRefs } from '../src/harness/check.mjs'
import { ask, frontend, openForm, parse, save, write } from '../src/harness/lib.mjs'

const N = [1, 2, 5, 10, 25, 50, 100], CASES = 200, SEED = 9001
const BACKEND = { 'before A': '73c381109', 'after A': 'ce89e0929', main: 'main' }
const BUILDER = { 'before all': 'ab-none', 'before B': 'rev-30a3b21f6', 'after B': 'rev-9f4cf1b89' }
const only = process.argv[2] // one subject per process, as the loops are long
const summary = { seed: SEED, cases: CASES, iterations: N, backend: {}, builder: {} }, rows = []

// Backend: 200 decisions in eight configurations.
const rng = random(`${SEED}/config`), decisions = [], expected = []
while (decisions.length < CASES) {
  const c = randomConfig(rng), parsed = JSON.parse(c.src).recipes[0].decisions
  parsed.forEach((d, k) => { if (decisions.length < CASES) { decisions.push({ ...d, name: `d${decisions.length}` }); expected.push(c.expected[k].map((r) => ({ ...r, reasoning: r.reasoning ?? false }))) } })
}
const PARAM = { 'family-a': '8b', 'org/model-c': '70B (MoE)' }
const configs = Array.from({ length: 8 }, (_, i) => routerConfig(decisions.slice(i * 25, i * 25 + 25), PARAM))
for (const [label, revision] of Object.entries(BACKEND).filter(([l]) => !only || l === only)) {
  const answers = await ask(revision, configs.map((src) => ({ op: 'merge', src, n: N })))
  summary.backend[label] = Object.fromEntries(N.map((n) => {
    const c = { ...emptyCount(), intact: 0 }
    expected.forEach((want, i) => {
      const got = answers[Math.floor(i / 25)].after?.[n]?.find((d) => d.name === `d${i}`)?.refs ?? null
      const r = outcome([want], got && [got])
      tally(c, r, !got)
      if (intact(r)) c.intact++
      rows.push(['backend', label, n, i, r.filter(([, x]) => x !== 'kept').length])
    })
    delete c.byAttribute
    return [n, c]
  }))
}

// Builder: open one route, change its priority, save; the next round parses what was saved.
const docs = Array.from({ length: CASES }, (_, i) => document(`${SEED}/${i}`))
for (const [label, name] of Object.entries(BUILDER).filter(([l]) => !only || l === only)) {
  const fe = await frontend(name)
  let sources = docs.map((d) => render(d).src), firsts = null
  summary.builder[label] = {}
  for (let n = 1; n <= 100; n++) {
    const asts = await parse('main', sources)
    sources = sources.map((src, i) => {
      if (asts[i].errors) return src
      const all = astRoutes(asts[i].ast), t = all[i % routes(docs[i]).length]
      if (!t) return src
      const form = openForm(fe, t.route)
      form.priority += n % 2 ? 1 : -1
      return save(fe, src, t.route.name, form, t.recipe)
    })
    firsts ??= sources.map((s) => s.length)
    if (!N.includes(n)) continue
    const after = await parse('main', sources), c = { ...emptyCount(), intact: 0, longerThanFirst: 0 }
    docs.forEach((d, i) => {
      const r = outcome(expectedRefs(d), after[i].errors ? null : astRoutes(after[i].ast).map((x) => x.route.models ?? []))
      tally(c, r, Boolean(after[i].errors))
      if (intact(r)) c.intact++
      if (sources[i].length > firsts[i] + 1) c.longerThanFirst++
      rows.push(['builder', label, n, i, r.filter(([, x]) => x !== 'kept').length])
    })
    delete c.byAttribute
    summary.builder[label][n] = c
  }
}
write(only ? `exp09/${only.replace(' ', '-')}` : 'exp09', summary, { cases: rows })
