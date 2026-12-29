// EXP-05: string values through the save and the Go parser.
import { hardText } from '../algorithms/generate.mjs'
import { random } from '../algorithms/prng.mjs'
import { frontend, parse, write } from '../src/harness/lib.mjs'
import { historicalValues } from './grid.mjs'

const rng = random('5001')
const randomValues = [...new Set(Array.from({ length: 20000 }, () => hardText(rng, 16)))]
const SRC = 'ROUTE r {\n  PRIORITY 1\n}\n', KEYS = ['model', 'mode', 'effort', 'reasoningDescription', 'lora', 'paramSize']
const [before, after, final] = await Promise.all(['e2c862c35', '30a3b21f6', '9f4cf1b89'].map((r) => frontend(`rev-${r}`)))
const save = (fe, m) => fe.mutations.updateRoute(SRC, 'r', { priority: 1, models: [m], plugins: [] })
const first = (a) => (a.errors ? null : a.ast.routes[0]?.models?.[0] ?? {})
const kind = (got, key, value) => (got === null ? 'rejected' : (got[key] ?? '') === value ? 'same' : 'different')

const summary = {}, rows = []
for (const [name, values] of Object.entries({ historical: historicalValues(), random: randomValues })) {
  const all = values.map((v) => Object.fromEntries(KEYS.map((k) => [k, v])))
  const [old, fixed, six, view] = await Promise.all([
    parse('main', values.map((mode) => save(before, { model: 'm', mode }))),
    parse('main', values.map((mode) => save(after, { model: 'm', mode }))),
    parse('main', all.map((m) => save(final, m))),
    parse('main', all.map((m) => final.route.routeDslPreview('r', '', 1, '', [m], undefined, []))),
  ])
  const count = { values: values.length, before: {}, after: {}, sixAttributes: { same: 0 }, preview: { same: 0, blankModelLeftOut: 0 }, failureKinds: {} }
  values.forEach((v, i) => {
    const b = kind(first(old[i]), 'mode', v), a = kind(first(fixed[i]), 'mode', v)
    const g = first(six[i]), p = first(view[i])
    const s = g && KEYS.every((k) => (g[k] ?? '') === v), t = p && KEYS.every((k) => (p[k] ?? '') === v)
    count.before[b] = (count.before[b] ?? 0) + 1
    count.after[a] = (count.after[a] ?? 0) + 1
    if (s) count.sixAttributes.same++
    if (t) count.preview.same++
    else if (!v.trim()) count.preview.blankModelLeftOut++ // the preview leaves out rows without a model name
    if (b !== 'same') {
      const why = v.includes('"') ? 'contains a quote' : v.includes('\\') ? 'contains a backslash' : 'other'
      ;((count.failureKinds[why] ??= {})[b] ??= 0, count.failureKinds[why][b]++)
    }
    rows.push([name, v, b, b === 'different' ? first(old[i]).mode ?? '' : null, a, s ? 1 : 0, t ? 1 : 0])
  })
  summary[name] = count
}
// Literals an existing document may hold: open the route, save it, compare the value.
const literals = [String.raw`"enabled"`, String.raw`"a\\b"`, String.raw`"a\b"`, String.raw`"C:\\new"`, String.raw`"C:\new"`, String.raw`"say \"hi\""`, String.raw`"a\d"`, String.raw`"a\d\"b"`,
  String.raw`"\x41"`, String.raw`"\101"`, String.raw`"\u4f18"`, String.raw`"\U0001f680"`, String.raw`"\xff"`, '"two\nlines"', '"tab\there"', '"优先 🚀"', '"a\r\nb"', '""']
const read = await parse('main', literals.map((l) => `ROUTE r {\n  PRIORITY 1\n  MODEL "m" (reasoning_description = ${l})\n}\n`))
const again = await parse('main', read.map((a) => save(final, final.route.astModelToInput(a.ast.routes[0].models[0]))))
summary.literals = literals.map((literal, i) => ({ literal, value: first(read[i]).reasoningDescription ?? '', kept: (first(read[i]).reasoningDescription ?? '') === (first(again[i]).reasoningDescription ?? '') }))
write('exp05', summary, { values: rows })
