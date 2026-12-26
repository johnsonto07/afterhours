import * as T from '../../vendor/three.js'
import { createPeople } from './people.js'
import { createDeepCrowd } from './deepcrowd.js'
import { buildRoom, crowdSpots } from './rooms.js'

const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }
const LEVELS = { high: { pixels: 2, people: 200, deep: 1 }, auto: { pixels: 1.5, people: 160, deep: 1 }, low: { pixels: 0.8, people: 80, deep: 0.4 } }

export function createStage(canvas, { quality = 'auto', onLost } = {}) {
  const level = LEVELS[quality] ?? LEVELS.auto
  const renderer = new T.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' })
  renderer.toneMapping = T.ACESFilmicToneMapping
  canvas.hidden = false
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, 0.08, 900)
  let venue, set, people, deep, lights, intro = null, reveal = 0, wander = 0, pulse = 0, pixels = Math.min(devicePixelRatio, level.pixels), slow = 0, fast = 0, density = level.deep, frames = 0, spent = 0, cpu = 0, pace = 16, gone = false
  const lose = e => { e.preventDefault(); if (!gone) onLost?.() }
  canvas.addEventListener('webglcontextlost', lose)

  const home = () => venue.layout.round ? { at: [0, 2.5, 1.75], look: [0, 1.35, -6] } : { at: [0, 2.3, 1.12], look: [0, 1.42, -7] }

  function resize() {
    renderer.setPixelRatio(pixels)
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    // Portrait screens need a taller view to keep the front row in frame.
    camera.fov = (venue?.layout.round ? 64 : 58) + (camera.aspect < 1 ? 10 : 0)
    camera.updateProjectionMatrix()
  }

  function clear() {
    for (const child of [...scene.children]) {
      scene.remove(child)
      child.traverse?.(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose(); if (o.isInstancedMesh || o.isLight) o.dispose?.() })
    }
  }

  function setVenue(next, room) {
    const same = venue?.id === next.id
    clear()
    venue = next
    const { back, glow, accent, cool, haze } = venue.colors, tight = venue.room.height < 5
    scene.background = new T.Color(venue.id === 'festival' ? '#0c1a36' : back)
    scene.fog = new T.Fog(new T.Color(haze).lerp(new T.Color(accent), 0.1), 3, Math.min(venue.room.depth * 1.9, 2.4 / venue.haze))
    set = buildRoom(venue)
    people = createPeople(room, level.people)
    const { spots, clusters } = crowdSpots(venue, room.count)
    // On low settings the rest of the simulated front becomes part of the simpler crowd.
    for (const a of room.agents.slice(people.count)) spots.unshift({ x: a.home.x, z: a.home.z })
    deep = createDeepCrowd({ spots, clusters, shades: venue.colors })
    deep.density(density)
    lights = {
      sky: new T.HemisphereLight(cool, new T.Color(haze).lerp(new T.Color(glow), 0.3), 1.5), face: new T.SpotLight(new T.Color(glow).lerp(new T.Color('#fff1e2'), venue.id === 'house' || venue.id === 'warehouse' ? 0.35 : 0.68), 70, 26, 0.95, 0.85, 1.35), rim: new T.DirectionalLight(accent, 1.5),
      left: new T.PointLight(accent, 30, tight ? 13 : 24, 1.5), right: new T.PointLight(glow, 30, tight ? 13 : 24, 1.5),
      street: new T.PointLight(glow, 0, 22, 1.2)
    }
    // A warm key from above the booth keeps the nearest faces readable.
    lights.face.position.set(0, tight ? venue.room.height - 0.4 : 3.9, 3); lights.face.target.position.set(0, 1, -5.5); scene.add(lights.face.target)
    lights.rim.position.set(3, 7, -16); lights.street.position.set(0.6, 3.6, -venue.room.depth - 4)
    scene.add(set.group, deep.group, people.group, ...Object.values(lights))
    if (!same) reveal = 0
    resize()
  }

  // From the street, through the door, over the crowd and around to face it.
  function startIntro(done) {
    const { depth, height } = venue.room, over = Math.min(height - 0.7, 4.4), end = home().at
    const path = new T.CatmullRomCurve3([[2.6, 1.9, -depth - 13], [0.5, 1.75, -depth - 5], [0, 1.75, -depth - 0.2], [0, Math.min(over, 2.9), -depth * 0.72], [0, over, -depth * 0.35], [0.5, Math.min(over, 3.2), -1.4], end].map(p => new T.Vector3(...p)), false, 'centripetal')
    intro = { path, t: 0, length: 8.5, done }
    return () => { if (intro) { const { done: finished } = intro; intro = null; reveal = 0.35; finished() } }
  }

  const eye = new T.Vector3(), aim = new T.Vector3()
  function moveCamera(dt, playing, reduced) {
    if (intro) {
      intro.t += dt / intro.length
      const s = Math.min(1, intro.t)
      intro.path.getPointAt(smooth(s) * 0.55 + s * 0.45, eye)
      const angle = Math.PI * smooth((s - 0.72) / 0.28), h = home(), ease = smooth((s - 0.72) / 0.28)
      camera.position.copy(eye)
      const drop = (h.look[1] - h.at[1]) / (h.at[2] - h.look[2])
      camera.lookAt(aim.set(eye.x + Math.sin(angle) * 8, eye.y + (s < 0.4 ? 0 : -0.8 * smooth((s - 0.4) / 0.2)) * (1 - ease) + drop * 8 * ease, eye.z + Math.cos(angle) * 8))
      if (intro.t >= 1) { const { done } = intro; intro = null; done() }
      return
    }
    const { at, look } = home()
    // The booth view holds still while someone is playing.
    wander += ((playing || reduced ? 0 : 1) - wander) * Math.min(1, dt * 1.5)
    const now = performance.now() / 1000, x = Math.sin(now * 0.13) * 0.35 * wander, back = (1 - smooth(reveal)) * (reduced ? 0 : 0.7)
    camera.position.set(at[0] + x, at[1] + back * 0.3, at[2] + back)
    camera.lookAt(aim.set(look[0] - x * 0.6, look[1], look[2]))
  }

  // Lower resolution first, then thin the far crowd. Raise them again only after a long calm spell.
  function adapt(dt) {
    if (quality === 'high' || document.hidden || dt >= 0.1) return
    spent += dt; frames++
    if (spent < 1.5) return
    const mean = spent / frames
    spent = frames = 0
    if (mean > 0.024) { fast = 0; if (++slow >= 2) { slow = 0; if (pixels > 0.6) { pixels = Math.max(0.55, pixels * 0.82); resize() } else if (density > 0.25) { density *= 0.7; deep.density(density) } } }
    else { slow = 0; if (mean < 0.0175 && ++fast >= 14 && pixels < Math.min(devicePixelRatio, level.pixels)) { fast = 0; pixels = Math.min(devicePixelRatio, level.pixels, pixels * 1.12); resize() } }
  }

  return {
    kind: '3D, ' + (quality === 'auto' ? 'automatic' : quality) + ' quality',
    info: () => ({ frame: pace, script: cpu, textures: renderer.info.memory.textures, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, programs: renderer.info.programs.length, pixels, density, people: people.count + deep.people }),
    setVenue, resize,
    home() { reveal = Math.min(reveal, 0.35) },
    intro: startIntro,
    frame({ dt, alpha, room, reduced, light, playing }) {
      const began = performance.now()
      adapt(dt)
      reveal = Math.min(1, reveal + dt * 1.1)
      moveCamera(dt, playing, reduced)
      people.update(alpha, dt, reduced)
      deep.update(room, reduced)
      const show = smooth(reveal), lit = (0.4 + 0.6 * light) * show, waiting = room.anticipation * (1 - room.release)
      // A slow swell on the beat, well short of a flash.
      pulse += ((reduced ? 0 : room.pulse * room.energy) - pulse) * Math.min(1, dt * 9)
      const warm = 0.55 + room.energy * 0.55 + room.release * 0.45 + pulse * 0.12 - waiting * 0.3
      lights.sky.intensity = 1.5 * lit * (0.8 + waiting * 0.35); lights.face.intensity = 85 * lit * (0.75 + warm * 0.35); lights.rim.intensity = 1.9 * lit * warm
      const wide = Math.min(venue.room.width * 0.3, 7), y = Math.min(venue.room.height - 1.1, 4.5), slowT = room.t * (reduced ? 0.08 : 0.32)
      lights.left.position.set(-wide + Math.sin(slowT) * wide * 0.6, y, -5 - Math.cos(slowT * 0.8) * 3); lights.right.position.set(wide + Math.cos(slowT * 0.9) * wide * 0.6, y, -7 + Math.sin(slowT * 0.7) * 4)
      lights.left.intensity = 34 * lit * warm; lights.right.intensity = 34 * lit * warm
      // Only the approach needs the street lamp.
      lights.street.intensity = intro && intro.t < 0.4 ? 60 * light : 0
      set.update(dt, room, light * show, reduced)
      renderer.toneMappingExposure = 0.25 + 0.95 * show
      renderer.render(scene, camera)
      cpu += (performance.now() - began - cpu) * 0.05; pace += (dt * 1000 - pace) * 0.05
    },
    dispose() { gone = true; canvas.removeEventListener('webglcontextlost', lose); clear(); renderer.dispose(); canvas.hidden = true }
  }
}
