// The documents of EXP-11, named by seed and index.
import { BOUNDARY, INVALID, document, render } from '../algorithms/generate.mjs'

export const SEEDS = [11001, 11002, 11003, 11004, 11005]
export const PER_SEED = Number(process.env.CASES ?? 20000)

/** 80% valid, 15% boundary and 5% invalid documents, decided by the index alone. */
export function make(seed, i) {
  const doc = document(`${seed}/${i}`), kind = i % 20 < 16 ? 'valid' : i % 20 < 19 ? 'boundary' : 'invalid'
  if (kind === 'valid') return { i, kind, feature: '', doc, ...render(doc) }
  const list = kind === 'boundary' ? BOUNDARY : INVALID, names = Object.keys(list), feature = names[Math.floor(i / 20) % names.length]
  if (kind === 'boundary') { BOUNDARY[feature](doc); return { i, kind, feature, doc, ...render(doc) } }
  const { src, marks } = render(doc)
  return { i, kind, feature, doc, marks, src: INVALID[feature](src) }
}

/** The property of the input that explains a failure of this route's edit. It never looks at a result. */
export function cause({ marks, feature }, target) {
  if (target.recipe && marks.recipeHeaderComment) return 'comment after the recipe header'
  if (marks.oddNames.includes(target.name) || (target.recipe && marks.oddNames.includes(target.recipe))) return 'name spelled with other escapes'
  if (target.recipe && marks.crlfInRecipe) return 'CRLF inside a string of the recipe'
  return feature
}
