// Writes what the programs under test answered, without judging any of it. scripts/recount.py counts. Usage: see recount.sh
import { createWriteStream, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const R = fileURLToPath(new URL('..', import.meta.url)).slice(0, -1), OUT = process.env.DUMP, BUILD = process.env.BUILD
const { ask, frontend, openForm, parse, preview, save, formInput } = await import(`${R}/src/harness/lib.mjs`)
const G = await import(`${R}/algorithms/generate.mjs`), { random } = await import(`${R}/algorithms/prng.mjs`)
const C = await import(`${R}/algorithms/config.mjs`), { make, SEEDS } = await import(`${R}/experiments/corpus11.mjs`)
const put = (name, rows) => writeFileSync(`${OUT}/${name}.jsonl`, rows.map((r) => JSON.stringify(r) + '\n').join(''))
const jobs = {
  async blocks() {
    const docs = Array.from({ length: 10000 }, (_, i) => G.render(G.document(`6001/${i}`)))
    const go = await ask('main', docs.map((t) => ({ op: 'blocks', src: t.src })))
    const fe = await Promise.all(['c256272a8', '8177d6f3b'].map((r) => frontend(`rev-${r}`)))
    const find = (f, src, b) => { try { const g = f.mutations.findBlock(src, b.kind.toUpperCase(), b.kind === 'route' ? null : b.kind === 'signal' ? 'keyword' : 'system_prompt', b.name); return g && [g.start, g.body] } catch (e) { return String(e) } }
    put('blocks', docs.map((t, i) => ({ src: t.src, spans: t.spans, go: (go[i].blocks ?? []).map((b) => [b.start, b.end]) })))
    const rng = random('6001/broken'), kinds = [...Object.keys(G.INVALID), 'cut at a random place']
    const bad = Array.from({ length: 2000 }, (_, i) => { const t = G.render(G.document(`6001/broken/${i}`)), k = kinds[i % kinds.length]; return { t, src: G.INVALID[k]?.(t.src) ?? t.src.slice(0, 1 + rng.int(t.src.length - 1)) } })
    const verdict = await parse('main', bad.map((b) => b.src))
    put('broken', bad.map(({ t, src }, i) => ({ src, whole: t.src, spans: t.spans, goErrors: verdict[i].errors ?? null, found: fe.map((f) => t.spans.map((b) => find(f, src, b))) })))
  },
  async weights() {
    const rng = random('7001'), fe = await frontend('rev-9f4cf1b89')
    const v = Array.from({ length: 20000 }, (_, i) => { if (i % 4 === 0) return rng.int(2 ** 31) / 2 ** rng.int(30); const m = (1 + 9 * rng.next()) * 10 ** (rng.int(4) === 0 ? rng.int(600) - 300 : rng.int(30) - 15); return i % 8 === 1 ? -m : m })
    put('weights', v.map((weight) => [weight, fe.mutations.updateRoute('ROUTE r {\n}\n', 'r', { priority: 1, models: [{ model: 'm', weight }], plugins: [] })]))
  },
  async routes() {
    const fe = await frontend('rev-9f4cf1b89'), docs = Array.from({ length: 5000 }, (_, i) => G.document(`8001/${i}`)), texts = docs.map((d) => G.render(d).src), asts = await parse('main', texts)
    put('routes', docs.map((d, i) => { const a = asts[i].ast, all = [...(a.routes ?? []), ...(a.recipes ?? []).flatMap((r) => r.program?.routes ?? [])], route = all[i % all.length], form = openForm(fe, route)
      return { view: preview(fe, route.name, form), saved: fe.mutations.addRoute('', route.name, formInput(fe, form)) } }))
  },
  async literals() {
    const fe = await frontend('rev-9f4cf1b89'), src = readFileSync(`${R}/experiments/exp05.mjs`, 'utf8'), list = src.slice(src.indexOf('const literals = ') + 17, src.indexOf('\nconst read'))
    const literals = (0, eval)(list), texts = literals.map((l) => `ROUTE r {\n  PRIORITY 1\n  MODEL "m" (reasoning_description = ${l})\n}\n`), a = await parse('main', texts)
    put('literals', literals.map((l, i) => ({ literal: l, saved: fe.mutations.updateRoute('ROUTE r {\n  PRIORITY 1\n}\n', 'r', { priority: 1, plugins: [], models: [fe.route.astModelToInput(a[i].ast.routes[0].models[0])] }) })))
  },
  async languages() {
    const fe = await frontend('rev-9f4cf1b89'), rng = random(10001), { modelRef } = G
    const refs = Array.from({ length: 20000 }, () => { const ref = modelRef(rng, 0.6), { lora } = ref; for (const k of ['mode', 'paramSize', 'lora', 'rung']) delete ref[k]; if (lora) ref.lora = 'adapter'; if (ref.effort) ref.effort = ref.effort.trim() || undefined; ref.model = ref.model.trim(); ref.reasoning ??= false; if (ref.weight >= 2 ** 63) ref.weight = 1e6; return ref })
    const configs = Array.from({ length: 40 }, (_, c) => C.routerConfig(Array.from({ length: 125 }, (_, d) => ({ name: `d${d}`, priority: 1, modelRefs: refs.slice(c * 500 + d * 4, c * 500 + d * 4 + 4).map(C.yamlRef) }))))
    const go = await ask('main', configs.map((src) => ({ op: 'decompile', src })))
    put('languages', configs.map((_, c) => ({ refs: refs.slice(c * 500, c * 500 + 500), go: go[c].dsl, ts: Array.from({ length: 125 }, (_, d) => fe.mutations.addRoute('', `d${d}`, { priority: 1, plugins: [], models: refs.slice(c * 500 + d * 4, c * 500 + d * 4 + 4) })).join('\n') })))
    const PIECES = ['{', '}', '#', '\n', ' ', 'a', '1', '"{"', '"}"', '"\\""', '# }\n', '(', ')', ',', '=', '优', '🚀']
    const soup = Array.from({ length: 20000 }, () => { const p = rng.chance(0.2) ? [...PIECES, '"', '\\'] : PIECES; return `X {${Array.from({ length: 1 + rng.int(24) }, () => rng.pick(p)).join('')}\n}${rng.chance(0.5) ? '}}' : ''}\n` })
    const lexed = await ask('main', soup.map((src) => ({ op: 'blocks', src })))
    put('soup', soup.map((src, i) => [src, lexed[i].errors ? 0 : 1, lexed[i].blocks?.[0]?.end ?? 0, fe.mutations.findBlockClose(src, 0) + 1]))
  },
  async real() {
    const root = `${BUILD}/real`, files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.slice(root.length + 1)).sort()
    const yaml = files.filter((f) => /\.ya?ml$/.test(f)), dsl = files.filter((f) => f.endsWith('.dsl')), text = (f) => readFileSync(`${root}/${f}`, 'utf8')
    const [w, wo] = [await ask('main', yaml.map((f) => ({ op: 'merge', src: text(f), n: [1] }))), await ask('main-noA', yaml.map((f) => ({ op: 'merge', src: text(f), n: [1] })))]
    const slim = (a) => ({ stage: a.stage ?? null, name: a.loaded ?? null, before: a.decisions ?? null, after: a.after?.[1] ?? null })
    put('real', yaml.map((file, i) => ({ file, with: slim(w[i]), without: slim(wo[i]) })))
    const sources = [...yaml.map((file, i) => ({ file, src: w[i].dsl })).filter((s) => s.src), ...dsl.map((file) => ({ file, src: text(file) }))], asts = await parse('main', sources.map((s) => s.src)), fe = await frontend('ab-CD'), rows = []
    const flat = (ast) => [...(ast.routes ?? []).map((route) => ({ recipe: null, route })), ...(ast.recipes ?? []).flatMap((r) => (r.program?.routes ?? []).map((route) => ({ recipe: r.name, route })))]
    sources.forEach((s, i) => { if (!asts[i].errors) flat(asts[i].ast).forEach(({ recipe, route }, k, all) => { const form = openForm(fe, route); form.priority += 1; rows.push({ file: s.file, k, want: all.map((x) => x.route.models ?? []), out: save(fe, s.src, route.name, form, recipe) }) }) })
    const back = await parse('main', rows.map((r) => r.out))
    put('edits', rows.map((r, i) => ({ file: r.file, k: r.k, want: r.want, got: back[i].errors ? null : flat(back[i].ast).map((x) => x.route.models ?? []) })))
  },
  async documents() {
    for (const seed of SEEDS) {
      const out = createWriteStream(`${OUT}/documents-${seed}.jsonl`), line = (r, recipe) => [recipe, r.name, r.priority, r.description ?? '']
      for (let at = 0; at < 20000; at += 5000) {
        const cases = Array.from({ length: 5000 }, (_, k) => make(seed, at + k)), read = await parse('main', cases.map((c) => c.src))
        cases.forEach((c, k) => { const a = read[k].errors ? null : read[k].ast
          out.write(JSON.stringify({ i: c.i, want: G.routes(c.doc).map((r) => [...line(r, r.recipe), r.refs]), got: a && [...(a.routes ?? []).map((r) => [...line(r, null), r.models ?? []]), ...(a.recipes ?? []).flatMap((q) => (q.program?.routes ?? []).map((r) => [...line(r, q.name), r.models ?? []]))] }) + '\n') })
      }
      await new Promise((done) => out.end(done))
    }
  },
}
for (const j of process.argv.slice(2)) { await jobs[j]() }
