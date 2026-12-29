// EXP-18: candidate defects that the four fixes leave, each with a minimal input, on the code before
// all fixes and on the code with all four.
import { iteration, routerConfig, yamlRef } from '../algorithms/config.mjs'
import { astRoutes } from '../src/harness/check.mjs'
import { ask, frontend, modelStatement, openForm, parse, preview, save, write } from '../src/harness/lib.mjs'

const ui = { before: await frontend('ab-none'), after: await frontend('ab-BCD') }, rows = []
const wrap = (ref, extra = '') => `ROUTE r {\n  PRIORITY 1\n  MODEL ${ref}\n${extra}}\n`
const add = (id, group, title, side, observed, expected, input) => rows.push({ id, group, title, side, observed, expected, reproduces: JSON.stringify(observed) !== JSON.stringify(expected), input })

/** Opens one route, changes its priority and saves. Returns the text and its AST. */
async function edit(fe, src, target = 0, change = (f) => { f.priority = 9 }) {
  const [a] = await parse('main', [src]), { route, recipe } = astRoutes(a.ast)[target], form = openForm(fe, route)
  change(form)
  const out = save(fe, src, route.name, form, recipe), [b] = await parse('main', [out])
  return { out, before: a, after: b, view: preview(fe, route.name, form), routes: b.errors ? null : astRoutes(b.ast).map((r) => r.route) }
}

// Backend.
for (const [key, x, y] of [['reasoning', false, true], ['weight', 0.5, 2], ['effort', 'low', 'high'], ['reasoningDescription', 'direct', 'iterated'], ['mode', 'enabled', undefined]]) {
  const base = key === 'effort' || key === 'mode' ? { model: 'family-a', reasoning: true } : { model: 'family-a', reasoning: false }
  const src = routerConfig([{ name: 'd', priority: 1, modelRefs: [yamlRef({ ...base, [key]: x })], candidateIterations: [iteration([{ ...base, [key]: y }])] }])
  for (const [side, o] of [['before', 'main-noA'], ['after', 'main']]) {
    const [a] = await ask(o, [{ op: 'merge', src, n: [1] }])
    add(`R1-${key}`, 'backend', `modelRefs take ${key} from a candidate iteration of the same models`, side, a.after?.[1][0].refs[0][key] ?? null, x, src)
  }
}
for (const weight of [2 ** 63, 1e21]) for (const [side, o] of [['before', 'main-noA'], ['after', 'main']]) {
  const src = routerConfig([{ name: 'd', priority: 1, modelRefs: [yamlRef({ model: 'm', reasoning: false, weight })] }])
  const [a] = await ask(o, [{ op: 'merge', src, n: [1] }])
  add(`R2-${weight}`, 'backend', 'a whole weight from 2^63 on is written without a decimal point and cannot be read back', side, a.stage ?? 'kept', 'kept', src)
}
const said = (a) => (a.diags ?? []).filter((d) => !/not defined|no models/i.test(d))
for (const [id, title, ref] of [
  ['R3', 'an unknown model option is ignored without a diagnostic', '"m" (reasoning_desc = "typo")'],
  ['R4', 'reasoning_family is ignored without a diagnostic', '"m" (reasoning_family = "qwen3")'],
  ['R5', 'a rung with a decimal point is ignored without a diagnostic', '"m" (rung = 2.0)'],
]) {
  const [a] = await parse('main', [wrap(ref)])
  add(id, 'parser', title, 'after', { read: Object.keys(a.ast.routes[0].models[0]).filter((k) => k !== 'pos'), diagnosed: said(a).length > 0 }, { read: ['model'], diagnosed: true }, wrap(ref))
}

// Builder.
for (const [side, fe] of Object.entries(ui)) {
  const lost = async (id, title, ref, needle) => { const r = await edit(fe, wrap(ref)); add(id, 'builder', title, side, r.out.includes(needle), true, wrap(ref)) }
  await lost('R4-save', 'a save removes reasoning_family from the text', '"m" (reasoning_family = "qwen3")', 'reasoning_family')
  await lost('R3-save', 'a save removes an unknown model option from the text', '"m" (future_option = 3)', 'future_option')

  const inString = 'SIGNAL keyword notes {\n  keywords: ["see\nROUTE r {\n}"]\n}\n\nROUTE r {\n  PRIORITY 1\n}\n'
  let r = await edit(fe, inString)
  add('R6', 'builder', 'a line inside a multi-line string that looks like the route header is edited instead', side, { rejected: Boolean(r.after.errors), priority: r.routes?.[0].priority ?? null }, { rejected: false, priority: 9 }, inString)
  const indented = '  ROUTE r {\n    PRIORITY 1\n  }\n'
  r = await edit(fe, indented)
  add('R7', 'builder', 'an edit of an indented top-level route is dropped', side, r.routes?.[0].priority ?? null, 9, indented)
  const header = 'RECIPE office { # staff\n  ROUTE r {\n    PRIORITY 1\n  }\n}\n'
  r = await edit(fe, header)
  add('R8', 'builder', 'an edit in a recipe with a comment after its header is dropped', side, r.routes?.[0].priority ?? null, 9, header)
  const escaped = 'ROUTE "\\u540d" {\n  PRIORITY 1\n}\n'
  r = await edit(fe, escaped)
  add('R9', 'builder', 'an edit of a route whose name is written with other escapes is dropped', side, r.routes?.[0].priority ?? null, 9, escaped)
  const crlf = 'RECIPE office {\n  ROUTE r {\n    PRIORITY 1\n  }\n  ROUTE other {\n    PRIORITY 2\n    MODEL "m" (reasoning_description = "two\r\nlines")\n  }\n}\n'
  r = await edit(fe, crlf)
  add('R10', 'builder', 'an edit in a recipe turns CRLF inside another route\'s string into LF', side, r.routes?.[1].models[0].reasoningDescription ?? null, 'two\r\nlines', crlf)
  const spaced = 'ROUTE r (description = " outer ") {\n  PRIORITY 1\n}\n'
  r = await edit(fe, spaced)
  add('R11', 'builder', 'a save trims the route description', side, r.routes?.[0].description ?? null, ' outer ', spaced)
  r = await edit(fe, wrap('"m"'), 0, (f) => { f.models.push({ model: '' }) })
  add('R12', 'builder', 'an empty model row is saved as MODEL "" and hidden in the preview', side, { saved: modelStatement(r.out), shown: modelStatement(r.view) }, { saved: '  MODEL "m"', shown: '  MODEL "m"' }, wrap('"m"'))
  const comment = 'ROUTE r {\n  # keep the ladder short\n  PRIORITY 1\n}\n'
  r = await edit(fe, comment)
  add('R13', 'builder', 'a save drops comments inside the route', side, r.out.includes('keep the ladder short'), true, comment)
  const big = wrap('"m" (rung = 9007199254740993)')
  r = await edit(fe, big)
  add('R14', 'builder', 'a rung above 2^53 is rounded', side, /rung = (\d+)/.exec(r.out)?.[1] ?? null, '9007199254740993', big)
  const twice = 'ROUTE r {\n  PRIORITY 1\n  MODEL "a"\n  MODEL "b"\n}\n'
  r = await edit(fe, twice)
  const names = (x) => x?.map((m) => m.model)
  add('R15', 'builder', 'a second MODEL statement is lost by the parser or the save', side, names(r.routes?.[0].models), ['a', 'b'], twice)
  const byteText = wrap('"m" (reasoning_description = "\\xff")')
  r = await edit(fe, byteText)
  add('R16', 'builder', 'a string byte that is not UTF-8 becomes U+FFFD', side, /reasoning_description = ("[^"]*")/.exec(r.out)?.[1] ?? null, '"\\xff"', byteText)
  const zero = wrap('"m" (weight = 0, rung = 0, reasoning_description = "")')
  r = await edit(fe, zero)
  add('R17', 'builder', 'explicit zeros and empty strings leave the text', side, modelStatement(r.out), '  MODEL "m" (reasoning_description = "", weight = 0, rung = 0)', zero)
  const spaces = 'ROUTE r {\n  PRIORITY 1\n  WHEN keyword("two  spaces")\n}\n'
  r = await edit(fe, spaces)
  add('R18', 'preview', 'the preview collapses white space inside a quoted signal name', side, /WHEN (.*)/.exec(r.view)?.[1], /WHEN (.*)/.exec(r.out)?.[1] ?? 'keyword("two  spaces")', spaces)
  const tree = 'DECISION_TREE t {\n  IF keyword("a") {\n    NAME yes\n    MODEL "m"\n  }\n  ELSE {\n    NAME no\n    MODEL "m"\n  }\n}\n'
  const [a] = await parse('main', [tree]), routes = astRoutes(a.ast)
  add('R19', 'builder', 'an edit of a route that a DECISION_TREE expands to is dropped', side, routes.length ? (await edit(fe, tree)).out !== tree : 'no route offered', true, tree)
}
write('exp18', { candidates: rows })
