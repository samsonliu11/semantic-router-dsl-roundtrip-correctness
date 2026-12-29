// Writes the generated inputs of the experiments to datasets/, or checks them. Needs Node only.
// Usage: datasets.mjs [--check]. The large corpora are recorded by a digest, because their seeds regenerate them.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'
import { randomConfig } from '../algorithms/config.mjs'
import { document, render } from '../algorithms/generate.mjs'
import { random } from '../algorithms/prng.mjs'
import { PER_SEED, SEEDS, make } from '../experiments/corpus11.mjs'
import { fullGrid, historicalCompatibility, historicalMatrix, historicalValues } from '../experiments/grid.mjs'

const root = new URL('../datasets/', import.meta.url), check = process.argv.includes('--check')
const texts = (seed, n) => Array.from({ length: n }, (_, i) => render(document(`${seed}/${i}`)).src)
const lines = (rows) => rows.map((r) => JSON.stringify(r) + '\n').join('')
const corpora = [
  ['EXP-03', 3001, 300, (n) => texts(3001, n)],
  ['EXP-04 full grid', '', 19440, fullGrid],
  ['EXP-06 valid', 6001, 10000, (n) => texts(6001, n)],
  ['EXP-08', 8001, 5000, (n) => texts(8001, n)],
  ['EXP-09 Builder', 9001, 200, (n) => texts(9001, n)],
  ...SEEDS.map((s) => ['EXP-11', s, PER_SEED, (n) => Array.from({ length: n }, (_, i) => make(s, i).src)]),
  ['EXP-14', 14001, 2000, (n) => Array.from({ length: n }, (_, i) => randomConfig(random(`14001/${i}`)))],
]
if (process.argv[2] === '--digest') { // one corpus, in a process of its own
  const [, , n, rows] = corpora[process.argv[3]], made = rows(n)
  if (made.length !== n) throw new Error(`${made.length} items instead of ${n}`)
  console.log(createHash('sha256').update(lines(made)).digest('hex'))
  process.exit()
}
const digests = [], queue = corpora.map((_, i) => i).sort((a, b) => corpora[b][2] - corpora[a][2])
await Promise.all(Array.from({ length: Number(process.env.JOBS ?? 4) }, async () => {
  for (let i; (i = queue.shift()) !== undefined;)
    digests[i] = (await promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), '--digest', i])).stdout.trim()
}))
const table = 'experiment,seed,items,sha256\n' + corpora.map(([e, seed, n], i) => `${e},${seed},${n},${digests[i]}\n`).join('')
const files = {
  'historical/matrix.jsonl.gz': historicalMatrix(),
  'historical/compatibility.jsonl.gz': historicalCompatibility(),
  'historical/strings.jsonl.gz': historicalValues(),
  'synthetic/documents-3001.jsonl.gz': texts(3001, 300),
  'synthetic/configurations-14001.jsonl.gz': Array.from({ length: 200 }, (_, i) => randomConfig(random(`14001/${i}`))),
}
let bad = 0
for (const [name, rows] of Object.entries(files)) {
  if (check) { if (gunzipSync(readFileSync(new URL(name, root))).toString() !== lines(rows)) { bad++; console.error(`${name} differs`) } continue }
  mkdirSync(new URL('.', new URL(name, root)), { recursive: true })
  writeFileSync(new URL(name, root), gzipSync(lines(rows), { level: 9 }))
}
const file = new URL('synthetic/corpora.csv', root)
if (!check) writeFileSync(file, table)
else if (readFileSync(file, 'utf8') !== table) { bad++; console.error('synthetic/corpora.csv differs') }
if (bad) process.exit(1)
console.log(`${Object.keys(files).length} files and ${corpora.length} corpora ${check ? 'match the generators' : 'written'}`)
