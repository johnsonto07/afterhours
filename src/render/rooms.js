import * as T from '../../vendor/three.js'
import { createRandom } from '../sim/random.js'
import { box, merge } from './shapes.js'

const solid = () => new T.MeshLambertMaterial({ flatShading: true, vertexColors: true })
const glowing = () => new T.MeshBasicMaterial({ vertexColors: true, fog: true })
const slashes = (x, y, z, s, color, facing = 1) => [-1, 0, 1].map(i => ({ geometry: box(0.17 * s, 1.15 * s, 0.08 * s), at: [x + i * 0.42 * s, y, z], turn: [0, 0, -0.42 * facing], color }))

// Where the deeper crowd stands. The detailed dancers fill the front.
export function crowdSpots(venue, near) {
  const random = createRandom(venue.capacity), { width, rows, gap, round } = venue.layout, front = 2.55 + rows * gap + 0.4
  const spots = [], clusters = [], remaining = venue.capacity - near, singles = Math.min(remaining, 720)
  const halfAt = z => Math.min(venue.room.width / 2 - 1, width / 2 + Math.max(0, z - 2) * (venue.id === 'festival' ? 0.85 : 0.6))
  const aisle = x => Math.abs(Math.abs(x) - (width / 2 - 1.1)) < 0.6
  if (round) {
    for (let r = 5; spots.length < singles && r < 11; r += 0.95) for (let a = 0; a < Math.floor(r * 6.6); a++) {
      const angle = a / Math.floor(r * 6.6) * Math.PI * 2, x = Math.cos(angle) * r * 1.1 + random.range(-0.15, 0.15), z = Math.sin(angle) * r + random.range(-0.15, 0.15)
      // Leave room where detailed dancers already stand, and a gap for the way in.
      if (z < -2 && z > -front && Math.abs(x) < width / 2 + 0.3) continue
      if (Math.abs(x) < 0.9 && z < 0) continue
      spots.push({ x, z })
    }
  }
  let z = front
  const deepest = venue.room.depth - 3
  while (spots.length < singles && z < deepest) {
    const half = halfAt(z)
    for (let x = -half; x <= half; x += 0.82) if (!aisle(x) && random.next() < 0.9) spots.push({ x: x + random.range(-0.16, 0.16), z: -z + random.range(-0.18, 0.18) })
    z += 0.98
  }
  const wanted = Math.ceil((remaining - spots.length) / 6), pitch = Math.sqrt((deepest - z) * halfAt(deepest) * 1.7 / Math.max(1, wanted))
  if (wanted > 0) for (let d = z + 1; d < deepest; d += pitch * 0.9) for (let x = -halfAt(d); x < halfAt(d); x += pitch) clusters.push({ x: x + random.range(-0.4, 0.4), z: -d + random.range(-0.4, 0.4) })
  const shuffle = list => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random.next() * (i + 1));[list[i], list[j]] = [list[j], list[i]] } return list }
  return { spots: shuffle(spots).slice(0, singles), clusters: shuffle(clusters).slice(0, Math.max(0, wanted)) }
}

function booth(venue) {
  const { accent, glow } = venue.colors, parts = [], lit = []
  const add = (w, h, d, x, y, z, color, turn) => parts.push({ geometry: box(w, h, d), at: [x, y, z], color, turn })
  add(2.5, 0.07, 0.75, 0, 1.4, -0.28, '#1b1820'); add(2.5, 1.4, 0.06, 0, 0.7, -0.63, '#141118')
  // A generic two-deck controller and laptop.
  add(1.05, 0.05, 0.46, 0, 1.46, -0.22, '#2f2b37')
  for (const s of [-1, 1]) {
    parts.push({ geometry: new T.CylinderGeometry(0.135, 0.145, 0.028, 14), at: [s * 0.33, 1.498, -0.22], color: '#0e0d12' }, { geometry: new T.CylinderGeometry(0.115, 0.115, 0.012, 14), at: [s * 0.33, 1.517, -0.22], color: '#58535f' })
    lit.push({ geometry: new T.CylinderGeometry(0.03, 0.03, 0.006, 8), at: [s * 0.33, 1.526, -0.22], color: accent })
    for (let i = 0; i < 4; i++) lit.push({ geometry: box(0.04, 0.01, 0.03), at: [s * 0.33 + (i - 1.5) * 0.055, 1.49, -0.03], color: i % 2 ? glow : accent })
    for (let i = 0; i < 3; i++) parts.push({ geometry: new T.CylinderGeometry(0.014, 0.016, 0.025, 6), at: [s * 0.055, 1.5, -0.38 + i * 0.07], color: '#c9c2cc' })
    add(0.018, 0.02, 0.04, s * 0.055, 1.5, -0.08, '#e8e1d6')
  }
  add(0.4, 0.018, 0.26, 0.92, 1.45, -0.24, '#3c3944'); add(0.4, 0.25, 0.015, 0.92, 1.57, -0.4, '#3c3944', [-0.25, 0, 0]); lit.push({ geometry: box(0.36, 0.21, 0.004), at: [0.92, 1.572, -0.388], turn: [-0.25, 0, 0], color: '#20324a' }, { geometry: box(0.3, 0.03, 0.004), at: [0.92, 1.6, -0.392], turn: [-0.25, 0, 0], color: accent })
  lit.push(...slashes(0, 0.75, -0.68, 0.6, accent, -1))
  return { parts, lit }
}

// Walls, roof and dressing. Each room returns shapes plus where its beams hang.
const BUILD = {
  house(add, lit, v) {
    const { width: w, depth: d, height: h } = v.room
    add(w, 0.12, d + 4, 0, h, -d / 2 + 1, '#5a4030')
    for (const s of [-1, 1]) add(0.15, h, d + 4, s * w / 2, h / 2, -d / 2 + 1, '#8a5a3c')
    // Kitchen pass-through, shelves, fridge and a sofa where people gather.
    add(0.9, 1, 2.6, w / 2 - 0.6, 0.5, -d + 2.2, '#c9b79c'); add(1, 0.07, 2.8, w / 2 - 0.65, 1.03, -d + 2.2, '#3a2a22'); add(0.8, 1.9, 0.8, w / 2 - 0.55, 0.95, -d + 0.55, '#d6d2c8')
    add(0.9, 0.45, 2.4, -w / 2 + 0.6, 0.24, -d + 2.6, '#7a3b35'); add(0.25, 0.95, 2.4, -w / 2 + 0.25, 0.48, -d + 2.6, '#6a302b')
    for (const y of [1.6, 2.1]) add(0.3, 0.05, 1.8, -w / 2 + 0.25, y, -d + 6, '#3a2a22')
    for (let i = 0; i < 9; i++) add(0.18, 0.25 + i % 3 * 0.05, 0.09, -w / 2 + 0.25, 1.77, -d + 5.3 + i * 0.16, ['#c23b2e', '#e2a03f', '#3e7f86'][i % 3])
    for (const [x, z] of [[-w / 2 + 0.7, -d + 0.8], [w / 2 - 0.7, -d + 4.4], [-w / 2 + 0.7, -4], [w / 2 - 0.6, -3.2]]) { add(0.05, 1.5, 0.05, x, 0.75, z, '#2a1c15'); lit({ geometry: new T.CylinderGeometry(0.15, 0.27, 0.32, 7), at: [x, 1.65, z], color: '#ffcf8a' }) }
    for (let i = 0; i < 26; i++) lit({ geometry: new T.OctahedronGeometry(0.045, 0), at: [(i / 25 - 0.5) * (w - 0.6), h - 0.28 - Math.abs(Math.sin(i / 25 * Math.PI * 3)) * 0.25, -4 - (i % 2) * 2.6], color: i % 3 ? '#ffd79a' : '#ff8a4c' })
    lit({ geometry: box(1.5, 0.95, 0.04), at: [-1.9, 1.7, -d + 0.12], color: '#23384f' })
    return []
  },
  underground(add, lit, v) {
    const { width: w, depth: d, height: h } = v.room
    add(w + 1, 0.3, d + 4, 0, h + 0.15, -d / 2 + 1, '#15121f')
    for (const s of [-1, 1]) add(0.3, h, d + 4, s * w / 2, h / 2, -d / 2 + 1, '#1d1930')
    for (let i = 0; i < 6; i++) { const z = -3 - i * 3.7; add(w, 0.34, 0.4, 0, h - 0.15, z, '#0e0c17'); for (const s of [-1, 1]) add(0.5, h, 0.5, s * (w / 2 - 0.45), h / 2, z, '#262040') }
    for (const x of [-3.2, 3.2]) add(0.3, 0.3, d, x, h - 0.45, -d / 2, '#2a2440')
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) lit({ geometry: box(0.05, 0.05, 2.6), at: [s * (w / 2 - 0.2), 2.75, -4.9 - i * 3.7], color: i % 2 ? '#6f7dff' : '#a06bff' })
    for (let i = 0; i < 3; i++) lit({ geometry: box(w * 0.55, 0.05, 0.05), at: [0, h - 0.38, -6.8 - i * 5.5], color: '#8b5cf6' })
    return [-6.7, -10.4, -14.1].flatMap(z => [-3, 0, 3].map(x => [x, h - 0.4, z]))
  },
  round(add, lit, v) {
    const { width: w, depth: d, height: h } = v.room
    add(w, 0.3, d * 1.5, 0, h, -d * 0.3, '#0d1418')
    for (const s of [-1, 1]) add(0.3, h, d * 1.5, s * w / 2, h / 2, -d * 0.3, '#13252c')
    add(w, h, 0.3, 0, h / 2, 12, '#13252c')
    for (const [r, y] of [[3.6, h - 0.9], [6.4, h - 0.5]]) { lit({ geometry: new T.TorusGeometry(r, 0.045, 4, 40), at: [0, y, -2.2], turn: [Math.PI / 2, 0, 0], color: r > 5 ? '#ff5f7e' : '#4fe0d0' }) }
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; add(0.24, 0.24, 0.24, Math.cos(a) * 5, h - 0.7, -2.2 + Math.sin(a) * 5, '#23343b') }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { add(1.3, 0.9 + i * 0.45, 9, s * (w / 2 - 0.9 - (3 - i) * 0.1), 0.2, -d * 0.4, '#1a333b') }
    return Array.from({ length: 10 }, (_, i) => { const a = Math.PI + i / 9 * Math.PI; return [Math.cos(a) * 5, h - 0.8, -2.2 + Math.sin(a) * 5] })
  },
  warehouse(add, lit, v) {
    const { width: w, depth: d, height: h } = v.room
    for (const s of [-1, 1]) {
      add(0.4, h, d + 6, s * w / 2, h / 2, -d / 2 + 2, '#2a1a26')
      add(w / 2 + 0.6, 0.25, d + 6, s * w / 4, h + 1.4, -d / 2 + 2, '#1c1420', [0, 0, -s * 0.15])
      for (let i = 0; i < 9; i++) { add(0.55, h, 0.4, s * (w / 2 - 0.45), h / 2, -3 - i * 7, '#4a2a30'); if (i < 8) lit({ geometry: box(0.06, 1.7, 3.4), at: [s * (w / 2 - 0.24), h - 2.6, -6.5 - i * 7], color: i % 2 ? '#40273a' : '#5e2f38' }) }
      add(1.5, 0.12, d - 8, s * (w / 2 - 1.4), 4.9, -d / 2 - 2, '#35202a'); add(0.06, 0.9, d - 8, s * (w / 2 - 2.1), 5.45, -d / 2 - 2, '#5a3038')
    }
    const hangs = []
    for (let i = 0; i < 6; i++) {
      const z = -5.5 - i * 8.5, y = i < 2 ? 6.6 + i * 0.7 : 8.6
      for (const dy of [0, 0.75]) add(w - 5, 0.1, 0.1, 0, y + dy, z, '#7a4a45')
      for (let k = 0; k < 22; k++) add(0.06, 0.98, 0.06, -(w - 6) / 2 + k * (w - 6) / 21, y + 0.37, z, '#63393a', [0, 0, k % 2 ? 0.75 : -0.75])
      for (const x of [-9, 9]) add(0.05, h - y, 0.05, x, (h + y) / 2 + 0.6, z, '#3b2329')
      if (i < 4) for (const x of [-10.5, -6.3, -2.1, 2.1, 6.3, 10.5]) { add(0.34, 0.42, 0.34, x, y - 0.3, z, '#19131b'); hangs.push([x, y - 0.5, z]) }
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) add(1.5, 1.05, 1.1, s * 9.4, 0.55 + i * 1.08, -3.4, i % 2 ? '#1a151c' : '#221b24')
    return hangs
  },
  festival(add, lit, v) {
    const { width: w, depth: d } = v.room, hangs = []
    const random = createRandom(9)
    for (const [x, z] of [[-27, -34], [27, -34], [-44, -88], [44, -88]]) {
      for (const [dx, dz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) add(0.22, 19, 0.22, x + dx, 9.5, z + dz, '#53617d')
      for (let y = 2; y < 19; y += 2.4) { add(3.2, 0.14, 0.14, x, y, z + 1.1, '#46536d', [0, 0, 0.7]); add(3.2, 0.14, 0.14, x, y, z + 1.1, '#46536d', [0, 0, -0.7]) }
      add(3.6, 4.6, 1.2, x, 15.5, z + 1.2, '#10141f'); lit({ geometry: box(2.6, 0.3, 0.2), at: [x, 18.6, z + 1.4], color: '#ff9d5c' })
      hangs.push([x, 18.5, z + 1.2], [x - Math.sign(x) * 1.5, 18.5, z + 1.2])
    }
    // Hills, tents, flags and a wheel give the dark field a far edge.
    for (let i = 0; i < 16; i++) add(34, 9 + random.next() * 15, 22, -190 + i * 25, 1, -d - 30 - random.next() * 24, '#101c33', [0, random.next(), 0])
    for (let i = 0; i < 12; i++) { const x = -88 + i * 16; lit({ geometry: new T.ConeGeometry(4, 4.4, 4), at: [x, 3, -d - 4], turn: [0, 0.78, 0], color: ['#6b3a55', '#5b4a78', '#7a5140'][i % 3] }) }
    lit({ geometry: new T.TorusGeometry(12, 0.22, 4, 30), at: [48, 14, -d - 8], color: '#ff6f91' }); for (let i = 0; i < 8; i++) lit({ geometry: box(24, 0.12, 0.12), at: [48, 14, -d - 8], turn: [0, 0, i * Math.PI / 8], color: '#7d4a78' })
    for (let i = 0; i < 14; i++) { const x = -34 + random.next() * 68, z = -18 - random.next() * 70; add(0.05, 5.5, 0.05, x, 2.75, z, '#8b94ab'); lit({ geometry: box(1.3, 0.75, 0.04), at: [x + 0.65, 5.1, z], color: ['#ff9d5c', '#ff3d81', '#5fb4ff', '#ffd23f'][i % 4] }) }
    for (let i = 0; i < 260; i++) { const a = random.range(-1.5, 1.5), up = random.range(0.12, 1.1), r = 340; lit({ geometry: new T.OctahedronGeometry(random.range(0.35, 0.95), 0), at: [Math.sin(a) * Math.cos(up) * r, Math.sin(up) * r, -Math.cos(a) * Math.cos(up) * r], color: '#c8d6f5', far: true }) }
    for (const s of [-1, 1]) { add(1.3, 13, 1.3, s * 9.5, 6.5, 0.4, '#1b2338'); for (let i = 0; i < 5; i++) hangs.push([s * (9.5 + i * 0.6), 7 + i * 1.2, -0.6]) }
    add(20, 0.9, 1.2, 0, 13, 0.4, '#1b2338')
    for (const s of [-1, 1]) add(8.5, 1.05, 0.1, s * 5.6, 0.52, -1.75, '#6d7891')
    return hangs
  }
}

const beamMaterial = () => new T.ShaderMaterial({
  transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { power: { value: 1 } },
  vertexShader: `attribute vec3 tint; varying vec3 vTint; varying float along; varying vec3 vNormal2; varying vec3 vEye;
    void main() { along = -position.y; vTint = tint; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vNormal2 = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * vec3(normal.x, 0., normal.z)); vEye = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform float power; varying vec3 vTint; varying float along; varying vec3 vNormal2; varying vec3 vEye;
    void main() { float soft = pow(abs(dot(normalize(vNormal2), vEye)), 1.7); float fade = pow(1. - along, 1.6); gl_FragColor = vec4(vTint * soft * fade * power, 1.); }`
})

export function buildRoom(venue) {
  const group = new T.Group(), { depth, width, height } = venue.room, open = venue.id === 'festival', { colors } = venue
  const desk = booth(venue), parts = [...desk.parts], lit = [...desk.lit], far = []
  const add = (w, h, d, x, y, z, color, turn) => parts.push({ geometry: box(w, h, d), at: [x, y, z], color, turn })
  const light = (...items) => { for (const i of items) (i.far ? far : lit).push(i) }
  const hangs = BUILD[venue.id](add, light, venue)
  // The back wall, with the door the intro comes through. The festival has a gate instead.
  const doorW = 2.2, doorH = 2.7, wall = { house: '#8a5a3c', underground: '#1d1930', round: '#13252c', warehouse: '#2a1a26', festival: '#24304c' }[venue.id], span = open ? 22 : width, tall = open ? 7 : height + (venue.id === 'warehouse' ? 1.5 : 0)
  for (const s of [-1, 1]) add((span - doorW) / 2, tall, 0.3, s * (span + doorW) / 4, tall / 2, -depth, wall)
  add(doorW, tall - doorH, 0.3, 0, doorH + (tall - doorH) / 2, -depth, wall)
  light({ geometry: box(0.9, 0.2, 0.08), at: [0, doorH + 0.22, -depth + 0.2], color: '#4be08a' })
  // The wall behind the booth, seen only on the way in.
  if (!open && venue.id !== 'round') { add(width, tall, 0.3, 0, tall / 2, 3.6, wall); for (const s of [-1, 1]) { add(1.1, Math.min(2.6, height - 0.5), 0.8, s * 2.6, Math.min(2.6, height - 0.5) / 2, 1.6, '#151219'); light({ geometry: box(0.08, Math.min(2.4, height - 0.7), 0.05), at: [s * 1.8, height / 2, 3.42], color: colors.accent }) } }
  // The street side: a lit doorway, a sign and a lamp.
  light(...slashes(0, Math.min(tall - 0.55, doorH + 1.15), -depth - 0.25, open ? 1.7 : height < 4 ? 0.42 : 1.5, colors.accent, -1))
  for (const s of [-1, 1]) { light({ geometry: box(0.07, doorH, 0.1), at: [s * doorW / 2, doorH / 2, -depth - 0.2], color: colors.glow }); add(0.1, 1.05, 0.1, s * 1.9, 0.52, -depth - 3.4, '#77707c'); add(0.1, 1.05, 0.1, s * 1.9, 0.52, -depth - 6, '#77707c'); add(0.05, 0.05, 2.6, s * 1.9, 0.95, -depth - 4.7, '#a33b30') }
  light({ geometry: box(doorW, 0.07, 0.1), at: [0, doorH, -depth - 0.2], color: colors.glow })

  group.add(new T.Mesh(merge(parts), solid()), new T.Mesh(merge(lit), glowing()))
  if (far.length) { const sky = new T.Mesh(merge(far), new T.MeshBasicMaterial({ vertexColors: true, fog: false })); group.add(sky) }
  const ground = new T.Mesh(new T.PlaneGeometry(open ? 420 : width + 30, depth + (open ? 160 : 40)).rotateX(-Math.PI / 2).translate(0, 0, -depth / 2 - (open ? 30 : 4)), new T.MeshLambertMaterial({ color: { house: '#6d452b', underground: '#1a1728', round: '#142128', warehouse: '#2c2027', festival: '#1c2b30' }[venue.id] }))
  group.add(ground)

  // The amber heart of the room: a soft glow behind the slash sign on the far wall.
  const signY = open ? 27 : Math.min(height - 1, height * 0.62 + (height < 5 ? 0.5 : 0)), signSize = open ? 13 : height < 5 ? 0.7 : height < 8 ? 1.7 : 4.2
  const glowMaterial = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { tint: { value: new T.Color(colors.accent) }, core: { value: new T.Color(colors.glow) }, power: { value: 0 } },
    vertexShader: 'varying vec2 at; void main() { at = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 tint; uniform vec3 core; uniform float power; varying vec2 at; void main() { float r = length(at); float f = pow(max(0., 1. - r), 2.2); gl_FragColor = vec4((tint * f * .75 + core * pow(f, 2.5) * .8) * power, 1.); }'
  })
  const glowSize = signSize * (open ? 13 : 9), glow = new T.Mesh(new T.PlaneGeometry(glowSize * 1.5, glowSize).translate(0, signY * 0.75, -depth + 1.2), glowMaterial)
  glow.renderOrder = 1
  const sign = new T.Mesh(merge([...slashes(0, signY, 0, signSize, '#ffffff'), ...(height < 5 ? [] : [{ geometry: new T.TorusGeometry(signSize * 1.15, signSize * 0.035, 4, 44), at: [0, signY, 0], color: '#ffffff' }])]).translate(0, 0, -depth + 0.7), new T.MeshBasicMaterial({ vertexColors: true, fog: false, color: colors.glow }))
  group.add(glow, sign)

  let beams = null
  if (hangs.length) {
    // Tip at the lamp, opening downward, one unit long.
    const cone = new T.CylinderGeometry(0.035, 1, 1, 14, 1, true).translate(0, -0.5, 0)
    beams = new T.InstancedMesh(cone, beamMaterial(), hangs.length)
    const tints = new Float32Array(hangs.length * 3), c = new T.Color()
    hangs.forEach((_, i) => { c.set([colors.glow, colors.accent, colors.glow][i % 3]); tints.set([c.r, c.g, c.b], i * 3) })
    cone.setAttribute('tint', new T.InstancedBufferAttribute(tints, 3))
    beams.instanceMatrix.setUsage(T.DynamicDrawUsage); beams.frustumCulled = false; beams.renderOrder = 2
    group.add(beams)
  }
  const m = new T.Matrix4(), q = new T.Quaternion(), euler = new T.Euler(), at = new T.Vector3(), scale = new T.Vector3()
  let phase = 0
  return {
    group,
    // Beams drift in a groove, gather upward while the room waits, and open out on a drop.
    update(dt, room, light, reduced) {
      glowMaterial.uniforms.power.value = light * (0.3 + room.energy * 0.6 + room.release * 0.4 - room.anticipation * 0.2)
      if (!beams) return
      const waiting = room.anticipation * (1 - room.release), open_ = room.release
      phase += dt * (reduced ? 0.06 : 0.2 + room.energy * 0.22 + open_ * 0.3)
      const long = open ? 52 : height < 5 ? 5.5 : height < 8 ? 9 : 15
      hangs.forEach(([x, y, z], i) => {
        const side = Math.sign(x) || (i % 2 ? 1 : -1), sweep = Math.sin(phase + i * 0.7) * (0.5 + 0.25 * open_)
        const tilt = open ? 1.9 + Math.sin(phase * 0.8 + i) * 0.4 : 0.28 + waiting * 1.1 + Math.cos(phase * 0.9 + i * 0.5) * 0.24
        euler.set(tilt * (open && z > -2 ? -1 : 1), 0, (sweep + side * 0.18) * (1 - waiting * 0.6))
        scale.set(long * 0.085 * (1 + open_ * 0.35), long, long * 0.085 * (1 + open_ * 0.35))
        beams.setMatrixAt(i, m.compose(at.set(x, y, z), q.setFromEuler(euler), scale))
      })
      beams.instanceMatrix.needsUpdate = true
      beams.material.uniforms.power.value = light * (0.16 + room.energy * 0.3 + open_ * 0.4 - waiting * 0.12)
    }
  }
}
