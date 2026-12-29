// EXP-12: every configuration in the upstream repository at main that has model references, and every DSL file.
import { readFileSync, readdirSync } from 'node:fs'
import { ATTRIBUTES, emptyCount, intact, outcome, project, tally } from '../algorithms/metrics.mjs'
import { astRoutes, failure, unrelatedEdit } from '../src/harness/check.mjs'
import { BUILD, ask, frontend, parse, write } from '../src/harness/lib.mjs'

const files = readdirSync(`${BUILD}/real`, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => `${f.parentPath}/${f.name}`.slice(`${BUILD}/real/`.length)).sort()
const text = Object.fromEntries(files.map((f) => [f, readFileSync(`${BUILD}/real/${f}`, 'utf8')]))
const yaml = files.filter((f) => /\.ya?ml$/.test(f)), dsl = files.filter((f) => f.endsWith('.dsl'))

const oracles = { 'without A': 'main-noA', 'with A': 'main' }, answers = {}
for (const [k, o] of Object.entries(oracles)) answers[k] = await ask(o, yaml.map((f) => ({ op: 'merge', src: text[f], n: [1] })))

const summary = { files: { yaml: yaml.length, dsl: dsl.length }, notLoaded: 0, loadErrors: {}, noReferences: 0, unique: 0, decisions: 0, references: 0, distribution: {}, backend: {}, builder: {} }
const rows = [], seen = new Map()
yaml.forEach((f, i) => {
  const a = answers['with A'][i]
  if (a.stage === 'load') {
    summary.notLoaded++
    const why = a.errors[0].replace(/["'`][^"'`]*["'`]|\d+/g, '_').replace(/\s+/g, ' ').slice(0, 70)
    summary.loadErrors[why] = (summary.loadErrors[why] ?? 0) + 1
    rows.push({ file: f, status: 'not loaded', why })
    return
  }
  if (!a.decisions?.some((d) => d.refs.length)) { summary.noReferences++; rows.push({ file: f, status: 'no references' }); return }
  const key = a.loaded
  if (seen.has(key)) { rows.push({ file: f, status: 'duplicate', of: yaml[seen.get(key)] }); return }
  seen.set(key, i)
  rows.push({ file: f, status: 'used', digest: key, decisions: a.decisions.length, references: a.decisions.reduce((n, d) => n + d.refs.length, 0) })
})
const used = [...seen.values()]
summary.unique = used.length
for (const i of used) for (const d of answers['with A'][i].decisions) {
  summary.decisions++
  for (const r of d.refs) { summary.references++; for (const k of Object.keys(project(r))) if (k !== 'model') summary.distribution[k] = (summary.distribution[k] ?? 0) + 1 }
}
for (const key of ATTRIBUTES) summary.distribution[key] ??= 0

// Backend: the round trip of the model references.
for (const label of Object.keys(oracles)) {
  const s = summary.backend[label] = { ...emptyCount(), intact: 0, stage: {}, iterationsChanged: 0, failed: [] }
  for (const i of used) {
    const a = answers[label][i], after = a.after?.[1]
    if (a.stage) { s.stage[a.stage] = (s.stage[a.stage] ?? 0) + 1; s.failed.push({ file: yaml[i], stage: a.stage, error: a.errors[0].slice(0, 200) }) }
    const r = outcome(a.decisions.map((d) => d.refs), after?.map((d) => d.refs) ?? null)
    tally(s, r, !after)
    if (intact(r)) s.intact++
    if (after && JSON.stringify(a.decisions.map((d) => d.iterations)) !== JSON.stringify(after.map((d) => d.iterations))) s.iterationsChanged++
    if (after && !intact(r)) s.failed.push({ file: yaml[i], stage: 'references', outcomes: r.filter(([, x]) => x !== 'kept') })
  }
}

// Builder: change the priority of each route in turn, on the decompiled YAML and on the DSL files as written.
const sources = [...used.map((i) => ({ file: yaml[i], src: answers['with A'][i].dsl })), ...dsl.map((f) => ({ file: f, src: text[f] }))]
const asts = await parse('main', sources.map((s) => s.src ?? ''))
summary.builder.sources = sources.length
summary.builder.unreadable = sources.filter((_, i) => asts[i].errors).map((s) => s.file)
const edits = sources.flatMap((s, i) => asts[i].errors ? [] : astRoutes(asts[i].ast).map((_, target, all) => ({ ...s, ast: asts[i].ast, target, expected: all.map((r) => r.route.models ?? []) })))
summary.builder.edits = edits.length
summary.builder.subjects = {}
const editRows = []
for (const [label, name] of [['before all', 'ab-none'], ['before B', 'ab-CD'], ['after B', 'ab-BCD']]) {
  const s = summary.builder.subjects[label] = { ...emptyCount(), failures: {}, documentsWithFailure: 0, previewDiffers: 0 }, bad = new Set()
  ;(await unrelatedEdit(await frontend(name), 'main', edits)).forEach((r, k) => {
    tally(s, r.rows, r.rejected)
    const f = failure(r).split('+').filter((x) => x !== 'preview').join('+')
    if (!r.agree) s.previewDiffers++
    if (f) { s.failures[f] = (s.failures[f] ?? 0) + 1; bad.add(edits[k].file) }
    editRows.push([label, edits[k].file, edits[k].target, failure(r)])
  })
  s.documentsWithFailure = bad.size
  if (label === 'after B') s.failingFiles = [...bad]
}
write('exp12', summary, { files: rows, edits: editRows })
