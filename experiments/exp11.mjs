// EXP-11: properties of an unrelated Builder edit on 100,000 generated documents, one seed per process.
import { routes } from '../algorithms/generate.mjs'
import { emptyCount, intact, outcome, tally } from '../algorithms/metrics.mjs'
import { astRoutes, expectedRefs, failure, unrelatedEdit } from '../src/harness/check.mjs'
import { batches, frontend, parse, write } from '../src/harness/lib.mjs'
import { PER_SEED, SEEDS, cause, make } from './corpus11.mjs'

const ui = { before: await frontend('ab-none'), after: await frontend('rev-9f4cf1b89') }
for (const seed of process.argv[2] ? [Number(process.argv[2])] : SEEDS) {
  const rows = [], failures = {}, reference = { valid: 0, rejectedValid: 0, misread: 0, invalid: 0, acceptedInvalid: 0 }
  await batches(PER_SEED, 5000, async (from, to) => {
    const cases = Array.from({ length: to - from }, (_, k) => make(seed, from + k))
    const asts = await parse('main', cases.map((c) => c.src))
    cases.forEach((c, k) => { c.ast = asts[k].errors ? null : asts[k].ast })
    for (const c of cases) {
      if (c.kind === 'invalid') { reference.invalid++; if (c.ast) reference.acceptedInvalid++ } else { reference.valid++; if (!c.ast) reference.rejectedValid++ }
    }
    const usable = cases.filter((c) => c.kind !== 'invalid' && c.ast)
    for (const c of usable) {
      c.expected = expectedRefs(c.doc)
      c.target = c.i % c.expected.length
      // Go must read the generator's own values back, otherwise the reference itself is wrong.
      if (!intact(outcome(c.expected, astRoutes(c.ast).map((r) => r.route.models ?? [])))) reference.misread++
    }
    for (const [subject, fe] of Object.entries(ui)) (await unrelatedEdit(fe, 'main', usable)).forEach((r, k) => {
      const c = usable[k], why = cause(c, routes(c.doc)[c.target]), name = failure(r), n = tally(emptyCount(), r.rows, r.rejected)
      rows.push([subject, c.i, c.kind, c.feature, why, name, n.expected, n.kept, n.lost, n.altered, n.unreadable, n.added])
      if (name && subject === 'after') (failures[`${name} | ${why || 'unexplained'}`] ??= { signature: name, cause: why, index: c.i, count: 0 }).count++
    })
  })
  write(`exp11/${seed}`, { seed, documents: PER_SEED, reference, failures: Object.values(failures) }, { cases: rows })
}
