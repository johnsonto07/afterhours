import { estimateTempo } from './tempo.js'
import { HOP_SECONDS } from '../audio/features.js'

const WINDOW = 8            // seconds of onsets behind a tempo estimate
const PAUSE_LIMIT = 2.4     // a gap this short can still be deliberate
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const toward = (value, target, dt, seconds) => value + (target - value) * (1 - Math.exp(-dt / seconds))

export const EVENT_TEXT = {
  steady: 'Kick spacing settled into a steady pulse',
  uneven: 'Kick spacing became uneven',
  breakdown: 'Bass dropped back while upper bands continued',
  build: 'Upper-band activity rose with the bass still out',
  drop: 'Kick energy returned after a stretch without bass',
  silence: 'The signal went silent',
  return: 'The signal came back',
  clip: 'Input is clipping. Lower the input or master level'
}

// Measurements in, musical observations out. It knows nothing about the crowd.
export function createAnalyser() {
  let s
  function reset() {
    s = {
      ref: 0, floor: 0, bassRef: 0, midRef: 0, highRef: 0, prevBass: [], prevHigh: 0,
      onsets: [], kicks: [], hits: [], lastHit: null, threshold: 0.12, rising: 0, armed: true, startedAt: null,
      silentFor: 0, heard: false, tempo: null, tempoAt: -Infinity, confidence: 0, regularity: 0, clutter: 0,
      bassShort: 0, bodyBass: 0, upperShort: 0, upperLong: 0, density: 0, densityLong: 0,
      state: 'listening', since: 0, lowBassFor: 0, risingFor: 0, lastDrop: -Infinity, outAt: 0,
      pulse: 'unknown', pulseCandidate: 'unknown', pulseFor: 0, wasSteady: false,
      reasons: ['Waiting for a signal'], cooldown: {}, estimates: 0, regrid: false, clipFor: 0, lastT: null
    }
  }
  reset()

  function event(out, type, t, confidence) {
    if (t - (s.cooldown[type] ?? -Infinity) < (type === 'clip' ? 20 : 4)) return
    s.cooldown[type] = t
    out.push({ t, type, text: EVENT_TEXT[type], confidence: clamp(confidence) })
  }

  function transition(state, t, reason) {
    s.state = state; s.since = t; s.reasons = [reason]
  }

  function trackSignal(m) {
    const audible = m.rms > Math.max(0.0012, s.floor * 2.5, s.ref * 0.05)
    if (audible) {
      // Adapt quickly to louder input and over several seconds to a gain cut.
      s.ref = Math.max(m.rms, toward(s.ref, m.rms, m.dt, 6))
      s.silentFor = 0
    } else {
      s.silentFor += m.dt
      if (s.silentFor > 0.5) s.floor = toward(s.floor, Math.min(m.rms, 0.02), m.dt, 1.5)
      // A long gap may mean a much quieter source, so let the reference forget.
      s.ref = toward(s.ref, m.rms, m.dt, s.silentFor > 12 ? 5 : 90)
    }
    return audible
  }

  function trackKicks(m, bass, high) {
    const before = s.prevBass.at(-3) ?? s.prevBass[0] ?? bass
    s.prevBass.push(bass)
    if (s.prevBass.length > 8) s.prevBass.shift()
    const flux = Math.max(0, bass - before)
    const highFlux = Math.max(0, high - s.prevHigh)
    s.prevHigh = toward(s.prevHigh, high, m.dt, 0.04)
    // The exponent lets a kick outweigh the bassline notes between kicks.
    s.onsets.push(flux ** 1.6 + highFlux * 0.1)
    if (s.onsets.length > WINDOW / HOP_SECONDS) s.onsets.shift()
    s.threshold = toward(s.threshold, Math.max(0.1, flux * 0.5), m.dt, flux > s.threshold ? 0.05 : 1.5)
    let kick = false
    if (s.armed && flux > Math.max(0.18, s.threshold) && bass > 0.3) {
      const last = s.kicks.at(-1) ?? -Infinity
      if (m.t - last > 0.09) {
        s.kicks.push(m.t)
        s.hits.push({ t: m.t, base: Math.min(...s.prevBass), strength: 0 })
        s.lastHit = s.hits.at(-1)
        kick = true
        s.armed = false
      }
    }
    // Rank hits by level and rise together. A note inside a kick's tail is loud but rises
    // little; a bassline note rises but stays below the kick.
    if (s.lastHit && m.t - s.lastHit.t < 0.06) s.lastHit.strength = Math.max(s.lastHit.strength, bass * (bass - s.lastHit.base))
    if (flux < 0.08) s.armed = true
    while (s.kicks.length && s.kicks[0] < m.t - WINDOW) { s.kicks.shift(); s.hits.shift() }
    s.density = toward(s.density, highFlux > 0.18 ? 1 : 0, m.dt, 1.2)
    s.densityLong = toward(s.densityLong, s.density, m.dt, 8)
    return { kick, transient: flux + highFlux * 0.3 }
  }

  function trackTempo(t) {
    if (t - s.tempoAt < 0.5) return
    s.tempoAt = t
    // The bass may be out on purpose. Keep the last grid for a while and let trust in it fade.
    const loudest = s.hits.reduce((top, h) => Math.max(top, h.strength), 0)
    const strong = s.hits.filter(h => h.strength > loudest * 0.5).map(h => h.t)
    const recent = strong.filter(k => k > t - 4)
    if (recent.length < 4) {
      s.confidence *= 0.88
      if (s.confidence < 0.2) s.tempo = null
      return
    }
    const wide = estimateTempo(s.onsets, HOP_SECONDS, strong)
    const tight = estimateTempo(s.onsets.slice(-Math.round(4.5 / HOP_SECONDS)), HOP_SECONDS, recent)
    const estimate = tight && wide && tight.support > wide.support * 1.25 ? tight : wide ?? tight
    if (!estimate) return
    s.estimates++
    const period = estimate.period, anchor = estimate.anchor ?? recent.at(-1)
    // Strong hits on the eighths are ordinary rhythm. Hits between grid positions are what
    // two unaligned kick patterns look like in a master mix; sixteenths could be either.
    const stray = recent.reduce((sum, k) => {
      const beat = ((k - anchor) / period % 1 + 1) % 1
      const off = q => Math.abs(beat - q) < 0.07
      return sum + (off(0) || off(1) || off(0.5) ? 0 : off(0.25) || off(0.75) ? 0.6 : 1)
    }, 0) / recent.length
    const beats = new Set(recent
      .map(k => (k - anchor) / period).filter(b => Math.abs(b - Math.round(b)) < 0.12).map(Math.round))
    const coverage = clamp(beats.size / Math.max(1, Math.min(4, t - s.kicks[0]) / period))
    s.clutter = stray
    const local = Math.min(estimate.support, (tight ?? estimate).support + 0.08)
    s.regularity = clamp(clamp((local - 0.2) / 0.5) * (0.35 + 0.65 * coverage) * (1 - stray * 1.6))
    const evidence = clamp((t - s.kicks[0]) / 5)
    const confidence = s.regularity * evidence
    s.confidence += (confidence - s.confidence) * 0.5
    s.tempo = s.confidence > 0.25 ? { ...estimate, anchor } : null
  }

  function trackPulse(t, dt, out) {
    const recent = s.kicks.filter(k => k > t - 3).length
    const enough = s.estimates >= 3 && s.kicks.length >= 6 && recent >= 3 && t - s.kicks[0] > 3
    const next = !enough ? 'missing' : s.regularity > 0.6 ? 'steady' : s.regularity < 0.42 ? 'uneven'
      : s.pulse === 'missing' || s.pulse === 'unknown' ? 'unknown' : s.pulse
    s.pulseFor = next === s.pulseCandidate ? s.pulseFor + dt : 0
    s.pulseCandidate = next
    const dwell = next === 'missing' ? 0.3 : next === 'uneven' ? 0.8 : 0.5
    if (next === s.pulse || s.pulseFor < dwell) return
    s.pulse = next
    if (next === 'steady') { event(out, 'steady', t, s.regularity); s.wasSteady = true }
    // Uneven is only news once there was a pulse to lose.
    if (next === 'uneven' && s.wasSteady) event(out, 'uneven', t, 0.45 + 0.5 * (1 - s.regularity))
  }

  function trackSections(m, t, kick, out) {
    const dt = m.dt, upper = (m.mid / (s.midRef || 1) + m.high / (s.highRef || 1)) / 2
    s.bassShort = toward(s.bassShort, m.bass / (s.ref || 1), dt, 0.45)
    s.upperShort = toward(s.upperShort, upper, dt, 0.8)
    s.upperLong = toward(s.upperLong, upper, dt, 7)
    const withdrawn = s.bodyBass > 0.05 && s.bassShort < s.bodyBass * 0.38
    if (!withdrawn) s.bodyBass = toward(s.bodyBass, s.bassShort, dt, t - s.startedAt < 6 ? 1.5 : 7)
    s.lowBassFor = withdrawn ? s.lowBassFor + dt : 0
    const rising = s.upperShort > s.upperLong * 1.1 || s.density > s.densityLong * 1.35 + 0.02
    s.risingFor = rising ? s.risingFor + dt : Math.max(0, s.risingFor - dt * 2)
    const age = t - s.since, out_ = s.state === 'breakdown' || s.state === 'build'

    if (s.silentFor > PAUSE_LIMIT) {
      if (s.state !== 'silence') {
        transition('silence', t, 'No signal for over ' + PAUSE_LIMIT + ' s')
        if (s.heard) event(out, 'silence', t, 0.95)
        s.kicks = []; s.hits = []; s.lastHit = null; s.onsets = []; s.tempo = null; s.confidence = s.regularity = 0
        s.pulse = 'unknown'; s.lowBassFor = 0; s.estimates = 0
      }
      return
    }
    if (s.silentFor > 0.18) {
      if (s.state !== 'pause' && s.heard) { s.beforePause = out_ ? s.state : 'groove'; transition('pause', t, 'Short gap in the signal') }
      return
    }
    if (s.state === 'silence' || s.state === 'listening') {
      if (s.state === 'silence' && s.heard) event(out, 'return', t, 0.9)
      s.heard = true
      transition('groove', t, 'Signal present')
      return
    }
    const returning = s.kicks.filter(k => k > t - 1.3).length >= 2 && s.bassShort > s.bodyBass * 0.6
    if (s.state === 'pause') {
      transition(s.beforePause, t, 'Signal resumed after a short gap')
      // The beat may come back anywhere, so timing across the gap proves nothing. Judge the
      // new kicks against each other and keep the old tempo as a guess until they agree.
      s.kicks = []; s.hits = []; s.lastHit = null; s.onsets = []; s.estimates = 0
      s.pulse = s.pulseCandidate = 'missing'; s.confidence *= 0.8; s.regrid = true
      s.outAt = s.beforePause === 'groove' ? s.outAt : t - 4
      return
    }
    if (s.state === 'groove' && s.lowBassFor > 1.6 && s.upperShort > 0.12 && t - s.startedAt > 5) {
      s.outAt = t - s.lowBassFor
      transition('breakdown', t, 'Bass withdrawn for 1.6 s while mids and highs continue')
      event(out, 'breakdown', t, 0.5 + 0.4 * clamp(s.upperShort))
    } else if (s.state === 'breakdown' && age > 2 && s.risingFor > 1.5) {
      transition('build', t, 'Rising highs or denser transients without bass')
      event(out, 'build', t, 0.6)
    } else if (out_ && returning && age > 0.4) {
      const waited = t - s.outAt
      if (waited > 3 && t - s.lastDrop > 8) {
        s.lastDrop = t
        transition('drop', t, 'Two kicks and full bass after ' + waited.toFixed(1) + ' s without them')
        event(out, 'drop', t, 0.6 + clamp(waited / 30, 0, 0.35))
      } else transition('groove', t, 'Bass came back')
    } else if (s.state === 'drop' && age > 6) transition('groove', t, 'Settled after the drop')
  }

  // Seeks and track changes make every earlier onset meaningless.
  function update(m) {
    if (s.lastT !== null && (m.t < s.lastT || m.t - s.lastT > 0.5)) reset()
    s.lastT = m.t
    s.startedAt ??= m.t
    const events = [], t = m.t
    const audible = trackSignal(m)
    for (const band of ['bass', 'mid', 'high']) {
      const key = band + 'Ref'
      if (audible) s[key] = Math.max(m[band], toward(s[key], m[band], m.dt, 7), s.ref * 0.04)
    }
    const bass = audible ? m.bass / (s.bassRef || 1) : 0
    const mid = audible ? clamp(m.mid / (s.midRef || 1)) : 0
    const high = audible ? clamp(m.high / (s.highRef || 1)) : 0
    // A kick must also be big next to the whole mix, or a quiet rumble would count.
    const solid = m.bass > s.ref * 0.25 ? bass : 0
    const { kick, transient } = trackKicks(m, solid, high)
    if (kick && s.regrid) { s.regrid = false; if (s.tempo) s.tempo.anchor = t }
    trackTempo(t)
    trackPulse(t, m.dt, events)
    trackSections(m, t, kick, events)
    s.clipFor = m.clipped > 2 ? s.clipFor + 1 : Math.max(0, s.clipFor - 0.02)
    if (s.clipFor > 4) event(events, 'clip', t, 1)

    const tempo = s.tempo, sure = tempo && s.confidence > 0.45
    const phase = tempo ? (((t - tempo.anchor) / tempo.period) % 1 + 1) % 1 : null
    const pulseReason = {
      steady: 'Kicks fit an even grid', uneven: s.clutter > 0.2 ? 'Kicks land between grid positions' : 'Kick intervals disagree',
      missing: 'Too few kicks to judge timing', unknown: 'Collecting kicks'
    }[s.pulse]
    return {
      t, dt: m.dt, level: clamp(m.rms / (s.ref || 1)), rms: m.rms, peak: m.peak, floor: s.floor,
      audible, clipping: s.clipFor > 4, bass: clamp(bass), mid, high, transient, kick,
      bpm: sure ? tempo.bpm : null, alternate: sure ? tempo.ambiguous : null,
      candidate: tempo?.bpm ?? null, phase, period: tempo?.period ?? null,
      confidence: s.confidence, regularity: s.regularity, clutter: s.clutter,
      pulse: s.pulse, state: s.state, stateFor: t - s.since, silentFor: s.silentFor,
      bassOutFor: s.state === 'breakdown' || s.state === 'build' ? t - s.outAt : 0,
      reasons: [...s.reasons, pulseReason], events
    }
  }
  return { update, reset }
}
