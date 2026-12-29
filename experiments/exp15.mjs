// EXP-15: mutants of the corrected Dashboard code, against the project's own unit tests and against
// the properties of EXP-11.
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { routes } from '../algorithms/generate.mjs'
import { expectedRefs, failure, unrelatedEdit } from '../src/harness/check.mjs'
import { BUILD, ROOT, parse, write } from '../src/harness/lib.mjs'
import { cause, make } from './corpus11.mjs'

const run = promisify(execFile), M = 'src/lib/dslMutations.ts', R = 'src/pages/editor/editorRoute.ts'
const OLD_PREVIEW = `((model: RouteModelInput) => {
    const attrs: string[] = []
    if (model.reasoning) attrs.push('reasoning = true')
    if (model.effort) attrs.push(\`effort = \${quoteDSLString(model.effort)}\`)
    if (model.paramSize) attrs.push(\`param_size = \${quoteDSLString(model.paramSize)}\`)
    if (model.weight !== undefined) attrs.push(\`weight = \${model.weight}\`)
    return \`\${quoteDSLString(model.model)}\${attrs.length ? \` (\${attrs.join(', ')})\` : ''}\`
  })`
// name, file, original text, mutated text
export const MUTANTS = [
  ['unmutated', M, '', ''],
  ['serializer omits reasoning_description', M, 'if (m.reasoningDescription) {', 'if (false) {'],
  ['serializer omits rung', M, 'if (m.rung !== undefined)', 'if (false)'],
  ['form copy omits reasoningDescription', R, '    reasoningDescription: model.reasoningDescription,\n', ''],
  ['form copy omits rung', R, '    rung: model.rung,\n', ''],
  ['serializer omits lora', M, 'if (m.lora)', 'if (false)'],
  ['false treated as unset', M, 'if (m.reasoning !== undefined)', 'if (m.reasoning)'],
  ['mode not escaped', M, 'mode = ${quoteDSLString(m.mode)}', 'mode = "${m.mode}"'],
  ['reasoning_description not escaped', M, 'reasoning_description = ${quoteDSLString(m.reasoningDescription)}', 'reasoning_description = "${m.reasoningDescription}"'],
  ['weight not formatted', M, 'weight = ${formatDslNumber(m.weight)}', 'weight = ${m.weight}'],
  ['wrong option name for reasoning_description', M, '`reasoning_description = $', '`reasoning_desc = $'],
  ['scanner ignores comments', M, "      case '#':\n        while (i < src.length && src[i] !== '\\n') i++\n        break\n", ''],
  ['scanner ignores strings', M, "      case '\"':\n        for (i++; i < src.length && src[i] !== '\"'; i++) {\n          if (src[i] === '\\\\') i++\n        }\n        break\n", ''],
  ['scanner ignores escapes in strings', M, "          if (src[i] === '\\\\') i++\n", ''],
  ['preview has its own serializer', R, '.map(serializeModelRef)', `.map(${OLD_PREVIEW})`],
  ['settings outside the form are dropped', M, 'const savedBlock = keepRouteSettingsOutsideForm(block.body, newBlock)', 'const savedBlock = newBlock'],
  // Expected to be equivalent on every value the parser can hand over.
  ['zero rung treated as unset', M, 'if (m.rung !== undefined)', 'if (m.rung)'],
  ['scan starts at the header instead of its brace', M, 'findBlockClose(src, match.index + match[0].length - 1)', 'findBlockClose(src, match.index)'],
]

const frontend = `${BUILD}/full/int/dashboard/frontend`
const docs = Array.from({ length: Number(process.env.CASES ?? 2500) }, (_, i) => make(11001, i)).filter((c) => c.kind === 'valid')
const asts = await parse('main', docs.map((d) => d.src))
docs.forEach((d, k) => { d.ast = asts[k].ast; d.expected = expectedRefs(d.doc); d.target = d.i % d.expected.length })
const cases = docs.filter((d) => !cause(d, routes(d.doc)[d.target])) // what the unmutated code handles

async function test([name, file, from, to], n) {
  const tree = `${BUILD}/mutants/${n}`, dir = `${tree}/dashboard/frontend`
  rmSync(tree, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const f of ['src', 'e2e', 'package.json', 'tsconfig.json', 'tsconfig.node.json', 'vite.config.ts', 'index.html', 'playwright.config.ts'])
    if (existsSync(`${frontend}/${f}`)) cpSync(`${frontend}/${f}`, `${dir}/${f}`, { recursive: true, mode: 2 })
  symlinkSync(`${BUILD}/npm/node_modules`, `${dir}/node_modules`)
  const schema = 'src/semantic-router/pkg/configschema'
  cpSync(`${BUILD}/full/int/${schema}`, `${tree}/${schema}`, { recursive: true })
  const source = readFileSync(`${dir}/${file}`, 'utf8')
  if (from && source.split(from).length !== 2) throw new Error(`${name}: the original text occurs ${source.split(from).length - 1} times`)
  writeFileSync(`${dir}/${file}`, source.replace(from, () => to))
  // The project's unit tests of the Builder and the DSL code.
  const report = `${tree}/unit.json`
  await run('npx', ['vitest', 'run', 'src/lib/dsl', 'src/pages/editor', 'src/pages/builder', '--reporter=json', `--outputFile=${report}`], { cwd: dir, maxBuffer: 1 << 28 }).catch(() => {})
  const unit = {}
  for (const f of JSON.parse(readFileSync(report)).testResults) {
    const failed = f.assertionResults.filter((t) => t.status === 'failed').length
    unit[f.name.split('/frontend/src/')[1]] = [failed, f.assertionResults.length]
  }
  // The properties.
  await run('sh', [`${ROOT}scripts/bundle.sh`, tree, `${tree}/bundle`, `${BUILD}/npm/node_modules`])
  const fe = await import(pathToFileURL(`${tree}/bundle.mjs`)), kinds = {}
  let first = null
  for (const [k, r] of (await unrelatedEdit(fe, 'main', cases)).entries()) for (const f of failure(r).split('+').filter(Boolean)) { kinds[f] = (kinds[f] ?? 0) + 1; first ??= cases[k].i }
  const failedUnits = Object.fromEntries(Object.entries(unit).filter(([, [f]]) => f))
  rmSync(tree, { recursive: true })
  return { mutant: name, file, unitTests: Object.values(unit).reduce((s, [, n]) => s + n, 0), killedByUnitTests: failedUnits, killedByProperties: kinds, firstFailingCase: first }
}
const results = new Array(MUTANTS.length), queue = [...MUTANTS.keys()]
await Promise.all(Array.from({ length: Number(process.env.JOBS ?? 3) }, async () => { while (queue.length) { const n = queue.shift(); results[n] = await test(MUTANTS[n], n) } }))
write('exp15', { documents: cases.length, mutants: results })
