// Router configurations as JSON, which is also YAML, so that no YAML writer takes part.
import { hardText } from './generate.mjs'

const YAML_KEYS = {
  model: 'model', reasoning: 'use_reasoning', effort: 'reasoning_effort', mode: 'reasoning_mode',
  reasoningDescription: 'reasoning_description', lora: 'lora_name', weight: 'weight', rung: 'rung',
}

/** A model reference in the configuration's own keys. param_size belongs to the model, not to it. */
export const yamlRef = (ref) => Object.fromEntries(Object.keys(YAML_KEYS).filter((k) => ref[k] !== undefined).map((k) => [YAML_KEYS[k], ref[k]]))

// YAML allows fewer raw characters than JSON; escapes are equal in both.
const yamlSafe = (json) => json.replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

// The loader accepts a reasoning_mode only for a model with a reasoning family, an adapter only when the
// model declares it, and an effort only with reasoning on. Models named family-* have a family.
const FAMILY = {
  type: 'reasoning_effort', parameter: 'reasoning.effort', activation_parameter: 'enable_thinking',
  levels: ['none', 'low', 'medium', 'high'], default: 'medium', disabled: 'none', modes: ['enabled', 'disabled'], default_mode: 'enabled',
}
export const CONTROLS = {
  family: [{}, { mode: 'disabled' }, { reasoning: false }, { reasoning: false, mode: 'disabled' }, { reasoning: true },
    { reasoning: true, mode: 'enabled' }, { reasoning: true, effort: 'high' }, { reasoning: true, mode: 'enabled', effort: 'high' }],
  plain: [undefined, false, true].flatMap((reasoning) => [undefined, 'high'].map((effort) => ({ reasoning, effort }))),
}
const LORAS = ['adapter', 'team/adapter v2']

export function routerConfig(decisions, paramSizes = {}) {
  const names = [...new Set(decisions.flatMap((d) => [...(d.modelRefs ?? []), ...(d.candidateIterations ?? []).flatMap((i) => i.models)]).map((r) => r.model))]
  return yamlSafe(JSON.stringify({
    version: 'v0.5',
    providers: {
      defaults: { model: names[0] },
      models: names.map((name) => ({ name, ...(paramSizes[name] ? { param_size: paramSizes[name] } : {}), ...(name.startsWith('family-') ? { reasoning: FAMILY } : {}),
        loras: LORAS.map((lora) => ({ name: lora })), backend_refs: [{ name: `backend-${names.indexOf(name)}`, endpoint: '127.0.0.1:8000', protocol: 'http' }] })),
    },
    recipes: [{ name: 'default', decisions }],
    entrypoints: [{ model_names: ['vllm-sr/auto'], recipe: 'default', default: true }],
  }))
}

export const iteration = (models) => ({ variable: 'candidate', source: 'models', models: models.map(yamlRef), outputs: [{ type: 'model', value: 'candidate' }] })

const words = ['Prefer fast, direct answers.', '适合数学推理', 'Long context; slower', 'Use for "hard" SQL', '繁體中文說明']
const PARAM = { 'family-a': '8b', 'model-b': '', 'org/model-c': '70B (MoE)' }

/** A random valid configuration of one to four decisions, with the references it holds. */
export function randomConfig(rng) {
  const expected = []
  const decisions = Array.from({ length: 1 + rng.int(4) }, (_, d) => {
    const ladder = rng.chance(0.4)
    const refs = Array.from({ length: ladder ? 2 + rng.int(2) : 1 + rng.int(3) }, (_, m) => {
      const model = Object.keys(PARAM)[m]
      const ref = { model, ...rng.pick(model.startsWith('family-') ? CONTROLS.family : CONTROLS.plain) }
      if (rng.chance(0.5)) ref.reasoningDescription = rng.chance(0.5) ? rng.pick(words) : `a${hardText(rng)}z`
      if (rng.chance(0.3)) ref.lora = rng.pick(LORAS)
      if (rng.chance(0.5)) ref.weight = rng.pick([1, 0.5, 100, 1e-7, 0.1 + 0.2])
      if (ladder && m) ref.rung = m
      return ref
    })
    expected.push(refs.map((r) => ({ ...r, paramSize: PARAM[r.model] })))
    const decision = { name: `decision-${d}`, priority: 10 + d, modelRefs: refs.map(yamlRef) }
    if (rng.chance(0.5)) decision.description = `a${hardText(rng)}z`
    if (ladder) decision.retention = { move: 'up' }
    else if (rng.chance(0.5)) decision.plugins = [{ type: 'system_prompt', configuration: { system_prompt: `a${hardText(rng)}z`, mode: 'replace' } }]
    return decision
  })
  return { src: routerConfig(decisions, PARAM), expected }
}
