// EXP-08: a whole new route as the preview shows it and as the save writes it, field by field.
import { document, render, routes } from '../algorithms/generate.mjs'
import { astRoutes, plain, same } from '../src/harness/check.mjs'
import { formInput, frontend, openForm, parse, preview, write } from '../src/harness/lib.mjs'

const N = 5000, SEED = 8001, FIELDS = ['description', 'priority', 'when', 'models', 'algorithm', 'plugins']
const texts = Array.from({ length: N }, (_, i) => document(`${SEED}/${i}`)).map((d) => ({ doc: d, ...render(d) }))
const asts = await parse('main', texts.map((t) => t.src))
const summary = { seed: SEED, routes: N, subjects: {} }, rows = []
for (const [label, revision] of [['before D', 'e2c862c35'], ['before B', '30a3b21f6'], ['after B', '9f4cf1b89']]) {
  const fe = await frontend(`rev-${revision}`)
  const pairs = texts.map((t, i) => {
    const { route } = astRoutes(asts[i].ast)[i % routes(t.doc).length], form = openForm(fe, route)
    return { view: preview(fe, route.name, form), saved: fe.mutations.addRoute('', route.name, formInput(fe, form)) }
  })
  const [a, b] = await Promise.all([parse('main', pairs.map((p) => p.view)), parse('main', pairs.map((p) => p.saved))])
  const s = summary.subjects[label] = { previewRejected: 0, savedRejected: 0, comparable: 0, sameRoute: 0, differs: {} }
  pairs.forEach((p, i) => {
    if (a[i].errors) s.previewRejected++
    if (b[i].errors) s.savedRejected++
    if (a[i].errors || b[i].errors) { rows.push([label, i, 'rejected']); return }
    s.comparable++
    const [x, y] = [plain(a[i].ast.routes[0]), plain(b[i].ast.routes[0])]
    const differ = FIELDS.filter((f) => !same(x[f] ?? null, y[f] ?? null))
    if (!differ.length) s.sameRoute++
    for (const f of differ) s.differs[f] = (s.differs[f] ?? 0) + 1
    if (differ.length) rows.push([label, i, differ.join(' ')])
    if (differ.length && !s.example) s.example = { fields: differ, preview: p.view, saved: p.saved }
  })
}
write('exp08', summary, { differences: rows })
