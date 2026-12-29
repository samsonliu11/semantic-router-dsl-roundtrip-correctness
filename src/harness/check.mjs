// The properties an unrelated Builder edit must have, for documents whose meaning is known.
import { routes } from '../../algorithms/generate.mjs'
import { outcome } from '../../algorithms/metrics.mjs'
import { modelStatement, openForm, parse, preview, save } from './lib.mjs'

/** An AST without positions, and with nested AND and OR flattened, as both have the same meaning. */
export function plain(node) {
  if (Array.isArray(node)) return node.map(plain)
  if (!node || typeof node !== 'object') return node
  if (node.type === 'and' || node.type === 'or') {
    const flat = (n) => (n.type === node.type ? [...flat(n.left), ...flat(n.right)] : [plain(n)])
    return { type: node.type, of: flat(node) }
  }
  return Object.fromEntries(Object.entries(node).filter(([k]) => k !== 'pos').sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, plain(v)]))
}
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Routes of an AST with their recipe, in the order of generate.routes. */
export const astRoutes = (ast) => [
  ...(ast?.routes ?? []).map((route) => ({ recipe: null, route })),
  ...(ast?.recipes ?? []).flatMap((r) => (r.program?.routes ?? []).map((route) => ({ recipe: r.name, route }))),
]

const without = (ast, target, keys) => {
  const copy = structuredClone(ast)
  const hit = astRoutes(copy)[target]?.route
  for (const key of keys) if (hit) delete hit[key]
  return plain(copy)
}

/**
 * Opens route `target` of each case, raises its priority by one and saves. A case is
 * { src, ast, expected, target }; `expected` lists the model references of every route.
 */
export async function unrelatedEdit(fe, oracle, cases) {
  const saved = cases.map(({ src, ast, target }) => {
    const { recipe, route } = astRoutes(ast)[target]
    const form = openForm(fe, route)
    form.priority += 1
    let out, view, error
    try {
      out = save(fe, src, route.name, form, recipe)
      view = preview(fe, route.name, form)
    } catch (e) { error = String(e) }
    return { recipe, route, form, out, view, error }
  })
  const answers = await parse(oracle, saved.map((s) => s.out ?? ''))
  return cases.map(({ src, ast, expected, target }, i) => {
    const { route, recipe, form, out, view, error } = saved[i]
    const answer = answers[i]
    const readable = !answer.errors && !error
    const after = readable ? astRoutes(answer.ast) : null
    const rows = outcome(expected, after?.map((r) => r.route.models ?? []) ?? null)
    const applied = readable && after[target]?.route.priority === form.priority
    const rest = readable && same(without(ast, target, ['priority', 'models']), without(answer.ast, target, ['priority', 'models']))
    // Saving the saved route again must not change it.
    const stable = readable && after[target] ? save(fe, out, route.name, openForm(fe, after[target].route), recipe) === out : null
    const models = { priority: 1, models: form.models, plugins: [] }
    const agree = modelStatement(fe.mutations.updateRoute('ROUTE r {\n}\n', 'r', models)) ===
      modelStatement(fe.route.routeDslPreview('r', '', 1, '', form.models, undefined, []))
    return { out, view, error, rejected: !readable, unchanged: out === src, rows, applied, rest, stable, agree }
  })
}

/** What went wrong, as a stable name; an empty string when every property holds. */
export const failure = (r) => [
  r.error && 'error', r.rejected && 'rejected', !r.rejected && !r.applied && 'dropped',
  !r.rejected && r.rows.some(([, x]) => x !== 'kept') && 'references', !r.rejected && !r.rest && 'other',
  r.stable === false && 'unstable', !r.agree && 'preview',
].filter(Boolean).join('+')

export const expectedRefs = (doc) => routes(doc).map((r) => r.refs)
