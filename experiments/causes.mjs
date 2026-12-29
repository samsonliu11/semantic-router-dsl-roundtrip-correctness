// Why EXP-06 and EXP-08 do not reach zero: every remaining failure against one property of its input.
// The property is read from the generated text alone, so that a failure without it would show up as "other".
import { document, render, routes } from '../algorithms/generate.mjs'
import { astRoutes, plain, same } from '../src/harness/check.mjs'
import { formInput, frontend, openForm, parse, preview, write } from '../src/harness/lib.mjs'

const fe = await frontend('rev-9f4cf1b89')

// EXP-06: headers that findBlock misses, against names that are written with an escape.
const headers = { blocks: 0, notFound: 0, escapeInName: 0, other: 0 }
for (let i = 0; i < 10000; i++) {
  const t = render(document(`6001/${i}`))
  for (const b of t.spans.filter((x) => x.kind !== 'recipe')) {
    headers.blocks++
    if (fe.mutations.findBlock(t.src, b.kind.toUpperCase(), b.kind === 'route' ? null : b.kind === 'signal' ? 'keyword' : 'system_prompt', b.name)) continue
    headers.notFound++
    headers[/"[^"]*\\[^"]*"/.test(t.src.slice(b.start, t.src.indexOf('{', b.start))) ? 'escapeInName' : 'other']++
  }
}

// EXP-08: routes whose preview and save differ, against quoted names in the condition that hold white space other than single spaces.
const FIELDS = ['description', 'priority', 'when', 'models', 'algorithm', 'plugins']
const texts = Array.from({ length: 5000 }, (_, i) => document(`8001/${i}`)).map((d) => ({ doc: d, ...render(d) }))
const asts = await parse('main', texts.map((t) => t.src))
const pairs = texts.map((t, i) => {
  const { route } = astRoutes(asts[i].ast)[i % routes(t.doc).length], form = openForm(fe, route), input = formInput(fe, form)
  return { view: preview(fe, route.name, form), saved: fe.mutations.addRoute('', route.name, input), when: input.when ?? '' }
})
const [a, b] = [await parse('main', pairs.map((p) => p.view)), await parse('main', pairs.map((p) => p.saved))]
const conditions = { routes: pairs.length, differ: 0, whiteSpaceInName: 0, other: 0, whiteSpaceButEqual: 0 }
pairs.forEach((p, i) => {
  const [x, y] = [plain(a[i].ast.routes[0]), plain(b[i].ast.routes[0])]
  const differs = FIELDS.some((f) => !same(x[f] ?? null, y[f] ?? null))
  const space = (p.when.match(/"(?:[^"\\]|\\.)*"/g) ?? []).some((s) => /\s{2,}|[^\S ]/.test(s))
  if (differs) { conditions.differ++; conditions[space ? 'whiteSpaceInName' : 'other']++ } else if (space) conditions.whiteSpaceButEqual++
})
write('causes', { headers, conditions })
