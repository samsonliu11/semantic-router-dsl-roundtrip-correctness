// The populations of EXP-04 and the historical strings of EXP-05.
import { T } from '../algorithms/generate.mjs'

/** The matrix of the #10250 work: seven attributes, then every third case as a three-model route. */
export function historicalMatrix() {
  const singles = []
  for (const mode of [undefined, 'enabled', T]) for (const reasoning of [undefined, false, true])
    for (const effort of [undefined, 'high', T]) for (const lora of [undefined, 'adapter', T])
      for (const paramSize of [undefined, '8b', T]) for (const weight of [undefined, 0, 0.5, 1e-7, 1e21])
        for (const reasoningFamily of [undefined, 'qwen3'])
          singles.push({ model: 'm', mode, reasoning, effort, lora, paramSize, weight, reasoningFamily })
  return withTriples(singles)
}

const withTriples = (singles) => {
  const cases = singles.map((m) => [m])
  for (let i = 0; i + 2 < singles.length; i += 3)
    cases.push([singles[i], { ...singles[singles.length - 1 - i], model: T }, { model: 'plain' }])
  return cases
}

/** The compatibility check of #9178 after it took in #10250. */
export function historicalCompatibility() {
  const cases = []
  for (const reasoning of [undefined, false, true]) for (const reasoningDescription of [undefined, 'Fast.', T])
    for (const rung of [undefined, 1, 7]) for (const weight of [undefined, 0.5, 1e-7]) for (const mode of [undefined, 'enabled', T])
      cases.push([{ model: 'm', reasoning, reasoningDescription, rung, weight, mode }, { model: T, lora: T, effort: 'high', paramSize: '8b', rung: 2 }])
  return cases
}

/** All eight optional attributes of the AST at once. */
export function fullGrid() {
  const singles = []
  for (const mode of [undefined, 'enabled', T]) for (const reasoning of [undefined, false, true])
    for (const effort of [undefined, 'high', T]) for (const reasoningDescription of [undefined, 'Fast.', T])
      for (const lora of [undefined, 'adapter', T]) for (const paramSize of [undefined, '8b', T])
        for (const weight of [undefined, 0, 0.5, 1e-7, 1e21]) for (const rung of [undefined, 0, 1, 7])
          singles.push({ model: 'm', mode, reasoning, effort, reasoningDescription, lora, paramSize, weight, rung })
  return withTriples(singles)
}

/** The values of the #10250 work: short strings over eight characters, every code point below 0x180, and specials. */
export function historicalValues() {
  const alphabet = ['a', 'n', 'u', '0', '\\', '"', '\n', ' ']
  let level = ['']
  const values = []
  for (let i = 0; i < 4; i++) { level = level.flatMap((p) => alphabet.map((c) => p + c)); values.push(...level) }
  for (let c = 0; c < 0x180; c++) values.push(String.fromCharCode(c), `a${String.fromCharCode(c)}\\b`)
  values.push('\u2028', '\u2029', '\ufeff', '\ufffd', '优先 🚀', 'C:\\new\\table', '\\x41', '\\u0041', '\\101', "it's", '\\d+', '\\"', '\\\\')
  return [...new Set(values)]
}
