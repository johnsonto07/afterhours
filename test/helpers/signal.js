// Synthetic measurements at the real 100 Hz hop rate.
export function* measurements({ seconds, start = 0, bpm = 124, gain = 1, bass = 1, upper = 1, rise = 0, silent = false, intervals = null, noise = 0.004 }) {
  const steps = Math.round(seconds * 100)
  const beats = intervals ?? [60 / bpm]
  let next = 0.05, index = 0, last = -9
  for (let i = 0; i < steps; i++) {
    const local = i / 100
    while (local >= next) { last = next; next += beats[index++ % beats.length] }
    const jitter = 1 + noise * Math.sin(i * 12.9898) * 10
    const kick = bass * Math.exp(-Math.max(0, local - last) / 0.07) * (last < 0 ? 0 : 1)
    const hatPosition = (local - last) / beats[0]
    const hat = Math.exp(-Math.abs(hatPosition - 0.5) * 9) * (1 + rise * local)
    const up = upper * (1 + rise * local)
    const m = silent ? { rms: 0.00005, peak: 0.0001, bass: 0.00002, mid: 0.00003, high: 0.00002 } : {
      bass: gain * (0.35 * kick + 0.004), mid: gain * 0.07 * up * jitter, high: gain * (0.012 + 0.05 * hat) * up
    }
    if (!silent) { m.rms = Math.hypot(m.bass * 0.6, m.mid, m.high); m.peak = m.rms * 2.5 }
    yield { t: start + (i + 1) / 100, dt: 0.01, clipped: 0, ...m }
  }
}

export function sequence(...parts) {
  const out = []
  let start = 0
  for (const part of parts) {
    for (const m of measurements({ ...part, start })) out.push(m)
    start += part.seconds
  }
  return out
}

// Actual samples, for checking the filters and the whole chain together.
export function synthesize({ seconds, rate = 44100, bpm = 124, bassline = false, second = null }) {
  const out = new Float32Array(seconds * rate)
  let seed = 7
  const noise = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1
  const kick = (at, gain) => {
    const from = Math.round(at * rate)
    for (let i = 0; i < rate * 0.22 && from + i < out.length; i++) {
      const t = i / rate
      out[from + i] += gain * Math.sin(2 * Math.PI * (48 * t + 5 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 14)
    }
  }
  const period = 60 / bpm
  for (let t = 0; t < seconds; t += period) kick(t, 0.6)
  if (second) for (let t = second.offset; t < seconds; t += 60 / second.bpm) kick(t, 0.55)
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, beat = t / period % 1
    out[i] += noise() * 0.12 * Math.exp(-((beat + 0.5) % 1) * period * 45)
    out[i] += 0.05 * Math.sin(2 * Math.PI * 440 * t) + 0.04 * Math.sin(2 * Math.PI * 660 * t)
    if (bassline) out[i] += 0.16 * Math.sin(2 * Math.PI * 65 * t) * (beat * 4 % 1 < 0.6 && beat > 0.24 ? 1 : 0)
  }
  return out
}
