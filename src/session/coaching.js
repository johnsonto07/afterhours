const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
export { clock }

const EXERCISE = {
  uneven: { id: 'recover', text: 'Loop 16 beats of each track, let the incoming one slip on purpose, then pull it back within 15 seconds. Repeat five times.' },
  drop: { id: 'breakdown', text: 'Pick a track with a breakdown. Count the beats from the last kick to its return, then match that count with your own bass cut.' },
  silence: { id: 'breakdown', text: 'Practice a one-bar cut: take the volume out on beat one and bring it back on the next beat one.' },
  steady: { id: 'steady', text: 'Extend it. Hold a steady pulse for 90 seconds with one full blend in the middle.' }
}

// Up to three observations, each tied to a moment. A moment the DJ marked intentional
// or misread is their call, so it is left out.
export function review({ samples = [], events = [], duration = 0 }) {
  const energyAt = t => samples.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a, samples[0])?.energy ?? null
  const usable = events.filter(e => !e.label && e.confidence >= 0.6)
  const notes = []
  const add = (e, weight, measured, until) => {
    const from = energyAt(e.t), to = energyAt(until)
    notes.push({
      t: e.t, type: e.type, confidence: e.confidence, weight, measured,
      response: from === null ? null : `The simulated room went from ${Math.round(from * 100)}% to ${Math.round(to * 100)}%.`
    })
  }
  for (const e of usable) {
    const after = (...types) => events.find(x => x.t > e.t && types.includes(x.type))
    if (e.type === 'uneven') {
      const back = after('steady', 'silence', 'breakdown'), length = (back?.t ?? duration) - e.t
      add(e, 3 + length / 10, back?.type === 'steady'
        ? `Kick spacing became uneven at ${clock(e.t)} and settled ${Math.round(length)} s later.`
        : `Kick spacing became uneven at ${clock(e.t)} and did not settle before ${back ? clock(back.t) : 'the end'}.`, e.t + Math.min(length, 20))
    } else if (e.type === 'drop') {
      const out = events.filter(x => x.t < e.t && x.type === 'breakdown').at(-1)
      if (out) add(e, 2.5, `Kick energy returned at ${clock(e.t)} after about ${Math.round(e.t - out.t + 1.6)} s without bass.`, e.t + 6)
    } else if (e.type === 'silence' && duration - e.t > 8) {
      const back = after('return')
      add(e, 2 + ((back?.t ?? duration) - e.t) / 10, `The signal went silent at ${clock(e.t)}${back ? ' for about ' + Math.round(back.t - e.t + 2.4) + ' s' : ''}.`, back?.t ?? duration)
    }
  }
  let run = null, best = null
  for (const s of samples) {
    if (s.pulse === 'steady') { run ??= { t: s.t, sum: 0, n: 0 }; run.end = s.t; run.sum += s.confidence; run.n++; if (!best || run.end - run.t > best.end - best.t) best = run }
    else if (s.state !== 'breakdown' && s.state !== 'build' && s.state !== 'pause') run = null
  }
  if (best && best.end - best.t >= 20) add(
    { t: best.t, type: 'steady', confidence: best.sum / best.n }, 1,
    `The longest steady stretch ran ${Math.round(best.end - best.t)} s from ${clock(best.t)}.`, best.end)
  // One note per kind first, so a rough patch does not crowd out everything else.
  notes.sort((a, b) => b.weight - a.weight)
  const seen = new Set(), first = notes.filter(n => !seen.has(n.type) && seen.add(n.type))
  const chosen = [...first, ...notes.filter(n => !first.includes(n))].slice(0, 3)
  return { notes: chosen.sort((a, b) => a.t - b.t), exercise: chosen.length ? EXERCISE[chosen.reduce((a, b) => b.weight > a.weight ? b : a).type] : null }
}
