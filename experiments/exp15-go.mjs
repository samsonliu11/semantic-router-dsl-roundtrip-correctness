// EXP-15, backend half: mutants of #9011's Go code, against the project's DSL tests and the grid of EXP-02.
import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { BUILD, write } from '../src/harness/lib.mjs'

const run = promisify(execFile), root = `${BUILD}/full/int/src/semantic-router`, pkg = `${root}/pkg/dsl`
const env = { ...process.env, GOTOOLCHAIN: process.env.GOTOOLCHAIN ?? 'go1.25.14' }
export const MUTANTS = [
  ['unmutated', 'parser.go', '', ''],
  ['parser ignores reasoning_description', 'parser.go', 'm.ReasoningDescription = unquote(*v.Str)', '_ = v.Str'],
  ['AST JSON omits reasoningDescription', 'ast_json.go', 'ReasoningDescription: m.ReasoningDescription,', ''],
  ['compiler drops it from modelRefs', 'compiler_routes.go', 'ref.ReasoningDescription = m.ReasoningDescription', '_ = ref'],
  ['compiler drops it from iterations', 'compiler_routes.go', 'ref.ReasoningDescription = model.ReasoningDescription', '_ = ref'],
  ['decompiler drops it from modelRefs', 'decompiler_convert.go', 'if mr.ReasoningDescription != "" {', 'if false {'],
  ['decompiler drops it from iterations', 'decompiler_decisions.go', 'if model.ReasoningDescription != "" {', 'if false {'],
  ['decompiler writes it unescaped', 'decompiler_convert.go', '"reasoning_description = %q", mr.', '"reasoning_description = \\"%s\\"", mr.'],
  ['MODEL omitted although descriptions differ', 'decompiler_decisions.go', 'dec.ModelRefs[i].LoRAName != iter.Models[i].LoRAName ||\n\t\t\tdec.ModelRefs[i].ReasoningDescription != iter.Models[i].ReasoningDescription {', 'dec.ModelRefs[i].LoRAName != iter.Models[i].LoRAName {'],
]
mkdirSync(`${BUILD}/go-mutants`, { recursive: true })
const results = []
for (const [n, [name, file, from, to]] of MUTANTS.entries()) {
  const source = readFileSync(`${pkg}/${file}`, 'utf8')
  if (from && source.split(from).length !== 2) throw new Error(`${name}: the original text occurs ${source.split(from).length - 1} times`)
  writeFileSync(`${BUILD}/go-mutants/${n}-${file}`, source.replace(from, () => to))
  // go's overlay replaces one file for the build and leaves the tree alone.
  const overlay = `${BUILD}/go-mutants/${n}.json`
  writeFileSync(overlay, JSON.stringify({ Replace: { [`${pkg}/${file}`]: `${BUILD}/go-mutants/${n}-${file}` } }))
  const { stdout } = await run('go', ['test', '-count=1', '-json', `-overlay=${overlay}`, './pkg/dsl/...'], { cwd: root, env, maxBuffer: 1 << 30 }).catch((e) => e)
  const events = stdout.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) } catch { return {} } })
  const failed = [...new Set(events.filter((e) => e.Action === 'fail' && e.Test && !e.Test.includes('/')).map((e) => e.Test))]
  await run('go', ['build', '-trimpath', `-overlay=${overlay}`, '-o', `${BUILD}/bin/oracle-mutant-${n}`, './cmd/oracle'], { cwd: root, env })
  await run('node', ['experiments/exp02.mjs', `mutant-${n}`], { env: { ...process.env, OUT: `${BUILD}/go-mutants/out` }, maxBuffer: 1 << 28 })
  const s = JSON.parse(readFileSync(`${BUILD}/go-mutants/out/exp02/summary.json`)).subjects[`mutant-${n}`], stages = {}
  for (const [stage, c] of Object.entries(s.stages)) if (c.kept !== c.expected || c.added) stages[stage] = { lost: c.lost, altered: c.altered, unreadable: c.unreadable, added: c.added }
  results.push({ mutant: name, file, passed: events.filter((e) => e.Action === 'pass' && e.Test).length, killedByGoTests: failed, killedByGrid: stages })
  console.log(name, failed.length, JSON.stringify(stages))
}
write('exp15/go', { mutants: results })
