// EXP-06: where a block ends. The generator knows, the Go lexer decides, and findBlock has to agree.
import { INVALID, document, render } from '../algorithms/generate.mjs'
import { random } from '../algorithms/prng.mjs'
import { ask, frontend, parse, write } from '../src/harness/lib.mjs'

const VALID = 10000, BROKEN = 2000, SEED = 6001
const SUBJECTS = { 'before C': 'c256272a8', 'after C': '8177d6f3b', 'after B': '9f4cf1b89' }
const ui = Object.fromEntries(await Promise.all(Object.entries(SUBJECTS).map(async ([k, r]) => [k, await frontend(`rev-${r}`)])))
const docs = Array.from({ length: VALID }, (_, i) => document(`${SEED}/${i}`)), texts = docs.map(render)
const go = await ask('main', texts.map((t) => ({ op: 'blocks', src: t.src })))
// Whole strings and comments from left to right. One pattern for a brace between two quotes would also match the text between two strings.
const special = (body) => (body.match(/"(?:[^"\\]|\\.)*"|#[^\n]*/gs) ?? []).some((part) => /[{}]/.test(part))
const find = (fe, src, b) => fe.mutations.findBlock(src, b.kind.toUpperCase(), b.kind === 'route' ? null : b.kind === 'signal' ? 'keyword' : 'system_prompt', b.name)

const summary = { documents: VALID, goAgreesWithGenerator: 0, blocks: 0, blocksWithSpecialBraces: 0, subjects: {} }, rows = []
texts.forEach((t, i) => {
  if (JSON.stringify(go[i].blocks.map((b) => [b.start, b.end])) === JSON.stringify(t.spans.map((b) => [b.start, b.end]))) summary.goAgreesWithGenerator++
})
for (const [label, fe] of Object.entries(ui)) {
  const s = summary.subjects[label] = { correct: 0, headerNotFound: 0, unclosed: 0, tooShort: 0, tooLong: 0, wrongStart: 0, plainBlocks: 0, plainCorrect: 0, documentsAllCorrect: 0 }
  texts.forEach((t, i) => {
    let good = true
    for (const b of t.spans.filter((x) => x.kind !== 'recipe')) {
      const got = find(fe, t.src, b), body = t.src.slice(b.start, b.end), hard = special(body)
      const end = got && got.start + got.body.trimEnd().length
      const result = !got ? (t.marks.oddNames.includes(b.name) || !headerSeen(t.src, b) ? 'headerNotFound' : 'unclosed') : got.start !== b.start ? 'wrongStart' : end === b.end ? 'correct' : end < b.end ? 'tooShort' : 'tooLong'
      s[result]++
      if (!hard) { s.plainBlocks++; if (result === 'correct') s.plainCorrect++ }
      if (result !== 'correct') { good = false; rows.push([label, i, b.kind, b.name, result, b.end, got ? end : null]) }
      if (label === 'before C') { summary.blocks++; if (hard) summary.blocksWithSpecialBraces++ }
    }
    if (good) s.documentsAllCorrect++
  })
}
/** Whether the name is spelled in a way the header pattern looks for: bare, or as JSON writes it. */
function headerSeen(src, b) {
  const head = src.slice(b.start, src.indexOf('{', b.start))
  return head.includes(` ${b.name} `) || head.includes(JSON.stringify(b.name))
}

// Malformed documents, apart: they have no correct span. What matters is that the scan ends, that nothing
// is thrown, and whether an edit is refused (null) or applied to a guess.
const rng = random(`${SEED}/broken`), kinds = [...Object.keys(INVALID), 'cut at a random place']
const broken = Array.from({ length: BROKEN }, (_, i) => {
  const t = render(document(`${SEED}/broken/${i}`)), kind = kinds[i % kinds.length]
  return { kind, t, src: INVALID[kind]?.(t.src) ?? t.src.slice(0, 1 + rng.int(t.src.length - 1)) }
})
const verdict = await parse('main', broken.map((b) => b.src))
summary.malformed = { documents: BROKEN, rejectedByGo: verdict.filter((v) => v.errors).length, subjects: {} }
for (const [label, fe] of Object.entries(ui)) {
  const s = summary.malformed.subjects[label] = { blocks: 0, refused: 0, spanGiven: 0, spanStillRight: 0, thrown: 0 }
  for (const { t, src } of broken) for (const b of t.spans.filter((x) => x.kind !== 'recipe')) {
    s.blocks++
    try {
      const got = find(fe, src, b)
      if (!got) s.refused++
      else { s.spanGiven++; if (got.start === b.start && got.start + got.body.trimEnd().length === b.end) s.spanStillRight++ }
    } catch { s.thrown++ }
  }
}
write('exp06', summary, { failures: rows })
