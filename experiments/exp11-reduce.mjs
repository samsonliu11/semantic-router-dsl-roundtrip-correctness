// Reduces the first document of every distinct failure of EXP-11 to a minimal one.
import { existsSync, readFileSync } from 'node:fs'
import { render, routes } from '../algorithms/generate.mjs'
import { reduce } from '../algorithms/reduce.mjs'
import { astRoutes, expectedRefs, failure, unrelatedEdit } from '../src/harness/check.mjs'
import { frontend, parse, write } from '../src/harness/lib.mjs'
import { SEEDS, cause, make } from './corpus11.mjs'

const fe = await frontend('rev-9f4cf1b89'), found = new Map(), out = process.env.OUT ?? 'results'
for (const seed of SEEDS) {
  const file = `${out}/exp11/${seed}/summary.json`
  if (!existsSync(file)) continue
  for (const f of JSON.parse(readFileSync(file)).failures) {
    const key = `${f.signature} | ${f.cause}`
    if (found.has(key)) found.get(key).count += f.count
    else found.set(key, { ...f, seed })
  }
}
const list = await Promise.all([...found.values()].map(async (f) => {
  const { doc, feature } = make(f.seed, f.index), all = routes(doc), target = all[f.index % all.length]
  const where = (d) => routes(d).findIndex((r) => r.name === target.name && r.recipe === target.recipe)
  const failing = async (docs) => {
    const texts = docs.map(render), asts = await parse('main', texts.map((t) => t.src)), out = docs.map(() => false)
    const ok = docs.map((_, i) => i).filter((i) => !asts[i].errors && where(docs[i]) >= 0)
    const results = await unrelatedEdit(fe, 'main', ok.map((i) => ({ src: texts[i].src, ast: asts[i].ast, expected: expectedRefs(docs[i]), target: where(docs[i]) })))
    ok.forEach((i, k) => { out[i] = failure(results[k]) === f.signature && cause({ marks: texts[i].marks, feature }, target) === f.cause })
    return out
  }
  const small = await reduce(doc, failing, 4), { src } = render(small), [{ ast }] = await parse('main', [src])
  const [r] = await unrelatedEdit(fe, 'main', [{ src, ast, expected: expectedRefs(small), target: where(small) }])
  return { ...f, route: { recipe: target.recipe, name: target.name }, stillFails: failure(r) === f.signature, minimal: src, saved: r.out, routes: astRoutes(ast).length }
}))
write('exp11', { failures: list })
