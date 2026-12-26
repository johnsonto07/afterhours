import { createAnalyser } from '../analysis/analyser.js'
import { createCrowd, STEP } from '../sim/crowd.js'
import { createGoals } from './goals.js'

// The one-way path: input -> analysis -> crowd -> log. Rendering only reads.
export function createSession({ input, venue, mode = 'free', gig = null, exercise = null, seed = 73, onEvent = () => {}, onObservation = () => {} }) {
  const analyser = createAnalyser(), crowd = createCrowd({ venue, seed })
  const goals = createGoals((mode === 'career' ? gig?.goals : mode === 'practice' ? exercise?.goals : null) ?? [])
  const samples = [], events = [], bookmarks = []
  let elapsed = 0, lastSample = -1, stepAt = null, held = false, observation = null, seeks = 0
  let waiting = [], kicked = false
  const id = new Date().toISOString() + '-' + Math.random().toString(36).slice(2, 7)
  const startedAt = new Date().toISOString()
  const mediaTime = () => input.media ? Math.round(input.media.time * 100) / 100 : null

  function measure(m) {
    if (held) return
    const o = observation = analyser.update(m)
    elapsed += m.dt
    waiting.push(...o.events)
    kicked ||= o.kick
    stepAt ??= m.t
    while (stepAt + STEP <= m.t) {
      stepAt += STEP
      crowd.step({ ...o, events: waiting, kick: kicked })
      waiting = []; kicked = false
    }
    goals.update(o, crowd.room)
    for (const e of o.events) {
      const entry = { t: elapsed, type: e.type, text: e.text, confidence: e.confidence, media: mediaTime() }
      events.push(entry); onEvent(entry)
    }
    if (Math.floor(elapsed) > lastSample) {
      lastSample = Math.floor(elapsed)
      const round = x => Math.round(x * 1000) / 1000
      samples.push({ t: lastSample, energy: round(crowd.room.energy), anticipation: round(crowd.room.anticipation), bpm: o.bpm && round(o.bpm), confidence: round(o.confidence), regularity: round(o.regularity), pulse: o.pulse, state: o.state, media: mediaTime() })
    }
    onObservation(o)
  }

  function reset(reason) {
    analyser.reset()
    observation = null; stepAt = null; waiting = []; kicked = false
    if (reason === 'seek') seeks++
    goals.interrupt()
  }

  const session = {
    id, venue, mode, gig, exercise, input: null, goals: goals.goals, events, bookmarks, samples,
    get room() { return crowd.room }, get elapsed() { return elapsed }, get observation() { return observation }, get held() { return held },
    attach(next) {
      if (session.input) { session.input.onMeasure = session.input.onReset = () => {}; if (session.input !== next) session.input.close() }
      input = session.input = next
      reset('input')
      next.onMeasure = measure
      next.onReset = reset
      held = false
    },
    // While an input is failing nothing is scored, logged or counted.
    hold() { if (!held) { held = true; reset('hold') } },
    release() { held = false },
    // Keeps people alive on screen when no audio is arriving, for example while paused.
    idle() { crowd.step(null) },
    alpha: () => stepAt === null ? 1 : Math.min(1, Math.max(0, (input.now() - stepAt) / STEP)),
    bookmark(note = '') { const b = { t: elapsed, type: 'bookmark', text: note || 'Bookmark', media: mediaTime() }; bookmarks.push(b); return b },
    export(complete) {
      const n = samples.length || 1, share = f => samples.filter(f).length / n
      return {
        summary: {
          id, startedAt, duration: Math.round(elapsed), venue: venue.id, mode, source: input.kind, demo: input.kind === 'demo', label: input.label,
          file: input.kind === 'file' ? { name: input.label, size: input.size, duration: input.media.duration } : null,
          energy: samples.reduce((s, x) => s + x.energy, 0) / n, peak: samples.reduce((s, x) => Math.max(s, x.energy), 0),
          steady: share(s => s.pulse === 'steady'), drops: events.filter(e => e.type === 'drop').length, bookmarks: bookmarks.length, seeks,
          gig: mode === 'career' ? gig?.id ?? null : null, exercise: mode === 'practice' ? exercise?.id ?? null : null,
          goals: goals.goals.map(({ id, text, done, best, seconds }) => ({ id, text, done, best: Math.round(best), seconds })), complete
        },
        timeline: { id, samples, events, bookmarks }
      }
    },
    end() { const data = session.export(true); input.close(); return data }
  }
  session.attach(input)
  return session
}
