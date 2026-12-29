// EXP-16: run time and memory against the number of model references, before and after the fixes.
// Usage: exp16.mjs time | exp16.mjs memory SUBJECT SIZE. exp16.sh runs all parts, the Go half (`oracle bench`) included.
import { loadavg } from 'node:os'
import { frontend, openForm, parse, write } from '../src/harness/lib.mjs'

const SUBJECTS = { before: 'ab-none', after: 'ab-BCD' }, SIZES = [1, 10, 100, 1000, 10000], REPS = 60
/** A route with n references that use every attribute, in a document whose strings have no odd braces. */
const source = (n) => `SIGNAL keyword urgent {\n  keywords: ["now"]\n  operator: "OR"\n}\n\nROUTE r (description = "ladder") {\n  PRIORITY 1\n\n  WHEN keyword("urgent")\n\n  MODEL ${
  Array.from({ length: n }, (_, i) => `"model-${i}" (mode = "enabled", reasoning = ${i % 2 === 0}, effort = "high", reasoning_description = "Prefer \\"fast\\" answers.", lora = "adapter", weight = 0.25, rung = ${i + 1})`).join(',\n        ')
}\n\n  RETENTION { move: "up" }\n}\n`

if (process.argv[2] === 'memory') {
  const [, , , subject, size] = process.argv, fe = await frontend(SUBJECTS[subject]), src = source(Number(size))
  const [{ ast }] = await parse('main', [src])
  const form = openForm(fe, ast.routes[0]), input = { priority: 2, when: 'keyword("urgent")', models: form.models, plugins: [] }
  for (let i = 0; i < 3; i++) fe.mutations.updateRoute(src, 'r', input)
  const samples = []
  for (let i = 0; i < 15; i++) {
    globalThis.gc()
    const from = process.memoryUsage().heapUsed
    const out = fe.mutations.updateRoute(src, 'r', input)
    samples.push(process.memoryUsage().heapUsed - from)
    if (!out) throw new Error('no output')
  }
  console.log(JSON.stringify({ subject, models: Number(size), sourceBytes: src.length, heapBytes: samples.sort((a, b) => a - b)[7], samples, maxRSS: process.resourceUsage().maxRSS * 1024 }))
} else {
  const ui = Object.fromEntries(await Promise.all(Object.entries(SUBJECTS).map(async ([k, v]) => [k, await frontend(v)])))
  const rows = [], prepared = {}, load = loadavg()[0]
  for (const n of SIZES) {
    const src = source(n), [{ ast }] = await parse('main', [src])
    prepared[n] = { src, ast, forms: Object.fromEntries(Object.entries(ui).map(([k, fe]) => [k, openForm(fe, ast.routes[0]).models])) }
  }
  const OPS = {
    'open form': (fe, p) => openForm(fe, p.ast.routes[0]),
    save: (fe, p, models) => fe.mutations.updateRoute(p.src, 'r', { priority: 2, when: 'keyword("urgent")', models, plugins: [] }),
    preview: (fe, p, models) => fe.route.routeDslPreview('r', '', 2, 'keyword("urgent")', models, undefined, []),
    'find block': (fe, p) => fe.mutations.findBlock(p.src, 'ROUTE', null, 'r'),
  }
  const time = (n, op, subject, inner) => {
    const p = prepared[n], fe = ui[subject], models = p.forms[subject], start = process.hrtime.bigint()
    for (let i = 0; i < inner; i++) OPS[op](fe, p, models)
    return Number(process.hrtime.bigint() - start) / inner
  }
  const inner = Object.fromEntries(SIZES.map((n) => [n, Math.max(1, Math.round(2000 / n))]))
  for (const n of SIZES) for (const op of Object.keys(OPS)) for (const s of Object.keys(ui)) for (let i = 0; i < 5; i++) time(n, op, s, inner[n]) // warm-up, not reported
  // Every repetition visits all sizes and operations, and swaps the order of the two subjects.
  for (let rep = 0; rep < REPS; rep++) for (const n of SIZES) for (const op of Object.keys(OPS))
    for (const s of rep % 2 ? ['before', 'after'] : ['after', 'before']) rows.push([s, op, n, prepared[n].src.length, rep, time(n, op, s, inner[n])])
  const quantile = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))] }
  const summary = {}
  for (const op of Object.keys(OPS)) for (const n of SIZES) for (const s of Object.keys(ui)) {
    const t = rows.filter((r) => r[0] === s && r[1] === op && r[2] === n).map((r) => r[5])
    ;((summary[op] ??= {})[n] ??= { sourceBytes: prepared[n].src.length })[s] = { medianNs: quantile(t, 0.5), p5: quantile(t, 0.05), p95: quantile(t, 0.95) }
  }
  write('exp16/dashboard', { repetitions: REPS, sizes: SIZES, node: process.version, load, loadAfter: loadavg()[0], summary }, { times: rows })
}
