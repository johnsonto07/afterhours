import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BASELINES, describeWindow, evaluate, readiness } from '../src/eval/evaluate.js'
import { measureBuffer } from '../src/audio/features.js'
import { sequence, synthesize } from './helpers/signal.js'

const audio = options => describeWindow(measureBuffer(synthesize({ seconds: 26, ...options }), 44100), 14, 26)
const synthetic = (pair, bpm) => [
  { id: pair + 1, pair, label: 'clean', window: audio({ bpm }) },
  { id: pair + 2, pair, label: 'rough', window: audio({ bpm, second: { bpm: bpm * 1.03, offset: 0.17 } }) },
  { id: pair + 3, pair, label: 'breakdown', window: describeWindow(sequence({ seconds: 16, bpm }, { seconds: 10, bpm, bass: 0 }), 14, 26) },
  { id: pair + 4, pair, label: 'cut', window: describeWindow(sequence({ seconds: 16, bpm }, { seconds: 1.5, bpm, silent: true }, { seconds: 9, bpm }), 14, 26) }
]
const examples = [...synthetic('a', 122), ...synthetic('b', 126), ...synthetic('c', 130)]

test('a model never trains on the pair it is tested on', () => {
  const spy = { id: 's', name: 's', train: seen => { const pairs = new Set(seen.map(e => e.pair)); return w => { const mine = examples.find(e => e.window === w); assert.ok(!pairs.has(mine.pair)); return { verdict: 'uncertain', score: 0.5 } } } }
  const [r] = evaluate(examples, [spy])
  assert.equal(r.results.length, examples.length)
  assert.deepEqual(r.uncertain, { n: 12, of: 12 })
})

test('synthetic signals: rough blends are caught and intentional ones are left alone', () => {
  const v2 = evaluate(examples, BASELINES).find(r => r.id === 'v2')
  assert.equal(v2.missedRough.n, 0, JSON.stringify(v2.results.map(r => [r.id, r.verdict, r.score])))
  assert.equal(v2.falseOnClean.n, 0)
  assert.equal(v2.falseOnIntentional.n, 0)
})

test('small collections are reported as not enough', () => assert.equal(readiness(examples).enough, false))
