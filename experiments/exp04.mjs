// EXP-04 and the grid part of EXP-08: what the preview and the save write for each combination of
// attributes, compared as text, as whitespace-normalised text, as AST and as compiled configuration.
import { createHash } from 'node:crypto'
import { emptyCount, outcome, project, tally } from '../algorithms/metrics.mjs'
import { compile, frontend, modelStatement, parse, routeRefs, write } from '../src/harness/lib.mjs'
import { fullGrid, historicalCompatibility, historicalMatrix } from './grid.mjs'

const POPULATIONS = { matrix: historicalMatrix(), compatibility: historicalCompatibility(), grid: fullGrid() }
const SUBJECTS = { 'before D': 'e2c862c35', 'before B': '30a3b21f6', 'after B': '9f4cf1b89' }
const only = process.argv[2] // one subject per process
const digest = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12)
const loose = (s) => s.replace(/\s+/g, ' ')

for (const [label, revision] of Object.entries(SUBJECTS).filter(([l]) => !only || l === only)) {
  const fe = await frontend(`rev-${revision}`), summary = {}, texts = [], rows = []
  for (const [name, cases] of Object.entries(POPULATIONS)) {
    const written = cases.map((models) => ({
      models,
      preview: fe.route.routeDslPreview('r', '', 1, '', models, undefined, []),
      saved: fe.mutations.updateRoute('ROUTE r {\n  PRIORITY 1\n}\n', 'r', { priority: 1, models, plugins: [] }),
      created: fe.mutations.addRoute('', 'r', { priority: 1, models, plugins: [] }),
    }))
    const [p, s, cp, cs] = await Promise.all([parse('main', written.map((w) => w.preview)), parse('main', written.map((w) => w.saved)),
      compile('main', written.map((w) => w.preview)), compile('main', written.map((w) => w.saved))])
    const n = summary[name] = { cases: cases.length, sameText: 0, sameLooseText: 0, sameAST: 0, sameConfig: 0, comparableAST: 0, comparableConfig: 0, createdSameAsSaved: 0,
      preview: emptyCount(), saved: emptyCount(), attributeDiffers: {} }
    written.forEach((w, i) => {
      const a = modelStatement(w.preview), b = modelStatement(w.saved)
      const [ra, rb] = [routeRefs(p[i]), routeRefs(s[i])]
      const [oa, ob] = [outcome([w.models], ra), outcome([w.models], rb)]
      tally(n.preview, oa, !ra)
      tally(n.saved, ob, !rb)
      if (a === b) n.sameText++
      if (loose(a) === loose(b)) n.sameLooseText++
      if (modelStatement(w.created) === b) n.createdSameAsSaved++
      let ast = null, config = null
      if (ra && rb) {
        n.comparableAST++
        const [x, y] = [ra[0].map(project), rb[0].map(project)]
        ast = JSON.stringify(x) === JSON.stringify(y)
        if (ast) n.sameAST++
        const keys = new Set(x.flatMap((r, m) => Object.keys({ ...r, ...y[m] }).filter((k) => r[k] !== y[m]?.[k])))
        for (const k of keys) n.attributeDiffers[k] = (n.attributeDiffers[k] ?? 0) + 1
      }
      if (!cp[i].errors && !cs[i].errors) {
        n.comparableConfig++
        config = JSON.stringify(cp[i].decisions) === JSON.stringify(cs[i].decisions)
        if (config) n.sameConfig++
      }
      const bad = (o) => o.filter(([, r]) => r !== 'kept').map(([k, r]) => `${k}:${r}`).join(' ')
      rows.push([name, i, a === b ? 1 : 0, ast, config, !ra ? 'rejected' : bad(oa), !rb ? 'rejected' : bad(ob), digest(w.preview), digest(w.saved)])
      if (name !== 'grid') texts.push({ population: name, i, models: w.models, preview: w.preview, saved: w.saved })
    })
  }
  const slug = label.replace(' ', '-')
  write(`exp04/${slug}`, { subject: label, revision, populations: summary }, { cases: rows, texts })
}
