// Pure signal measurement. Runs in the AudioWorklet, the fallback node, offline
// evaluation and Node tests, so every path measures sound identically.
export const HOP_SECONDS = 0.01

const biquad = (type, frequency, rate) => {
  const w = 2 * Math.PI * Math.min(frequency, rate * 0.45) / rate
  const cos = Math.cos(w), alpha = Math.sin(w) / Math.SQRT2
  const a0 = 1 + alpha
  const edge = type === 'low' ? (1 - cos) / 2 : (1 + cos) / 2
  const b0 = edge / a0, b1 = (type === 'low' ? 1 - cos : -(1 + cos)) / a0
  const a1 = -2 * cos / a0, a2 = (1 - alpha) / a0
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return x => {
    const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = Math.abs(y) < 1e-20 ? 0 : y
    return y
  }
}

// Emits one measurement per fixed hop, whatever block size the host delivers.
export function createExtractor(rate, emit) {
  const hop = Math.round(rate * HOP_SECONDS)
  const low1 = biquad('low', 150, rate), low2 = biquad('low', 150, rate)
  const high = biquad('high', 2500, rate)
  // A 20 ms release bridges the cycles of a 50 Hz kick without smearing its attack.
  const release = Math.exp(-1 / (rate * 0.02))
  let count = 0, power = 0, peak = 0, clipped = 0, mids = 0, highs = 0, envelope = 0, bassPeak = 0

  return function push(samples, startTime) {
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i], size = Math.abs(x)
      const b = low2(low1(x)), h = high(x), m = x - b - h
      power += x * x; mids += m * m; highs += h * h
      if (size > peak) peak = size
      if (size >= 0.995) clipped++
      envelope = Math.max(Math.abs(b), envelope * release)
      if (envelope > bassPeak) bassPeak = envelope
      if (++count === hop) {
        emit({
          t: startTime + (i + 1) / rate, dt: hop / rate,
          rms: Math.sqrt(power / hop), peak, clipped,
          bass: bassPeak, mid: Math.sqrt(mids / hop), high: Math.sqrt(highs / hop)
        })
        count = power = peak = clipped = mids = highs = bassPeak = 0
      }
    }
  }
}

export function measureBuffer(samples, rate, startTime = 0) {
  const out = []
  createExtractor(rate, m => out.push(m))(samples, startTime)
  return out
}
