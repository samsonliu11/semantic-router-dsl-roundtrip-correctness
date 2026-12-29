// Shrinks a failing document while it keeps failing in the same way: greedy delta debugging on the
// document tree instead of on its characters, so that every candidate is still a valid document.
import { render } from './generate.mjs'

const clone = (doc) => structuredClone(doc)

function* candidates(doc) {
  const lists = [(d) => d.blocks]
  doc.blocks.forEach((b, i) => { if (b.blocks) lists.push((d) => d.blocks[i].blocks) })
  for (const list of lists) {
    for (let i = 0; i < list(doc).length; i++) {
      const drop = clone(doc); list(drop).splice(i, 1); yield drop
      const block = list(doc)[i]
      for (const key of ['description', 'when', 'algorithm', 'unknown'])
        if (block[key] !== undefined) { const d = clone(doc); delete list(d)[i][key]; yield d }
      for (const key of ['plugins', 'kept', 'refs'])
        for (let j = 0; j < (block[key]?.length ?? 0); j++) { const d = clone(doc); list(d)[i][key].splice(j, 1); yield d }
      for (let j = 0; j < (block.refs?.length ?? 0); j++)
        for (const [key, value] of Object.entries(block.refs[j])) {
          if (key !== 'model') { const d = clone(doc); delete list(d)[i].refs[j][key]; yield d }
          if (typeof value === 'string') for (const shorter of shorten(value)) { const d = clone(doc); list(d)[i].refs[j][key] = shorter; yield d }
        }
      if (block.fields) for (const [key, value] of Object.entries(block.fields)) {
        if (Array.isArray(value)) for (let j = 0; j < value.length; j++) {
          if (value.length > 1) { const d = clone(doc); list(d)[i].fields[key].splice(j, 1); yield d }
          if (typeof value[j] === 'string') for (const s of shorten(value[j])) { const d = clone(doc); list(d)[i].fields[key][j] = s; yield d }
        }
        else if (typeof value === 'string') for (const s of shorten(value)) { const d = clone(doc); list(d)[i].fields[key] = s; yield d }
      }
    }
  }
}

function* shorten(value) {
  const chars = Array.from(value)
  if (chars.length < 2) return
  yield chars.slice(0, chars.length >> 1).join('')
  yield chars.slice(chars.length >> 1).join('')
  if (chars.length < 14) for (let i = 0; i < chars.length; i++) yield chars.filter((_, j) => j !== i).join('')
}

/**
 * @param failing takes a list of documents and resolves to a list of booleans
 * @returns the smallest document found, by the length of its text
 */
export async function reduce(doc, failing, styles = 12) {
  let best = doc, size = render(doc).src.length
  for (let round = 0; round < 60; round++) {
    const tries = []
    for (const c of candidates(best)) for (let s = 0; s < styles; s++) tries.push({ ...c, style: s === 0 ? c.style : round * 1000 + s })
    const smaller = tries.map((d) => [d, render(d).src.length]).filter(([, n]) => n < size)
    const verdicts = await failing(smaller.map(([d]) => d))
    const hit = smaller.filter((_, i) => verdicts[i]).sort((a, b) => a[1] - b[1])[0]
    if (!hit) return best
    ;[best, size] = hit
  }
  return best
}
