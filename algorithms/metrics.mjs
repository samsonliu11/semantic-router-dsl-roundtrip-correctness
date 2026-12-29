// What counts as preserved. Every rate in the report is a quotient of the counts made here.

/** Attributes of a model reference that the Go AST represents, in its JSON spelling. */
export const ATTRIBUTES = [
  'reasoning', 'effort', 'mode', 'reasoningDescription', 'lora', 'paramSize', 'weight', 'rung',
]

// The Go types cannot tell a zero number or an empty string from an unset one, so neither counts as
// populated. An explicit `reasoning = false` does: the Go field is a pointer.
const populated = (value) => value !== undefined && value !== null && value !== '' && value !== 0

/** A model reference reduced to what the Go AST can represent. */
export function project(ref) {
  const out = { model: ref.model }
  for (const key of ATTRIBUTES) if (populated(ref[key])) out[key] = ref[key]
  return out
}

export const emptyCount = () => ({
  tested: 0, rejected: 0, expected: 0, kept: 0, lost: 0, altered: 0, unreadable: 0, added: 0,
  byAttribute: Object.fromEntries(
    ['model', ...ATTRIBUTES].map((k) => [k, { expected: 0, kept: 0, lost: 0, altered: 0, unreadable: 0 }]),
  ),
})

/**
 * Outcome of one document. `expected` and `got` are lists of model reference lists, one per route;
 * `got` is null when the parser rejects the document. The four outcomes kept, lost, altered and
 * unreadable partition the expected attributes; `added` counts attributes that appear from nowhere.
 */
export function outcome(expected, got) {
  const rows = [] // [attribute, 'kept' | 'lost' | 'altered' | 'unreadable' | 'added']
  expected.forEach((refs, r) => {
    const after = got?.[r]
    refs.forEach((ref, m) => {
      const want = project(ref)
      const have = after?.[m] ? project(after[m]) : null
      for (const key of ['model', ...ATTRIBUTES]) {
        if (want[key] === undefined) {
          if (have?.[key] !== undefined) rows.push([key, 'added'])
        } else if (!got) rows.push([key, 'unreadable'])
        else if (have?.[key] === undefined) rows.push([key, 'lost'])
        else rows.push([key, have[key] === want[key] ? 'kept' : 'altered'])
      }
    })
    if (got) for (const extra of (after ?? []).slice(refs.length)) rows.push(['model', 'added', extra.model])
  })
  return rows
}

export function tally(count, rows, rejected) {
  count.tested++
  if (rejected) count.rejected++
  for (const [key, result] of rows) {
    if (result === 'added') { count.added++; continue }
    count.expected++
    count[result]++
    count.byAttribute[key].expected++
    count.byAttribute[key][result]++
  }
  return count
}

export const intact = (rows) => rows.every(([, result]) => result === 'kept')
