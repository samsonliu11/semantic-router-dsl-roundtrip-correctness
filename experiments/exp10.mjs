// EXP-10: Go and TypeScript against each other: the two model writers, and the two ways to find a brace.
import { routerConfig, yamlRef } from '../algorithms/config.mjs'
import { modelRef } from '../algorithms/generate.mjs'
import { outcome, project } from '../algorithms/metrics.mjs'
import { random } from '../algorithms/prng.mjs'
import { astRoutes } from '../src/harness/check.mjs'
import { ask, frontend, parse, write } from '../src/harness/lib.mjs'

const REFS = 20000, SOUP = 20000, SEED = 10001
const fe = await frontend('rev-9f4cf1b89'), rng = random(SEED)

// References whose values the configuration loader accepts, so that Go's own Decompile can write them.
const refs = Array.from({ length: REFS }, () => {
  const ref = modelRef(rng, 0.6), { lora } = ref
  for (const key of ['mode', 'paramSize', 'lora', 'rung']) delete ref[key]
  if (lora) ref.lora = 'adapter'
  if (ref.effort) ref.effort = ref.effort.trim() || undefined
  ref.model = ref.model.trim()
  ref.reasoning ??= false // what the loader makes of an omitted value
  if (ref.weight >= 2 ** 63) ref.weight = 1e6 // Go cannot read its own spelling of these; see below
  return ref
})
const PER = 500, configs = []
for (let i = 0; i < REFS; i += PER) configs.push(routerConfig(Array.from({ length: PER / 4 }, (_, d) => ({ name: `d${d}`, priority: 1, modelRefs: refs.slice(i + d * 4, i + d * 4 + 4).map(yamlRef) }))))
const written = await ask('main', configs.map((src) => ({ op: 'decompile', src })))
const goAst = await parse('main', written.map((w) => w.dsl ?? ''))
const tsText = configs.map((_, c) => Array.from({ length: PER / 4 }, (_, d) => fe.mutations.addRoute('', `d${d}`, { priority: 1, plugins: [], models: refs.slice(c * PER + d * 4, c * PER + d * 4 + 4) })).join('\n'))
const tsAst = await parse('main', tsText)
const s = { references: REFS, goStageErrors: written.filter((w) => w.stage).map((w) => w.errors[0].slice(0, 200)), goKept: 0, tsKept: 0, equal: 0, sameSpelling: 0 }
const options = (src) => [...src.matchAll(/"(?:[^"\\]|\\.)*"(?: \(((?:[^()"]|"(?:[^"\\]|\\.)*")*)\))?(?=,\n {8}"|\n)/g)].map((m) => (m[1] ?? '').match(/\w+ = (?:"(?:[^"\\]|\\.)*"|[^,]+)/g)?.sort().join(', ') ?? '')
const rows = []
configs.forEach((_, c) => {
  const g = goAst[c].errors ? [] : astRoutes(goAst[c].ast).flatMap((r) => r.route.models), t = tsAst[c].errors ? [] : astRoutes(tsAst[c].ast).flatMap((r) => r.route.models)
  const lines = (dsl) => (dsl ?? '').split(/^ROUTE /m).slice(1).flatMap((r) => options(r.slice(r.indexOf('MODEL ')).split(/\n\n|\n\}/)[0] + '\n'))
  const [gl, tl] = [lines(written[c].dsl), lines(tsText[c])]
  for (let k = 0; k < PER; k++) {
    const want = refs[c * PER + k], ok = (got) => Boolean(got) && outcome([[want]], [[got]]).every(([, x]) => x === 'kept')
    const [a, b] = [ok(g[k]), ok(t[k])]
    if (a) s.goKept++
    if (b) s.tsKept++
    if (g[k] && t[k] && JSON.stringify(project(g[k])) === JSON.stringify(project(t[k]))) s.equal++
    if (gl[k] === tl[k]) s.sameSpelling++
    else if (!s.differentSpelling) s.differentSpelling = { go: gl[k], ts: tl[k] }
    if (!a || !b) rows.push([c * PER + k, want, a, b])
  }
})

// Whole weights from 2^63 on, one configuration each: written by Go and by TypeScript, read by Go.
const large = [2 ** 53, 2 ** 63 - 1024, 2 ** 63, 1e21, 1.5e300]
const goLarge = await ask('main', large.map((weight) => ({ op: 'merge', n: [1], src: routerConfig([{ name: 'd', priority: 1, modelRefs: [yamlRef({ model: 'm', reasoning: false, weight })] }]) })))
const tsLarge = await parse('main', large.map((weight) => fe.mutations.addRoute('', 'd', { priority: 1, plugins: [], models: [{ model: 'm', weight }] })))
s.largeWeights = large.map((weight, i) => ({ weight: String(weight), go: goLarge[i].stage ?? 'kept', goWrote: /weight = [^,)]*/.exec(goLarge[i].dsl)?.[0], ts: tsLarge[i].errors ? 'rejected' : tsLarge[i].ast.routes[0].models[0].weight === weight ? 'kept' : 'altered' }))

// Lexical soup: anything the lexer accepts, not only what the grammar does.
// Two inputs in ten also hold a bare quote or backslash, which the lexer mostly rejects.
const PIECES = ['{', '}', '#', '\n', ' ', 'a', '1', '"{"', '"}"', '"\\""', '# }\n', '(', ')', ',', '=', '优', '🚀']
const soup = Array.from({ length: SOUP }, () => {
  const pieces = rng.chance(0.2) ? [...PIECES, '"', '\\'] : PIECES
  return `X {${Array.from({ length: 1 + rng.int(24) }, () => rng.pick(pieces)).join('')}\n}${rng.chance(0.5) ? '}}' : ''}\n`
})
const lexed = await ask('main', soup.map((src) => ({ op: 'blocks', src })))
const scan = { inputs: SOUP, rejectedByGoLexer: 0, accepted: 0, closed: 0, agree: 0, disagree: [] }
soup.forEach((src, i) => {
  if (lexed[i].errors) { scan.rejectedByGoLexer++; return }
  scan.accepted++
  const end = lexed[i].blocks?.[0]?.end ?? 0, ts = fe.mutations.findBlockClose(src, 0) + 1
  if (end) scan.closed++
  if (end === ts) scan.agree++
  else if (scan.disagree.length < 20) scan.disagree.push({ src, go: end, ts })
})
write('exp10', { seed: SEED, writers: s, scanners: scan }, { writerFailures: rows })
