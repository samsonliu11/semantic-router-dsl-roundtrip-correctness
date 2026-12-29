// EXP-14: every combination of the four fixes on 2,000 configurations: YAML -> DSL -> one Builder edit -> compile.
import { randomConfig } from '../algorithms/config.mjs'
import { emptyCount, intact, outcome, tally } from '../algorithms/metrics.mjs'
import { random } from '../algorithms/prng.mjs'
import { astRoutes } from '../src/harness/check.mjs'
import { ask, compile, frontend, modelStatement, openForm, parse, save, write } from '../src/harness/lib.mjs'

const N = Number(process.env.CASES ?? 2000), SEED = 14001
const cases = Array.from({ length: N }, (_, i) => randomConfig(random(`${SEED}/${i}`)))
for (const c of cases) c.expected = c.expected.map((refs) => refs.map((r) => ({ ...r, reasoning: r.reasoning ?? false }))) // the loader's default
const rows = []
for (const a of process.argv[2] ? [process.argv[2]] : ['without A', 'with A']) {
  const oracle = a === 'with A' ? 'main' : 'main-noA', summary = {}
  const texts = (await ask(oracle, cases.map((c) => ({ op: 'decompile', src: c.src })))).map((r) => r.dsl)
  const asts = await parse(oracle, texts)
  for (const variant of ['none', 'B', 'C', 'D', 'BC', 'BD', 'CD', 'BCD']) {
    const fe = await frontend(`ab-${variant}`), name = (a === 'with A' ? 'A' : '') + (variant === 'none' ? '' : variant) || 'none'
    const runs = cases.map((c, i) => {
      const all = astRoutes(asts[i].ast), t = all[i % all.length], form = openForm(fe, t.route)
      form.priority += 1
      const models = { priority: 1, models: form.models, plugins: [] }
      return {
        out: save(fe, texts[i], t.route.name, form, t.recipe), order: all.map((r) => r.route.name), name: t.route.name, priority: form.priority,
        agree: modelStatement(fe.mutations.addRoute('', 'r', models)) === modelStatement(fe.route.routeDslPreview('r', '', 1, '', form.models, undefined, [])),
      }
    })
    const got = await compile(oracle, runs.map((r) => r.out))
    const s = summary[name] = { ...emptyCount(), intact: 0, silent: 0, dropped: 0, previewDiffers: 0 }
    cases.forEach((c, i) => {
      const decisions = got[i].errors ? null : c.expected.map((_, d) => got[i].decisions?.find((x) => x.name === `decision-${d}`)?.refs ?? [])
      const r = outcome(c.expected, decisions), fine = intact(r)
      tally(s, r, !decisions)
      if (fine) s.intact++
      if (decisions && !fine) s.silent++
      if (runs[i].out === texts[i]) s.dropped++
      if (!runs[i].agree) s.previewDiffers++
      rows.push([name, i, decisions ? 0 : 1, fine ? 1 : 0, runs[i].out === texts[i] ? 1 : 0, runs[i].agree ? 1 : 0, ...['kept', 'lost', 'altered', 'unreadable', 'added'].map((x) => r.filter(([, y]) => y === x).length)])
    })
  }
  write(`exp14/${a.replace(' ', '-')}`, { seed: SEED, configurations: N, combinations: summary }, { cases: rows })
}
