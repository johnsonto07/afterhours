import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAnalyser } from '../src/analysis/analyser.js'
import { measureBuffer } from '../src/audio/features.js'
import { measurements, sequence, synthesize } from './helpers/signal.js'

const run = (list, analyser = createAnalyser()) => {
  const all = []
  for (const m of list) all.push(analyser.update(m))
  return { all, last: all.at(-1), events: all.flatMap(o => o.events), at: t => all.find(o => o.t >= t) }
}
const types = r => r.events.map(e => e.type)

for (const bpm of [100, 124, 140]) {
  test(`${bpm} BPM is within 2 BPM after 12 s`, () => {
    const { last } = run(measurements({ seconds: 12, bpm }))
    assert.ok(Math.abs(last.bpm - bpm) < 2, `got ${last.bpm}`)
    assert.equal(last.pulse, 'steady')
  })
  test(`${bpm} BPM from audio samples, with a bassline`, () => {
    const r = run(measureBuffer(synthesize({ seconds: 12, bpm, bassline: true }), 44100))
    assert.ok(Math.abs(r.last.bpm - bpm) < 2, `got ${r.last.bpm}`)
    assert.ok(r.all.every(o => o.pulse !== 'uneven'), 'a clean bassline must not read as uneven')
  })
}

test('alternating drift is reported as uneven and hides the tempo', () => {
  const r = run(sequence({ seconds: 14 }, { seconds: 10, intervals: [0.66, 0.34] }))
  assert.equal(r.last.pulse, 'uneven')
  assert.equal(r.last.bpm, null)
  assert.ok(types(r).includes('uneven'))
})

test('two clashing kick patterns are less regular than one', () => {
  const clean = run(measureBuffer(synthesize({ seconds: 14 }), 44100)).last
  const clash = run(measureBuffer(synthesize({ seconds: 14, second: { bpm: 127, offset: 0.13 } }), 44100))
  assert.ok(clean.regularity > 0.75, `clean ${clean.regularity}`)
  const lows = clash.all.slice(600).filter(o => o.regularity < 0.5).length / (clash.all.length - 600)
  assert.ok(lows > 0.3, `low share ${lows}`)
})

test('silence clears the tempo, and too little evidence is not called uneven', () => {
  const r = run(sequence({ seconds: 12 }, { seconds: 6, silent: true }))
  assert.equal(r.last.state, 'silence')
  assert.equal(r.last.bpm, null)
  assert.equal(r.last.phase, null)
  assert.ok(!types(r).includes('uneven'))
})

test('breakdown, build and drop are found in order', () => {
  const r = run(sequence({ seconds: 16 }, { seconds: 12, bass: 0, rise: 0.12 }, { seconds: 8 }))
  const order = types(r).filter(x => ['breakdown', 'build', 'drop'].includes(x))
  assert.deepEqual(order, ['breakdown', 'build', 'drop'])
  const drop = r.events.find(e => e.type === 'drop')
  assert.ok(drop.t > 28 && drop.t < 30, `drop at ${drop.t}`)
  assert.ok(!types(r).includes('uneven'))
})

test('a one-second pause is not silence', () => {
  const r = run(sequence({ seconds: 14 }, { seconds: 1, silent: true }, { seconds: 8 }))
  assert.ok(!types(r).includes('silence'))
  assert.ok(r.all.some(o => o.state === 'pause'))
  assert.ok(Math.abs(r.last.bpm - 124) < 2)
})

test('input gain does not change the musical reading', () => {
  const loud = run(measurements({ seconds: 14, gain: 1 })).last
  const quiet = run(measurements({ seconds: 14, gain: 0.05 })).last
  assert.ok(Math.abs(loud.regularity - quiet.regularity) < 0.02)
  const cut = run(sequence({ seconds: 14 }, { seconds: 14, gain: 0.3 }, { seconds: 10, gain: 1 }))
  assert.equal(cut.last.pulse, 'steady')
  assert.ok(!types(cut).some(x => ['breakdown', 'silence', 'uneven'].includes(x)), types(cut).join())
})

test('recovers after drift', () => {
  const r = run(sequence({ seconds: 12 }, { seconds: 8, intervals: [0.66, 0.34] }, { seconds: 12 }))
  assert.equal(r.last.pulse, 'steady')
  assert.ok(Math.abs(r.last.bpm - 124) < 2)
})

test('a seek leaves no stale pulse', () => {
  const analyser = createAnalyser()
  run(measurements({ seconds: 12 }), analyser)
  analyser.reset()
  const first = analyser.update({ t: 12.01, dt: 0.01, rms: 0.1, peak: 0.2, bass: 0.01, mid: 0.07, high: 0.02, clipped: 0 })
  assert.equal(first.bpm, null)
  assert.equal(first.phase, null)
  assert.equal(first.confidence, 0)
})

test('steady noise never produces a confident tempo', () => {
  let seed = 3
  const r = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const samples = Float32Array.from({ length: 44100 * 14 }, () => (r() - 0.5) * 0.1)
  const { all } = run(measureBuffer(samples, 44100))
  assert.ok(all.every(o => o.bpm === null))
})

test('blocks of any size give the same measurements', async () => {
  const { createExtractor } = await import('../src/audio/features.js')
  const audio = synthesize({ seconds: 2 }), whole = measureBuffer(audio, 44100), parts = []
  const push = createExtractor(44100, m => parts.push(m))
  for (let i = 0; i < audio.length; i += 128) push(audio.subarray(i, i + 128), i / 44100)
  assert.equal(parts.length, whole.length)
  parts.forEach((m, i) => { assert.ok(Math.abs(m.t - whole[i].t) < 1e-9); assert.equal(m.bass, whole[i].bass) })
})
