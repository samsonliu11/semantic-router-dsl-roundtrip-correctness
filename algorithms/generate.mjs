// Generates DSL documents together with what they mean. The writer below shares no code with the Go
// decompiler or the Dashboard, and it knows where every block starts and ends, so the expected values
// do not come from any of the programs under test.
import { random } from './prng.mjs'

export const T = 'say "hi" \\ C:\\new\n\t(a, b = {c}) # 优先 🚀'

const WORDS = ['fast', 'direct', 'long context', 'SQL', '数学', 'code review', 'été', '繁體中文', 'reason']
const HARD = ['"', '\\', '{', '}', '#', '(', ')', '\n', '\t', '\r', '优先', '🚀', '\u0001', '\u007f', '\u2028', '\ufeff',
  '\\n', '\\"', '//', '/*', 'a', ' ', ',', '=', "'", '\\x41', '\\u0041', '`', '%d', '$1', '$&']
const MODELS = ['qwen3-8b', 'model-a', 'org/model-b', 'gpt-oss-120b', 'llama_3.1']

export function hardText(rng, max = 12) {
  let out = ''
  for (let n = 1 + rng.int(max); n > 0; n--) out += rng.pick(HARD)
  return out
}
const words = (rng) => Array.from({ length: 1 + rng.int(4) }, () => rng.pick(WORDS)).join(' ')
export const text = (rng) => (rng.chance(0.5) ? words(rng) : hardText(rng) + rng.pick(WORDS))
// Names and descriptions without surrounding white space, which the form trims (EXP-18 covers that).
const inner = (rng) => (rng.chance(0.5) ? words(rng) : `a${hardText(rng)}z`)

/** A string literal for a value: JSON escapes, Go escapes, or the raw characters where they are legal. */
export function literal(value, style) {
  if (style === 'raw' && !/["\\]/.test(value)) return `"${value}"`
  if (style === 'go')
    return `"${Array.from(value, (c) => {
      const code = c.codePointAt(0)
      if (c === '"' || c === '\\') return `\\${c}`
      if (code < 0x20 || code === 0x7f) return `\\x${code.toString(16).padStart(2, '0')}`
      return code > 0xffff ? `\\U${code.toString(16).padStart(8, '0')}` : code > 0x7f ? `\\u${code.toString(16).padStart(4, '0')}` : c
    }).join('')}"`
  return `"${Array.from(value, (c) => c === '"' || c === '\\' ? `\\${c}` : c === '\n' ? '\\n' : c === '\t' ? '\\t' : c === '\r' ? '\\r'
    : c < ' ' ? `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}` : c).join('')}"`
}

/** A finite double in positional decimal digits, the only float notation the DSL lexer has. */
export function decimal(value) {
  const [, sign, lead, tail = '', exponent] = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(value.toExponential())
  const digits = lead + tail
  const point = Number(exponent) + 1
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`
  if (point < digits.length) return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`
  return `${sign}${digits.padEnd(point, '0')}.0`
}

const weight = (rng) => rng.pick([1, 100, 0.5, 0.25, 1e-7, 0.1 + 0.2, 12.5, 1e21, Number((10 ** (rng.next() * 12 - 9)).toPrecision(1 + rng.int(17)))])

export function modelRef(rng, density = 0.5) {
  const ref = { model: rng.chance(0.8) ? rng.pick(MODELS) : inner(rng) }
  const maybe = (key, value) => { if (rng.chance(density)) ref[key] = value() }
  maybe('reasoning', () => rng.chance(0.5))
  maybe('effort', () => (rng.chance(0.7) ? rng.pick(['low', 'medium', 'high']) : text(rng)))
  maybe('mode', () => (rng.chance(0.7) ? rng.pick(['enabled', 'disabled', 'adaptive']) : text(rng)))
  maybe('reasoningDescription', () => text(rng))
  maybe('lora', () => (rng.chance(0.7) ? 'adapter' : text(rng)))
  maybe('paramSize', () => (rng.chance(0.7) ? rng.pick(['8b', '70b']) : text(rng)))
  maybe('weight', () => weight(rng))
  maybe('rung', () => 1 + rng.int(9))
  return ref
}

const KEYS = {
  reasoning: 'reasoning', effort: 'effort', mode: 'mode', reasoningDescription: 'reasoning_description',
  lora: 'lora', paramSize: 'param_size', weight: 'weight', rung: 'rung', reasoningFamily: 'reasoning_family',
}
const STYLES = ['json', 'json', 'go', 'raw']
const IDENT = /^[A-Za-z_][\w\-./]*$/

function field(rng, depth = 0) {
  const kind = rng.int(depth ? 4 : 6)
  if (kind === 0) return rng.chance(0.5)
  if (kind === 1) return 1 + rng.int(500)
  if (kind === 2) return weight(rng)
  if (kind === 3) return text(rng)
  if (kind === 4) return Array.from({ length: 1 + rng.int(3) }, () => text(rng))
  return { [`k${rng.int(9)}`]: field(rng, depth + 1), nested: field(rng, depth + 1) }
}

function condition(rng, depth = 0) {
  const kind = rng.int(depth > 1 ? 1 : 4)
  if (kind === 0) return { type: 'ref', signal: rng.pick(['keyword', 'domain', 'embedding']), name: rng.chance(0.8) ? rng.pick(['urgent', 'math', 'code']) : inner(rng) }
  if (kind === 1) return { type: 'not', of: [condition(rng, depth + 1)] }
  return { type: kind === 2 ? 'and' : 'or', of: Array.from({ length: 2 + rng.int(2) }, () => condition(rng, depth + 1)) }
}

function route(rng, name) {
  const out = { kind: 'route', name, priority: rng.int(1000), refs: Array.from({ length: 1 + rng.int(4) }, () => modelRef(rng)), plugins: [], kept: [] }
  if (rng.chance(0.4)) out.description = inner(rng)
  if (rng.chance(0.7)) out.when = condition(rng)
  if (rng.chance(0.3)) out.algorithm = { type: 'static', fields: rng.chance(0.5) ? { note: field(rng) } : {} }
  for (let n = rng.int(3); n > 0; n--) out.plugins.push({ name: rng.pick(['system_prompt', 'tools', 'context']), fields: rng.chance(0.8) ? { text: field(rng), enabled: rng.chance(0.5) } : null })
  if (rng.chance(0.2)) out.kept.push('TIER 2')
  if (rng.chance(0.2)) out.kept.push('RETENTION { ttl_turns: 3 }')
  if (rng.chance(0.1)) out.unknown = 'no_match'
  return out
}

const comment = (rng) => ({ kind: 'comment', text: rng.chance(0.5) ? words(rng) : hardText(rng).replace(/[\n\r\u2028]/g, ' ') })

function blocks(rng, names, nested) {
  const out = []
  if (rng.chance(0.4)) out.push(comment(rng))
  if (rng.chance(0.5)) out.push({ kind: 'signal', type: 'keyword', name: `s${rng.int(9)}`, fields: { keywords: [text(rng), text(rng)], operator: 'OR' } })
  if (rng.chance(0.3)) out.push({ kind: 'plugin', type: 'system_prompt', name: `p${rng.int(9)}`, fields: { system_prompt: text(rng) } })
  for (let n = 1 + rng.int(3); n > 0; n--) {
    if (rng.chance(0.2)) out.push(comment(rng))
    out.push(route(rng, names[n]))
  }
  if (!nested && rng.chance(0.25)) out.push({ kind: 'recipe', name: 'office', blocks: blocks(rng, ['', 'nested_one', 'nested_two', 'nested_three'], true) })
  if (rng.chance(0.2)) out.push({ kind: 'signal', type: 'keyword', name: 'last', fields: { keywords: ['x'], operator: 'AND' } })
  return out
}

/** One valid document as a plain tree, which the reducer can shrink. */
export function document(seed) {
  const rng = random(seed)
  return { seed, style: rng.int(1 << 30), blocks: blocks(rng, ['', 'first', 'second-route', rng.chance(0.5) ? 'third' : 'needs "quotes" 名'], false) }
}

// Legal but unusual documents. Each feature is applied to every document of its share.
export const BOUNDARY = {
  'header text in a multi-line string': (doc) => { doc.blocks.unshift({ kind: 'signal', type: 'keyword', name: 'quoted', fields: { keywords: [`see\nROUTE ${doc.blocks.find((b) => b.kind === 'route').name} {\n}`], operator: 'OR' }, raw: true }) },
  'indented top-level blocks': (doc) => { doc.indent = '  ' },
  'description with outer spaces': (doc) => { for (const b of doc.blocks) if (b.kind === 'route') b.description = ` ${b.description ?? 'fast'} ` },
  'no models': (doc) => { for (const b of doc.blocks) if (b.kind === 'route') b.refs = [] },
  'comment between models': (doc) => { doc.between = ' # } "{' },
  'extreme numbers': (doc) => { for (const b of doc.blocks) if (b.kind === 'route') b.refs.forEach((r, i) => { r.weight = [2 ** 63, 1.7976931348623157e308, 5e-324, 2 ** 53][i % 4]; r.rung = [2 ** 31, 2 ** 53 - 1, 1][i % 3] }) },
  'CRLF line ends': (doc) => { doc.crlf = true },
}

// Documents the parser must reject, made from a valid one's text.
export const INVALID = {
  'missing closing brace': (src) => src.trimEnd().replace(/\}$/, ''),
  'extra closing brace': (src) => `${src}}\n`,
  'unterminated string': (src) => `${src}SIGNAL keyword z { operator: "OR }\n`,
  'exponent number': (src) => `${src}ROUTE z { PRIORITY 1 MODEL "m" (weight = 1e-7) }\n`,
  'missing equals sign': (src) => `${src}ROUTE z { PRIORITY 1 MODEL "m" (rung 1) }\n`,
  'unknown block keyword': (src) => `${src}ROUTER z { }\n`,
}

/** Every route of a document in the order the parser reports them, with its recipe. */
export function routes(doc) {
  const own = doc.blocks.filter((b) => b.kind === 'route').map((r) => ({ recipe: null, ...r }))
  const inner = doc.blocks.filter((b) => b.kind === 'recipe').flatMap((b) => b.blocks.filter((x) => x.kind === 'route').map((r) => ({ recipe: b.name, ...r })))
  return [...own, ...inner]
}

/** The document as DSL text, with the span of every top-level block. */
export function render(doc) {
  const rng = random(doc.style)
  let src = ''
  const spans = []
  // Spellings that later explain a failure: they are properties of the input, not of any result.
  const marks = { recipeHeaderComment: false, crlfInRecipe: false, oddNames: [] }
  let nested = false
  const lit = (value, style = rng.pick(STYLES)) => {
    // A raw line break would turn into CRLF with the rest of a CRLF document, and change the value.
    const out = literal(value, doc.crlf && style === 'raw' && value.includes('\n') ? 'json' : style)
    if (nested && out.includes('\r\n')) marks.crlfInRecipe = true
    return out
  }
  const name = (value) => (IDENT.test(value) && rng.chance(0.8) ? value : lit(value))
  // The Builder looks for a name as written, or as JSON.stringify writes it.
  const blockName = (value) => {
    const out = name(value)
    if (out !== value && out !== JSON.stringify(value)) marks.oddNames.push(value)
    return out
  }
  const number = (value) => (Number.isInteger(value) && Math.abs(value) < 2 ** 53 && rng.chance(0.7) ? String(value) : decimal(value))
  const val = (value) => typeof value === 'string' ? lit(value) : typeof value === 'number' ? (Number.isInteger(value) && value < 1000 ? String(value) : number(value))
    : typeof value === 'boolean' ? String(value) : Array.isArray(value) ? `[${value.map(val).join(', ')}]` : `{ ${fields(value, ' ')} }`
  const fields = (object, separator) => Object.entries(object).map(([k, v]) => `${k}: ${val(v)}`).join(separator)
  const ref = (r) => {
    const options = Object.keys(KEYS).filter((k) => r[k] !== undefined).map((k) => `${KEYS[k]} = ${typeof r[k] === 'string' ? lit(r[k]) : typeof r[k] === 'boolean' ? r[k] : k === 'rung' ? r[k] : number(r[k])}`)
    for (let i = options.length - 1; i > 0; i--) { const j = rng.int(i + 1); [options[i], options[j]] = [options[j], options[i]] }
    return `${name(r.model)}${options.length ? ` (${options.join(', ')})` : ''}`
  }
  const cond = (c) => c.type === 'ref' ? `${c.signal}(${lit(c.name)})` : c.type === 'not' ? `NOT (${cond(c.of[0])})` : `(${c.of.map(cond).join(c.type === 'and' ? ' AND ' : ' OR ')})`
  const line = (indent, body) => {
    const comment = rng.chance(0.1) ? ' # } "{' : ''
    src += `${indent}${body}${comment}\n`
    return comment !== ''
  }
  const block = (b, indent) => {
    if (b.kind === 'comment') { src += `${indent}# ${b.text}\n`; return }
    const start = src.length + indent.length
    const inside = `${indent}  `
    if (b.kind === 'signal' || b.kind === 'plugin') {
      line(indent, b.kind === 'signal' ? `SIGNAL ${b.type} ${name(b.name)} {` : `PLUGIN ${name(b.name)} ${b.type} {`)
      for (const [k, v] of Object.entries(b.fields)) line(inside, `${k}: ${b.raw && Array.isArray(v) ? `[${v.map((x) => lit(x, 'raw')).join(', ')}]` : val(v)}`)
    } else if (b.kind === 'recipe') {
      marks.recipeHeaderComment = line(indent, `RECIPE ${blockName(b.name)} {`)
      nested = true
      b.blocks.forEach((x) => block(x, inside))
      nested = false
    } else {
      const options = [b.description !== undefined && `description = ${lit(b.description)}`, b.unknown && `on_unknown = ${lit(b.unknown)}`].filter(Boolean)
      line(indent, `ROUTE ${blockName(b.name)}${options.length ? ` (${options.join(', ')})` : ''} {`)
      line(inside, `PRIORITY ${b.priority}`)
      if (b.when) line(inside, `WHEN ${cond(b.when)}`)
      if (b.refs.length) line(inside, `MODEL ${b.refs.map(ref).join(doc.between ? `,${doc.between}\n${inside}  ` : rng.chance(0.5) ? ', ' : `,\n${inside}  `)}`)
      if (b.algorithm) line(inside, `ALGORITHM ${b.algorithm.type} { ${fields(b.algorithm.fields, ' ')} }`)
      for (const p of b.plugins) line(inside, p.fields ? `PLUGIN ${p.name} { ${fields(p.fields, `\n${inside}  `)} }` : `PLUGIN ${p.name}`)
      for (const k of b.kept) line(inside, k)
    }
    src += `${indent}}`
    if (!nested) spans.push({ kind: b.kind, name: b.name, start, end: src.length })
    src += rng.chance(0.8) ? '\n\n' : '\n'
  }
  doc.blocks.forEach((b) => block(b, doc.indent ?? ''))
  if (doc.crlf) src = src.replace(/\r?\n/g, '\r\n')
  return { src, spans, marks }
}
