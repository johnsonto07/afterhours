// Tempo from an onset envelope: comb-filtered autocorrelation proposes a period,
// then a line fitted through the kick times refines it.
export const MIN_BPM = 70, MAX_BPM = 180

const prior = bpm => Math.exp(-0.5 * (Math.log2(bpm / 125) / 0.42) ** 2)

function autocorrelate(x, maxLag) {
  let mean = 0
  for (const v of x) mean += v
  mean /= x.length
  const centered = Float64Array.from(x, v => v - mean)
  const out = new Float64Array(maxLag + 2)
  for (let lag = 0; lag < out.length && lag < x.length; lag++) {
    let sum = 0
    for (let i = lag; i < x.length; i++) sum += centered[i] * centered[i - lag]
    out[lag] = sum / (x.length - lag)
  }
  const zero = out[0] || 1
  return out.map(v => v / zero)
}

// Kick times are quantized to a hop and jitter by a few ms, so take the best
// value close to each multiple instead of one exact lag.
function near(acf, lag) {
  let best = 0
  for (let k = Math.floor(lag) - 1; k <= Math.ceil(lag) + 1; k++) best = Math.max(best, acf[k] ?? 0)
  return best
}

function comb(acf, lag) {
  const beats = [1, 2, 3, 4].filter(n => n * lag < acf.length - 2)
  return beats.reduce((sum, n) => sum + near(acf, n * lag), 0) / beats.length
}

export function estimateTempo(envelope, hopSeconds, kicks) {
  const longest = Math.floor(60 / MIN_BPM / hopSeconds * 4)
  if (envelope.length < 4 / hopSeconds) return null
  const acf = autocorrelate(envelope, Math.min(longest, Math.floor(envelope.length * 0.6)))
  const candidates = []
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.5) {
    const support = comb(acf, 60 / bpm / hopSeconds)
    candidates.push({ bpm, support, score: support * prior(bpm) })
  }
  let best = candidates.reduce((a, b) => b.score > a.score ? b : a)
  // Prefer the center of a plateau of equal scores to its first member.
  const tied = candidates.filter(c => c.score > best.score * 0.985 && Math.abs(c.bpm - best.bpm) < 5)
  best = tied[Math.floor(tied.length / 2)]
  const octave = candidates
    .filter(c => Math.abs(Math.log2(c.bpm / best.bpm)) > 0.9)
    .reduce((a, b) => b.score > (a?.score ?? 0) ? b : a, null)
  const fit = fitGrid(kicks, 60 / best.bpm)
  const bpm = fit && Math.abs(60 / fit.period - best.bpm) < 3 ? 60 / fit.period : best.bpm
  return {
    bpm, support: Math.max(0, best.support),
    ambiguous: octave && octave.score > best.score * 0.85 ? octave.bpm : null,
    anchor: fit?.anchor ?? null, period: 60 / bpm, onGrid: fit?.onGrid ?? 0
  }
}

// Least squares over (beat number, kick time), ignoring kicks that sit off the beat.
export function fitGrid(kicks, period) {
  if (kicks.length < 4) return null
  let best = null
  for (const seed of kicks.slice(-6)) {
    let anchor = seed, step = period, used = []
    for (let pass = 0; pass < 3; pass++) {
      used = []
      for (const t of kicks) {
        const n = Math.round((t - anchor) / step)
        if (Math.abs(t - anchor - n * step) < step * 0.12) used.push([n, t])
      }
      if (used.length < 4) break
      const mn = used.reduce((s, p) => s + p[0], 0) / used.length
      const mt = used.reduce((s, p) => s + p[1], 0) / used.length
      const spread = used.reduce((s, p) => s + (p[0] - mn) ** 2, 0)
      if (!spread) break
      step = used.reduce((s, p) => s + (p[0] - mn) * (p[1] - mt), 0) / spread
      anchor = mt - mn * step
    }
    if (used.length >= 4 && step > period * 0.9 && step < period * 1.1 && (!best || used.length > best.used)) {
      best = { used: used.length, period: step, anchor, onGrid: used.length / kicks.length }
    }
  }
  return best
}
