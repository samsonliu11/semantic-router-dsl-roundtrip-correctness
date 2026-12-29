// EXP-07: numbers through the save, the preview and the Go parser.
import { decimal } from '../algorithms/generate.mjs'
import { random } from '../algorithms/prng.mjs'
import { frontend, openForm, parse, save, write } from '../src/harness/lib.mjs'

const rng = random('7001')
const randoms = Array.from({ length: 20000 }, (_, i) => {
  if (i % 4 === 0) return rng.int(2 ** 31) / 2 ** rng.int(30) // exact binary fractions
  const m = (1 + 9 * rng.next()) * 10 ** (rng.int(4) === 0 ? rng.int(600) - 300 : rng.int(30) - 15)
  return i % 8 === 1 ? -m : m
})
const POP = {
  'short decimals': [1, 2, 10, 100, 0.5, 0.25, 0.1, 12.5, 99.99, -1, -0.5],
  boundaries: [0, -0, 1e-6, 1e-7, 9.999999e-7, 1e20, 1e21, 1e22, 123456789012345680000, 2 ** 53 - 1, 2 ** 53, 2 ** 53 + 2, 2 ** 63 - 1024, 2 ** 63, 2 ** 63 + 2048, -(2 ** 63), 2 ** 64, 5e-324, 2.2250738585072014e-308, Number.MAX_VALUE, 0.1 + 0.2, 1 / 3],
  random: randoms,
}
const SUBJECTS = {
  'save before #9250': ['ce7fc153a', 'save'], 'save before C': ['c256272a8', 'save'], 'preview before D': ['e2c862c35', 'preview'],
  'save after B': ['9f4cf1b89', 'save'], 'preview after B': ['9f4cf1b89', 'preview'],
}
const summary = { populations: Object.fromEntries(Object.entries(POP).map(([k, v]) => [k, v.length])), weight: {}, rung: {} }, rows = []
for (const [label, [revision, path]] of Object.entries(SUBJECTS)) {
  const fe = await frontend(`rev-${revision}`)
  summary.weight[label] = {}
  for (const [name, values] of Object.entries(POP)) {
    const got = await parse('main', values.map((weight) => {
      const models = [{ model: 'm', weight }]
      return path === 'save' ? fe.mutations.updateRoute('ROUTE r {\n}\n', 'r', { priority: 1, models, plugins: [] }) : fe.route.routeDslPreview('r', '', 1, '', models, undefined, [])
    }))
    const c = summary.weight[label][name] = { same: 0, rejected: 0, different: 0 }
    values.forEach((v, i) => {
      const read = got[i].errors ? null : got[i].ast.routes[0].models[0].weight ?? 0
      const r = read === null ? 'rejected' : read === v || (v === 0 && read === 0) ? 'same' : 'different'
      c[r]++
      rows.push([label, name, Object.is(v, -0) ? '-0' : String(v), r, r === 'different' ? String(read) : null])
    })
  }
}
// rung is a Go int written without formatting: read a literal, open the route, save it, read it again.
const fe = await frontend('rev-9f4cf1b89')
for (const literal of ['0', '1', '7', '-1', String(2 ** 31), '9007199254740991', '9007199254740993', '1000000000000000000000', '1.0']) {
  const src = `ROUTE r {\n  PRIORITY 1\n  MODEL "m" (rung = ${literal})\n}\n`
  const [a] = await parse('main', [src])
  if (a.errors) { summary.rung[literal] = { read: 'rejected' }; continue }
  const out = save(fe, src, 'r', openForm(fe, a.ast.routes[0]))
  const [b] = await parse('main', [out])
  summary.rung[literal] = { read: a.ast.routes[0].models[0].rung ?? null, written: /rung = [^,)]*/.exec(out)?.[0] ?? null, readAgain: b.errors ? 'rejected' : b.ast.routes[0].models[0].rung ?? null }
}
summary.generatorDecimalExact = randoms.filter((v) => Number(decimal(v)) === v).length
write('exp07', summary, { weights: rows.filter((r) => r[1] !== 'random' || r[3] !== 'same') })
