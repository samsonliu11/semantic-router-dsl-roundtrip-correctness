import assert from 'node:assert/strict'
import { test } from 'node:test'
import { document, literal, render, routes, text } from '../algorithms/generate.mjs'
import { emptyCount, outcome, project, tally } from '../algorithms/metrics.mjs'
import { random } from '../algorithms/prng.mjs'
import { fullGrid, historicalCompatibility, historicalMatrix, historicalValues } from '../experiments/grid.mjs'

test('the generator is a function of its seed', () => {
  assert.equal(render(document(7)).src, render(document(7)).src)
  assert.notEqual(render(document(7)).src, render(document(8)).src)
})

test('every block that the generator marks ends at its own closing brace', () => {
  for (let seed = 0; seed < 300; seed++) {
    const { src, spans } = render(document(seed))
    assert.ok(spans.length > 0)
    for (const b of spans) assert.equal(src[b.end - 1], '}', `document ${seed}, ${b.kind} ${b.name}`)
  }
})

test('JSON literals read back as the value', () => {
  const rng = random(1)
  for (let i = 0; i < 2000; i++) { const v = text(rng); assert.equal(JSON.parse(literal(v, 'json')), v) }
})

test('the historical grids have the published sizes', () => {
  assert.deepEqual([historicalMatrix().length, historicalCompatibility().length, historicalValues().length, fullGrid().length], [3240, 243, 5451, 19440])
})

test('an explicit false is populated, a zero and an empty string are not', () => {
  assert.deepEqual(project({ model: 'm', reasoning: false, rung: 0, effort: '', weight: 0.5 }), { model: 'm', reasoning: false, weight: 0.5 })
})

test('outcomes partition the expected values', () => {
  const want = [[{ model: 'a', rung: 2, effort: 'high', reasoning: false }, { model: 'b' }]]
  const got = [[{ model: 'a', effort: 'low', reasoning: false, lora: 'x' }]]
  const n = tally(emptyCount(), outcome(want, got), false)
  assert.deepEqual([n.expected, n.kept, n.lost, n.altered, n.unreadable, n.added], [5, 2, 2, 1, 0, 1])
  const none = tally(emptyCount(), outcome(want, null), true)
  assert.deepEqual([none.expected, none.unreadable, none.rejected], [5, 5, 1])
  assert.equal(routes(document(3)).length > 0, true)
})
