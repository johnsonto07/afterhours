import { HOP_SECONDS } from './features.js'

export const DEMO_PATTERNS = ['Steady', 'Drift', 'Break', 'Cut']

// Silent measurements that pass through the same analysis as real audio.
export function createDemoSignal(start = 0) {
  let t = start, next = start + 0.1, last = -9, flip = false, pattern = 0, since = start
  return {
    get pattern() { return pattern },
    select(value) { pattern = value; since = t },
    advance(until, emit) {
      while (t + HOP_SECONDS <= until) {
        t += HOP_SECONDS
        while (t >= next) { last = next; next += pattern === 1 ? ((flip = !flip) ? 0.64 : 0.33) : 60 / 124 }
        const age = t - since, out = pattern === 2, rise = out ? 1 + Math.min(age, 20) * 0.1 : 1
        const kick = out ? 0 : Math.exp(-(t - last) / 0.07), beat = (t - last) / 0.484
        const wobble = 1 + 0.05 * Math.sin(t * 91)
        const bass = 0.35 * kick + 0.004, mid = 0.07 * rise * wobble, high = (0.012 + 0.05 * Math.exp(-Math.abs(beat - 0.5) * 9)) * rise
        const rms = Math.hypot(bass * 0.6, mid, high)
        emit(pattern === 3
          ? { t, dt: HOP_SECONDS, rms: 0, peak: 0, clipped: 0, bass: 0, mid: 0, high: 0 }
          : { t, dt: HOP_SECONDS, rms, peak: rms * 2.5, clipped: 0, bass, mid, high })
      }
    }
  }
}
