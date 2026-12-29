// Runs the unmodified code of one upstream revision: the Go DSL package through build/bin/oracle-*,
// and the Dashboard's TypeScript through build/bundles/*.mjs. scripts/setup.sh builds both.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

export const ROOT = fileURLToPath(new URL('../..', import.meta.url))
export const BUILD = process.env.BUILD ?? `${ROOT}build`
const WORKERS = Number(process.env.WORKERS ?? Math.max(1, Math.min(6, availableParallelism() >> 1)))

/** Revisions of the four fixes. `before` is the first parent of the merge or the fix's base. */
export const REVISIONS = {
  A: { before: '73c381109', after: 'ce89e0929' },
  B: { before: '30a3b21f6', after: '9f4cf1b89' },
  C: { before: 'c256272a8', after: '8177d6f3b' },
  D: { before: 'e2c862c35', after: '30a3b21f6' },
}

export const frontend = (name) => import(pathToFileURL(`${BUILD}/bundles/${name}.mjs`))

/** Answers of one oracle to a list of requests, in order. */
export async function ask(name, requests) {
  const answers = new Array(requests.length)
  const size = Math.ceil(requests.length / WORKERS) || 1
  await Promise.all(Array.from({ length: Math.ceil(requests.length / size) }, (_, w) => new Promise((resolve, reject) => {
    const child = spawn(`${BUILD}/bin/oracle-${name}`, { stdio: ['pipe', 'pipe', 'inherit'] })
    let rest = '', at = w * size
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      const lines = (rest + chunk).split('\n')
      rest = lines.pop()
      for (const line of lines) answers[at++] = JSON.parse(line)
    })
    child.on('error', reject).on('close', (code) => code === 0 && at === Math.min(requests.length, (w + 1) * size)
      ? resolve() : reject(new Error(`oracle ${name} stopped with ${code} at request ${at}`)))
    child.stdin.on('error', reject)
    child.stdin.end(requests.slice(w * size, (w + 1) * size).map((r) => JSON.stringify(r) + '\n').join(''))
  })))
  return answers
}

export const parse = (oracle, sources) => ask(oracle, sources.map((src) => ({ op: 'parse', src })))
export const compile = (oracle, sources) => ask(oracle, sources.map((src) => ({ op: 'compile', src })))

/** Model references per route of a parse answer, or null when the parser reported an error. */
export const routeRefs = (answer) => answer.errors ? null : (answer.ast?.routes ?? []).map((r) => r.models ?? [])

/**
 * The Builder's route form. EditorRouteForm.tsx fills these fields from the AST and saves them; the
 * component is byte-identical at every revision used here, and EXP-13 runs it in a browser.
 */
export function openForm(fe, route) {
  return {
    description: route.description ?? '',
    priority: route.priority,
    tree: fe.rules.whenToRuleTree(route.when),
    models: (route.models ?? []).map(fe.route.astModelToInput),
    algorithm: fe.route.astAlgoToInput(route.algorithm),
    plugins: (route.plugins ?? []).map(fe.route.astPluginRefToInput),
  }
}

export function formInput(fe, form) {
  return {
    description: form.description.trim() || undefined,
    priority: form.priority,
    when: fe.rules.ruleTreeToWhen(form.tree) || undefined,
    models: form.models,
    algorithm: form.algorithm,
    plugins: form.plugins,
  }
}

/** Save: rewrites the route's block in the source, inside its recipe when it has one. */
export const save = (fe, src, name, form, recipe = null) =>
  fe.scope.mutateBuilderRecipeSource(src, recipe, (s) => fe.mutations.updateRoute(s, name, formInput(fe, form)))

export function preview(fe, name, form) {
  const { when } = formInput(fe, form)
  return fe.route.routeDslPreview(name, form.description, form.priority, when ?? '', form.models, form.algorithm, form.plugins)
}

/** The MODEL statement of a single-route source, as text. */
export const modelStatement = (src) => /^[ ]{2}MODEL [\s\S]*?(?=\n\n|\n\}|\n {2}[A-Z]+ )/m.exec(src)?.[0] ?? ''

const OUT = process.env.OUT ?? `${ROOT}results`

/** Raw rows as gzipped JSON lines, and the summary computed from them. */
export function write(experiment, summary, raw = {}) {
  mkdirSync(`${OUT}/${experiment}`, { recursive: true })
  for (const [name, rows] of Object.entries(raw))
    writeFileSync(`${OUT}/${experiment}/${name}.jsonl.gz`, gzipSync(rows.map((r) => JSON.stringify(r) + '\n').join(''), { level: 9 }))
  writeFileSync(`${OUT}/${experiment}/summary.json`, JSON.stringify(summary, null, 1) + '\n')
  console.log(`${experiment}: ${JSON.stringify(summary).slice(0, 1500)}`)
}

/** Work in batches, so that a large corpus does not hold every AST in memory. */
export async function batches(total, size, work) {
  for (let from = 0; from < total; from += size) await work(from, Math.min(total, from + size))
}
