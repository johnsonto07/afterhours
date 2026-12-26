import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../src/session/session.js'
import { createGoals, GIGS, EXERCISES } from '../src/session/goals.js'
import { settleGig, loadCareer, saveCareer, resetCareer, isUnlocked } from '../src/session/career.js'
import { review } from '../src/session/coaching.js'
import { createStore } from '../src/session/store.js'
import { venueById } from '../src/venues.js'
import { sequence } from './helpers/signal.js'

function fakeInput(kind = 'file') {
  let t = 0
  return { kind, label: 'x', closed: 0, now: () => t, close() { this.closed++ }, media: kind === 'file' ? { time: 0, duration: 600 } : null, set t(v) { t = v } }
}
function play(input, session, list) { for (const m of list) { input.t = m.t; input.onMeasure(m) } }

test('30 and 60 FPS rendering of the same input give the same session', () => {
  const list = sequence({ seconds: 20 }, { seconds: 8, intervals: [0.66, 0.34] })
  const results = [30, 60].map(fps => {
    const input = fakeInput(), session = createSession({ input, venue: venueById('warehouse') })
    let nextFrame = 0, frames = 0
    for (const m of list) {
      input.t = m.t; input.onMeasure(m)
      while (m.t >= nextFrame) { session.alpha(); session.room.energy; frames++; nextFrame += 1 / fps }
    }
    return { frames, samples: session.samples, events: session.events }
  })
  assert.ok(results[1].frames > results[0].frames * 1.9)
  assert.deepEqual(results[0].samples, results[1].samples)
  assert.deepEqual(results[0].events, results[1].events)
})

test('replacing an input closes the old one and stops listening to it', () => {
  const first = fakeInput(), session = createSession({ input: first, venue: venueById('house') })
  const second = fakeInput()
  session.attach(second)
  play(first, session, sequence({ seconds: 5 }))
  assert.equal(session.elapsed, 0)
  assert.equal(first.closed, 1)
  play(second, session, sequence({ seconds: 5 }))
  assert.ok(Math.abs(session.elapsed - 5) < 0.02, 'each measurement counted once')
})

test('nothing accrues while the input is failing', () => {
  const input = fakeInput('live'), session = createSession({ input, venue: venueById('house'), mode: 'career', gig: GIGS[0] })
  play(input, session, sequence({ seconds: 10 }))
  const { elapsed } = session, progress = session.goals[0].progress
  session.hold()
  play(input, session, sequence({ seconds: 10 }))
  assert.equal(session.elapsed, elapsed)
  assert.equal(session.goals[0].progress, progress)
})

test('a seek clears the pulse and restarts continuous goals', () => {
  const input = fakeInput(), session = createSession({ input, venue: venueById('house'), mode: 'practice', exercise: EXERCISES[1] })
  play(input, session, sequence({ seconds: 20 }))
  assert.ok(session.goals[0].progress > 5)
  input.onReset('seek')
  assert.equal(session.goals[0].progress, 0)
  assert.equal(session.observation, null)
})

test('exercises complete on the evidence they describe', () => {
  const run = (exercise, ...parts) => {
    const input = fakeInput(), session = createSession({ input, venue: venueById('warehouse'), mode: 'practice', exercise })
    play(input, session, sequence(...parts))
    return session.goals[0].done
  }
  assert.ok(run(EXERCISES[1], { seconds: 100 }))
  assert.ok(!run(EXERCISES[1], { seconds: 60 }, { seconds: 8, intervals: [0.66, 0.34] }, { seconds: 60 }))
  assert.ok(run(EXERCISES[2], { seconds: 20 }, { seconds: 7, intervals: [0.66, 0.34] }, { seconds: 14 }))
  assert.ok(run(EXERCISES[3], { seconds: 20 }, { seconds: 12, bass: 0 }, { seconds: 8 }))
  assert.ok(!run(EXERCISES[3], { seconds: 60 }))
})

test('gain does not help and silence earns nothing', () => {
  const progress = gain => {
    const input = fakeInput(), s = createSession({ input, venue: venueById('house'), mode: 'career', gig: GIGS[0] })
    play(input, s, sequence({ seconds: 40, gain }))
    return s.goals.map(g => g.progress)
  }
  const [a, b] = [progress(0.2), progress(2)]
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.6, `${v} vs ${b[i]}`))
  const input = fakeInput(), s = createSession({ input, venue: venueById('house'), mode: 'career', gig: GIGS[0] })
  play(input, s, sequence({ seconds: 40, silent: true }))
  assert.deepEqual(s.goals.map(g => g.progress), [0, 0])
})

test('career pays once, and only for real input in career mode', () => {
  const memory = new Map(), storage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) }
  const gig = GIGS[0], goals = gig.goals.map(g => ({ ...g, done: true })), career = loadCareer(storage)
  for (const [mode, source] of [['free', 'file'], ['practice', 'live'], ['career', 'demo']]) {
    const r = settleGig({ career, gig, goals, mode, source })
    assert.equal(r.gained, 0); assert.equal(r.career, career)
  }
  const first = settleGig({ career, gig, goals, mode: 'career', source: 'file' })
  assert.equal(first.gained, 20)
  assert.deepEqual(first.unlocked.map(g => g.id), ['g2'])
  assert.equal(settleGig({ career: first.career, gig, goals, mode: 'career', source: 'file' }).gained, 0)
  assert.equal(settleGig({ career, gig: GIGS[4], goals, mode: 'career', source: 'file' }).gained, 0, 'locked gigs pay nothing')
  saveCareer(first.career, storage)
  assert.equal(loadCareer(storage).reputation, 20)
  assert.equal(resetCareer(storage).reputation, 0)
  assert.equal(loadCareer(storage).reputation, 0)
  // Every gig can be reached by finishing the ones before it.
  let c = loadCareer(storage)
  for (const g of GIGS) { assert.ok(isUnlocked(g, c), g.id); c = settleGig({ career: c, gig: g, goals: g.goals.map(x => ({ ...x, done: true })), mode: 'career', source: 'live' }).career }
})

test('review gives at most three timed notes and respects the DJ', () => {
  const input = fakeInput(), s = createSession({ input, venue: venueById('warehouse') })
  play(input, s, sequence({ seconds: 40 }, { seconds: 12, intervals: [0.66, 0.34] }, { seconds: 25 }, { seconds: 12, bass: 0 }, { seconds: 15 }))
  const { summary, timeline } = s.end()
  const { notes, exercise } = review({ ...timeline, duration: summary.duration })
  assert.ok(notes.length > 0 && notes.length <= 3)
  assert.ok(notes.some(n => n.type === 'uneven') && notes.some(n => n.type === 'drop'), JSON.stringify(timeline.events))
  assert.ok(notes.every(n => n.confidence >= 0.4 && n.measured && n.t >= 0))
  assert.ok(exercise.text)
  for (const e of timeline.events) if (e.type === 'uneven') e.label = 'intentional'
  assert.ok(!review({ ...timeline, duration: summary.duration }).notes.some(n => n.type === 'uneven'))
})

test('empty and low-confidence sessions suppress coaching', () => {
  assert.deepEqual(review({}).notes, [])
  assert.deepEqual(review({ samples: [{ t: 0, energy: 0.3 }], events: [{ t: 1, type: 'uneven', confidence: 0.4 }], duration: 60 }).notes, [])
})

test('the store works in memory when IndexedDB is missing', async () => {
  const store = await createStore()
  assert.equal(store.persistent, false)
  await store.put({ sessions: { id: 'a' }, timelines: { id: 'a', samples: [] } })
  assert.equal((await store.all('sessions')).length, 1)
  await store.remove(['sessions', 'timelines'], 'a')
  assert.equal(await store.get('timelines', 'a'), null)
})

test('a two-hour session stays small', () => {
  const input = fakeInput(), s = createSession({ input, venue: venueById('house') })
  // Sampling is once a second, so ten minutes shows the growth rate.
  play(input, s, sequence({ seconds: 600 }))
  const bytes = JSON.stringify(s.export(true).timeline).length * 12
  assert.ok(bytes < 3e6, `${bytes} bytes`)
})
