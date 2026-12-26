import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAnalyser } from '../src/analysis/analyser.js'
import { createCrowd, STEP } from '../src/sim/crowd.js'
import { VENUES, venueById } from '../src/venues.js'
import { sequence } from './helpers/signal.js'

const drift = { intervals: [0.66, 0.34] }
function play(parts, { venue = 'warehouse', seed = 73 } = {}) {
  const analyser = createAnalyser(), crowd = createCrowd({ venue: venueById(venue), seed })
  const trace = []
  let clock = 0
  for (const m of sequence(...parts)) {
    const o = analyser.update(m)
    pending.push(...o.events); kicked ||= o.kick
    while (clock + STEP <= m.t) {
      clock += STEP
      const r = crowd.step({ ...o, events: pending.splice(0), kick: kicked })
      kicked = false
      trace.push({ t: clock, energy: r.energy, trust: r.trust, anticipation: r.anticipation, release: r.release, bounce: r.pose.reduce((s, v, i) => i % 10 === 0 ? s + v : s, 0) / r.count, states: r.states })
    }
  }
  return { crowd, trace, at: t => trace.find(x => x.t >= t) ?? trace.at(-1) }
}
const pending = []
let kicked = false

test('the same seed and sequence repeat exactly; another seed does not', () => {
  const parts = [{ seconds: 15 }, { seconds: 8, ...drift }, { seconds: 5 }]
  const a = play(parts), b = play(parts), c = play(parts, { seed: 9 })
  assert.deepEqual(a.trace, b.trace)
  assert.notDeepEqual(a.trace, c.trace)
})

test('a steady set warms every room, and loudness alone does not', () => {
  for (const v of VENUES) {
    const { at } = play([{ seconds: 40 }], { venue: v.id })
    assert.ok(at(40).energy > 0.62, `${v.id} ${at(40).energy}`)
  }
  const loud = play([{ seconds: 40, gain: 2.5 }]).at(40).energy, soft = play([{ seconds: 40, gain: 0.1 }]).at(40).energy
  assert.ok(Math.abs(loud - soft) < 0.02)
  assert.ok(play([{ seconds: 40, bass: 0, gain: 3 }]).at(40).energy < 0.5)
})

test('a short disruption is partly forgiven, a long one is not, and recovery is gradual', () => {
  const short = play([{ seconds: 40 }, { seconds: 5, ...drift }, { seconds: 25 }])
  const long = play([{ seconds: 40 }, { seconds: 35, ...drift }, { seconds: 40 }])
  const before = short.at(40).energy
  assert.ok(short.at(45).energy > before * 0.7, `${short.at(45).energy} of ${before}`)
  assert.ok(long.at(75).energy < before * 0.5, `${long.at(75).energy}`)
  assert.ok(long.at(75).trust < short.at(45).trust - 0.15)
  const back = long.at(83).energy
  assert.ok(back < before * 0.8 && back > long.at(75).energy, `8 s after: ${back}`)
  assert.ok(long.at(115).energy > back)
  assert.ok(long.at(75).states.dance > 0, 'some people keep dancing')
})

test('a build raises attention while bodies slow, and the drop releases it', () => {
  const r = play([{ seconds: 30 }, { seconds: 12, bass: 0, rise: 0.12 }, { seconds: 10 }])
  assert.ok(r.at(41.5).anticipation > 0.7)
  assert.ok(r.at(41.5).bounce < r.at(29).bounce, 'less movement')
  assert.ok(r.at(41.5).energy > 0.4, 'engagement survives the breakdown')
  const after = r.trace.filter(x => x.t > 42.5 && x.t < 47)
  assert.ok(Math.max(...after.map(x => x.release)) > 0.6)
  assert.ok(Math.max(...after.map(x => x.states.jump)) > r.at(29).states.jump + 5)
  assert.ok(after.at(-1).energy > r.at(41.5).energy)
})

test('reactions travel backward', () => {
  const { crowd } = play([{ seconds: 1 }])
  const near = crowd.room.agents.filter(a => a.home.distance < 4), far = crowd.room.agents.filter(a => a.home.distance > 10)
  const mean = list => list.reduce((s, a) => s + a.delay, 0) / list.length
  assert.ok(mean(far) > mean(near) + 0.4)
  assert.ok(new Set(near.map(a => a.delay.toFixed(3))).size > near.length * 0.8)
})

test('silence drains slowly and exits stay orderly', () => {
  const r = play([{ seconds: 40 }, { seconds: 100, silent: true }])
  assert.ok(r.at(44).energy > 0.3)
  assert.ok(r.at(75).energy < 0.15)
  assert.ok(r.trace.every(x => x.states.leave + x.states.return <= Math.ceil(r.crowd.room.count * 0.08)))
  assert.ok(r.at(140).states.away > 0)
  assert.ok(r.at(140).states.away <= r.crowd.room.count * 0.45)
})

test('long energetic sets tire people without emptying the floor', () => {
  const r = play([{ seconds: 240 }])
  assert.ok(r.trace.some(x => x.states.rest > 0))
  assert.ok(r.at(239).energy > 0.55)
})

test('nobody starts on top of anyone else', () => {
  for (const v of VENUES) {
    const { agents } = createCrowd({ venue: v }).room
    for (const a of agents) for (const b of agents) if (a.id < b.id) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.45, v.id)
  }
})
