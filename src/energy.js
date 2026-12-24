// Input is a stream of measurements, so tests and preview need no audio device.
export function createRoom() {
  let peak = 0.02, baseline = 0, quiet = 0, lastHit = -Infinity
  let regularity = 0, period = 0.5
  const gaps = []
  const state = { energy: 0.31, pulse: 0, phase: 0, message: '' }

  return function update(t, dt, signal) {
    state.pulse *= Math.exp(-dt * 7)
    state.phase += dt * 2 * Math.PI / period
    if (!signal) return state

    const { rms, bass } = signal
    peak = Math.max(0.003, rms, peak * Math.exp(-dt * 0.55))
    quiet = rms < Math.max(0.001, peak * 0.065) ? quiet + dt : 0
    const gap = t - lastHit
    if (bass > baseline * 1.42 + 0.001 && gap > 0.23 && rms > 0.001) {
      if (gap < 1.1) gaps.push(gap)
      else gaps.length = 0
      if (gaps.length > 8) gaps.shift()
      lastHit = t
      state.pulse = 1
      state.phase = 0
      regularity = 0.25
      if (gaps.length >= 3) {
        const mean = gaps.reduce((a,b) => a+b, 0) / gaps.length
        const deviation = gaps.reduce((a,b) => a + Math.abs(b-mean), 0) / gaps.length
        regularity = Math.max(0, 1 - 4 * deviation / mean)
        if (regularity > 0.62) period = mean
      }
    }
    baseline += (bass - baseline) * (1 - Math.exp(-10 * dt))
    const missing = t - lastHit > 1.15
    const target = quiet > 0.32 ? 0 : missing ? 0.23 : 0.31 + regularity * 0.66
    // Recovery takes slightly longer than losing momentum.
    const seconds = target > state.energy ? 2.4 : 1.65
    state.energy += (target - state.energy) * (1 - Math.exp(-dt / seconds))
    state.message = quiet > 0.7 ? 'No signal · Bring the music back in.'
      : missing ? 'Waiting for a clear bass pulse.'
      : regularity > 0.62 ? 'Steady bass pulse · The crowd is moving together.'
      : 'Listening for a steady kick pattern…'
    return state
  }
}
