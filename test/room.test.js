import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRoom } from '../src/energy.js'

test('crowd responds to drift, silence and recovery', () => {
  const update = createRoom()
  let frame = 0
  function run(secondHit) {
    let state
    for (let i = 0; i < 480; i++, frame++) {
      const offset = frame % 60
      const hit = offset < 6 || (offset >= secondHit && offset < secondHit + 6)
      const signal = secondHit === null ? { rms: 0, bass: 0 }
        : { rms: 0.12, bass: hit ? 1 : 0.01 }
      state = update(frame / 60, 1 / 60, signal)
    }
    return state.energy
  }
  assert.ok(run(30) > 0.8)
  assert.ok(run(40) < 0.45)
  assert.ok(run(null) < 0.05)
  assert.ok(run(30) > 0.8)
})
