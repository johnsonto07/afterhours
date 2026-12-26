import { render, resize } from '../warehouse.js'

const TINT = { house: 'hue-rotate(18deg) saturate(.8)', underground: 'hue-rotate(255deg)', round: 'hue-rotate(165deg)', warehouse: '', festival: 'hue-rotate(-35deg)' }

// The original 2D room, kept as the fallback and low-power option.
export function createFlatStage(canvas) {
  let t = 0
  canvas.hidden = false
  resize()
  return {
    kind: '2D canvas', info: () => ({ calls: null, triangles: null }),
    setVenue(venue) { canvas.style.filter = TINT[venue.id] },
    intro(done) {
      canvas.classList.add('entering')
      const end = () => { canvas.classList.remove('entering'); canvas.onanimationend = null; done() }
      canvas.onanimationend = end
      return end
    },
    home() {},
    resize,
    frame({ dt, room, reduced, light }) {
      t += dt * (reduced ? 0.25 : 1)
      const lit = 0.35 + 0.65 * light
      render(t, { energy: room.energy * (reduced ? 0.55 : 1) * lit, pulse: reduced ? 0 : room.pulse * light, phase: reduced ? 0 : room.beat * 2 * Math.PI })
    },
    dispose() { canvas.hidden = true }
  }
}
