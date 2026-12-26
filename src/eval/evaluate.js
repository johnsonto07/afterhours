import { createAnalyser } from '../analysis/analyser.js'
import { createRoom } from '../energy.js'

export const LABELS = [
  { id: 'clean', name: 'Clean blend', intentional: false }, { id: 'rough', name: 'Rough blend', intentional: false },
  { id: 'cut', name: 'Intentional cut', intentional: true }, { id: 'breakdown', name: 'Intentional breakdown', intentional: true }
]
export const LEAD_IN = 14   // seconds of audio heard before the tagged part, so tempo has settled

// Turns tagged audio into the only thing a model may see: a 10 Hz window of measured features.
export function describeWindow(measurements, start, end) {
  const analyser = createAnalyser(), first = createRoom()
  const rows = [], legacy = []
  let bucket = null
  for (const m of measurements) {
    const o = analyser.update(m), old = first(m.t, m.dt, { rms: m.rms, bass: m.bass * 4 })
    if (m.t < start || m.t > end) continue
    bucket ??= { n: 0, regularity: 0, clutter: 0, confidence: 0, bass: 0, mid: 0, high: 0, uneven: 0, out: 0, silent: 0, energy: 0 }
    bucket.n++
    for (const k of ['regularity', 'clutter', 'confidence', 'bass', 'mid', 'high']) bucket[k] += o[k]
    bucket.uneven += o.pulse === 'uneven'; bucket.silent += o.silentFor > 0.18
    bucket.out += o.state === 'breakdown' || o.state === 'build' || o.state === 'pause' || o.state === 'silence'
    bucket.energy += old.energy
    if (bucket.n === 10) {
      const row = Object.fromEntries(Object.entries(bucket).filter(([k]) => k !== 'n' && k !== 'energy').map(([k, v]) => [k, Math.round(v * 100) / 1000]))
      rows.push(row); legacy.push(Math.round(bucket.energy * 100) / 1000); bucket = null
    }
  }
  return { version: 1, seconds: end - start, rows, legacy }
}

const mean = (rows, key) => rows.reduce((s, r) => s + r[key], 0) / (rows.length || 1)

// Models share one shape: train(examples) returns predict(window), and predict returns
// { verdict: 'rough' | 'fine' | 'uncertain', score: 0 to 1 }. See docs/model-interface.md.
export const BASELINES = [
  { id: 'v1', name: 'First version (energy only)', train: () => w => {
    if (w.legacy.length < 20) return { verdict: 'uncertain', score: 0.5 }
    const low = Math.min(...w.legacy)
    return { verdict: low < 0.55 ? 'rough' : 'fine', score: Math.min(1, Math.max(0, 1 - low)) }
  } },
  { id: 'v2', name: 'Current heuristic', train: () => w => {
    const heard = w.rows.filter(r => !r.out)
    if (w.rows.length < 20) return { verdict: 'uncertain', score: 0.5 }
    const uneven = heard.filter(r => r.uneven > 0.5).length / 10, score = Math.min(1, uneven / 4)
    if (uneven >= 1.5) return { verdict: 'rough', score }
    // Mostly without a kick, or never confident: there is nothing to judge.
    if (heard.length < 20) return { verdict: w.rows.length - heard.length > 15 ? 'fine' : 'uncertain', score }
    return { verdict: mean(heard, 'confidence') < 0.3 ? 'uncertain' : 'fine', score }
  } }
]

// Leaves out one track pair at a time, so no model is ever tested on tracks it trained on.
export function evaluate(examples, models = BASELINES) {
  const pairs = [...new Set(examples.map(e => e.pair))]
  return models.map(model => {
    const results = pairs.flatMap(pair => {
      const predict = model.train(examples.filter(e => e.pair !== pair))
      return examples.filter(e => e.pair === pair).map(e => ({ id: e.id, pair, label: e.label, ...predict(e.window) }))
    })
    const count = (labels, verdict) => { const of = results.filter(r => labels.includes(r.label)); return { n: of.filter(r => r.verdict === verdict).length, of: of.length } }
    return { id: model.id, name: model.name, results, missedRough: count(['rough'], 'fine'), falseOnClean: count(['clean'], 'rough'), falseOnIntentional: count(['cut', 'breakdown'], 'rough'), uncertain: count(LABELS.map(l => l.id), 'uncertain') }
  })
}

export function readiness(examples) {
  const pairs = [...new Set(examples.map(e => e.pair))], has = (p, l) => examples.some(e => e.pair === p && e.label === l)
  const matched = pairs.filter(p => has(p, 'clean') && has(p, 'rough')).length, intentional = examples.filter(e => e.label === 'cut' || e.label === 'breakdown').length
  return { pairs: pairs.length, matched, intentional, enough: matched >= 10 && intentional >= 10 }
}
export const report = r => `${r.name}: missed ${r.missedRough.n} of ${r.missedRough.of} rough, false alarms on ${r.falseOnClean.n} of ${r.falseOnClean.of} clean and ${r.falseOnIntentional.n} of ${r.falseOnIntentional.of} intentional, uncertain on ${r.uncertain.n} of ${r.uncertain.of}`
