import * as T from '../../vendor/three.js'
import { POSE } from '../sim/crowd.js'
import { createRandom } from '../sim/random.js'
import { faceShape, HAIR, headShape, limb, noseShape, phoneShape, torsoShape, box } from './shapes.js'

const [BOUNCE, SWAY, ARMS, JUMP, PHONE, TURN, WALK, NOD, SLUMP, SMILE] = POSE.map((_, i) => i)
const SKIN = ['#8d5a3b', '#c68863', '#e6b18f', '#f0c8a8', '#5f3a27', '#a86f4b']
const TOPS = ['#e8e1d6', '#c23b2e', '#2f4f7f', '#e2a03f', '#2c2b33', '#6f8f6a', '#b45f8d', '#d8d3e8', '#3e7f86', '#7a4a2f', '#f07b4f', '#4b3f73']
const LEGS = ['#23242e', '#39485f', '#5b5148', '#1b1a20', '#6d6a63', '#324035']
const HAIRS = ['#1a1210', '#3a2318', '#6b3d22', '#b98644', '#15131a', '#7a2f1f']
// Fixed looks, so the same faces are recognizable from one set to the next.
const LOOKS = {
  Mara: { skin: '#e6b18f', top: '#17161d', legs: '#23242e', hair: '#39e08a', style: 2, sleeve: false, shoes: '#e8e1d6' },
  Otis: { skin: '#5f3a27', top: '#ff7a2f', legs: '#39485f', hair: '#ffd23f', style: 4, sleeve: true, shoes: '#f4efe8' },
  June: { skin: '#c68863', top: '#f4efe8', legs: '#1b1a20', hair: '#15131a', style: 1, sleeve: true, shoes: '#c23b2e' },
  Dez: { skin: '#8d5a3b', top: '#28b5c9', legs: '#5b5148', hair: '#c23b2e', style: 5, sleeve: false, shoes: '#f4efe8' },
  Pilar: { skin: '#a86f4b', top: '#e84f8a', legs: '#324035', hair: '#1a1210', style: 6, sleeve: false, shoes: '#ffd23f' }
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const mix = (a, b, t) => a + (b - a) * t
const tau = Math.PI * 2

export function createPeople(room, limit) {
  const count = Math.min(limit, room.count), group = new T.Group(), random = createRandom(41), color = new T.Color()
  const shared = new T.MeshLambertMaterial({ flatShading: true }), painted = new T.MeshLambertMaterial({ flatShading: true, vertexColors: true })
  const bright = new T.MeshBasicMaterial({ vertexColors: true })
  const mesh = (geometry, material, n) => {
    const m = new T.InstancedMesh(geometry, material, n)
    m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false
    group.add(m)
    return m
  }
  const part = {
    torso: mesh(torsoShape(), shared, count), hips: mesh(box(0.27, 0.17, 0.18), shared, count), neck: mesh(limb(0.05, 0.045, 5), shared, count),
    head: mesh(headShape(), shared, count), nose: mesh(noseShape(), shared, count), calm: mesh(faceShape(false), painted, count), happy: mesh(faceShape(true), painted, count),
    upper: mesh(limb(0.058, 0.045), shared, count * 2), fore: mesh(limb(0.045, 0.034, 5), shared, count * 2), hand: mesh(new T.IcosahedronGeometry(0.048, 0), shared, count * 2),
    thigh: mesh(limb(0.088, 0.066), shared, count * 2), shin: mesh(limb(0.062, 0.045, 5), shared, count * 2), shoe: mesh(box(0.095, 0.075, 0.24), shared, count * 2),
    phone: mesh(phoneShape(), bright, count),
    shadow: mesh(new T.CircleGeometry(0.3, 8).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.42, depthWrite: false }), count)
  }
  const looks = room.agents.slice(0, count).map(a => LOOKS[a.name] ?? {
    skin: random.pick(SKIN), top: random.pick(TOPS), legs: random.pick(LEGS), hair: random.pick(HAIRS), style: random.pick([0, 0, 1, 1, 3, 4, 5, 6]), sleeve: random.next() < 0.45, shoes: random.pick(['#e8e1d6', '#1b1a20', '#c23b2e'])
  })
  const hair = HAIR.map((shape, style) => {
    const people = looks.map((l, i) => l.style === style ? i : -1).filter(i => i >= 0)
    if (!people.length) return null
    const m = mesh(shape(), shared, people.length)
    people.forEach((i, slot) => { m.setColorAt(slot, color.set(looks[i].style === 4 || looks[i].style === 5 ? (LOOKS[room.agents[i].name] ? looks[i].hair : TOPS[i % TOPS.length]) : looks[i].hair)); looks[i].slot = slot })
    return m
  })
  looks.forEach((l, i) => {
    const paint = (m, slot, c) => m.setColorAt(slot, color.set(c))
    paint(part.torso, i, l.top); paint(part.hips, i, l.legs)
    for (const p of ['neck', 'head', 'nose']) paint(part[p], i, l.skin)
    for (const s of [0, 1]) {
      paint(part.upper, i * 2 + s, l.top); paint(part.fore, i * 2 + s, l.sleeve ? l.top : l.skin); paint(part.hand, i * 2 + s, l.skin)
      paint(part.thigh, i * 2 + s, l.legs); paint(part.shin, i * 2 + s, l.legs); paint(part.shoe, i * 2 + s, l.shoes)
    }
  })

  // Writes a basis straight into the instance buffer. Allocating matrices here would stutter.
  const put = (m, i, ox, oy, oz, ax, ay, az, bx, by, bz, cx, cy, cz) => {
    const e = m.instanceMatrix.array, k = i * 16
    e[k] = ax; e[k + 1] = ay; e[k + 2] = az; e[k + 3] = 0; e[k + 4] = bx; e[k + 5] = by; e[k + 6] = bz; e[k + 7] = 0
    e[k + 8] = cx; e[k + 9] = cy; e[k + 10] = cz; e[k + 11] = 0; e[k + 12] = ox; e[k + 13] = oy; e[k + 14] = oz; e[k + 15] = 1
  }
  let px = 0, pz = 0, cos = 1, sin = 0, size = 1
  // Local axes: x to the person's left, y up, z the way they face.
  const wx = (x, z) => px + (x * cos + z * sin) * size, wz = (x, z) => pz + (-x * sin + z * cos) * size
  const bone = (m, i, x1, y1, z1, x2, y2, z2) => {
    const ax = wx(x1, z1), ay = y1 * size, az = wz(x1, z1), bx = wx(x2, z2) - ax, by = y2 * size - ay, bz = wz(x2, z2) - az
    const length = Math.hypot(bx, by, bz) || 1, ux = bx / length, uy = by / length, uz = bz / length
    let sx = cos - ux * (cos * ux - sin * uz), sy = -uy * (cos * ux - sin * uz), sz = -sin - uz * (cos * ux - sin * uz)
    const n = size / (Math.hypot(sx, sy, sz) || 1)
    sx *= n; sy *= n; sz *= n
    put(m, i, ax, ay, az, sx, sy, sz, bx, by, bz, sy * uz - sz * uy, sz * ux - sx * uz, sx * uy - sy * ux)
  }
  // A block that keeps the person's heading, with pitch and roll.
  const block = (m, i, x, y, z, pitch, roll, yaw = 0, scale = 1) => {
    const s = size * scale, h = Math.atan2(sin, cos) + yaw, ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll)
    const X = [ch, 0, -sh], Z = [sh * cp, -sp, ch * cp], Y = [sh * sp, cp, ch * sp]
    put(m, i, wx(x, z), y * size, wz(x, z), (X[0] * cr + Y[0] * sr) * s, Y[1] * sr * s, (X[2] * cr + Y[2] * sr) * s, (Y[0] * cr - X[0] * sr) * s, Y[1] * cr * s, (Y[2] * cr - X[2] * sr) * s, Z[0] * s, Z[1] * s, Z[2] * s)
  }
  const none = (m, i) => { const k = i * 16; m.instanceMatrix.array.fill(0, k, k + 16) }
  // Two-bone reach. Returns the middle joint, bent toward the pole direction.
  const joint = [0, 0, 0]
  const reach = (ax, ay, az, bx, by, bz, l1, l2, polX, polY, polZ) => {
    let dx = bx - ax, dy = by - ay, dz = bz - az
    const far = Math.min(Math.hypot(dx, dy, dz), (l1 + l2) * 0.998) || 0.001, real = Math.hypot(dx, dy, dz) || 0.001
    dx /= real; dy /= real; dz /= real
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)), d = polX * dx + polY * dy + polZ * dz
    let qx = polX - dx * d, qy = polY - dy * d, qz = polZ - dz * d
    const n = Math.hypot(qx, qy, qz) || 1
    joint[0] = ax + dx * along + qx / n * out; joint[1] = ay + dy * along + qy / n * out; joint[2] = az + dz * along + qz / n * out
  }

  const values = new Float32Array(POSE.length), stride = new Float32Array(count)
  function update(alpha, dt, reduced) {
    const { pose, previousPose, place, previousPlace, agents } = room
    const beat = room.beat, motion = reduced ? 0.3 : 1, t = room.t + alpha / 30
    for (let i = 0; i < count; i++) {
      const a = agents[i], look = looks[i], k = i * 3
      for (let j = 0; j < POSE.length; j++) values[j] = mix(previousPose[i * POSE.length + j], pose[i * POSE.length + j], alpha)
      if (a.state === 'away') { for (const m of Object.values(part)) { none(m, i); if (m.count === count * 2) none(m, i + count) } none(hair[look.style], look.slot); continue }
      px = mix(previousPlace[k], place[k], alpha); pz = mix(previousPlace[k + 1], place[k + 1], alpha)
      let turn = place[k + 2] - previousPlace[k + 2]
      turn = Math.atan2(Math.sin(turn), Math.cos(turn))
      const heading = previousPlace[k + 2] + turn * alpha
      cos = Math.cos(heading); sin = Math.sin(heading); size = a.size

      const walk = values[WALK], v = values, tempo = beat + a.offset * 1.4, u = ((tempo % 1) + 1) % 1
      const down = (0.5 + 0.5 * Math.cos(u * tau)) * v[BOUNCE] * 0.085 * motion
      const side = Math.sin(tempo * Math.PI + (a.look > 0.5 ? Math.PI : 0)) * v[SWAY] * 0.075 * motion + Math.sin(t * 0.7 + i) * 0.012
      // Take off just after the beat, land just before the next, knees bent at both ends.
      const air = u > 0.2 && u < 0.88 ? (u - 0.2) / 0.68 : -1, rise = air < 0 ? 0 : 4 * air * (1 - air) * 0.3 * v[JUMP] * motion
      const squat = air < 0 ? v[JUMP] * 0.13 * motion : 0
      const lean = v[SLUMP] * 0.16 + v[BOUNCE] * 0.05 + v[JUMP] * 0.05
      const hipY = 0.93 - down - squat - v[SLUMP] * 0.025 + rise, hipX = side, hipZ = -down * 0.5 - squat * 0.4
      const chestY = hipY + 0.5, chestX = side * 1.35, chestZ = hipZ + lean * 0.5

      bone(part.torso, i, hipX, hipY, hipZ, chestX, chestY, chestZ)
      block(part.hips, i, hipX, hipY - 0.01, hipZ, 0, side * 0.6)

      if (walk > 0.05) stride[i] += dt * 7.2
      for (const s of [0, 1]) {
        const sign = s ? 1 : -1, n = i * 2 + s, step = stride[i] + s * Math.PI
        const lifting = v[SWAY] > 0.5 && !walk ? Math.max(0, Math.sin(tempo * Math.PI + s * Math.PI)) * (v[SWAY] - 0.5) * 0.12 * motion : 0
        const footX = sign * (0.12 + 0.03 * v[BOUNCE]), footZ = 0.02 + sign * 0.03 * a.look + Math.sin(step) * 0.24 * walk
        const footY = 0.085 + rise + Math.max(0, Math.cos(step)) * 0.1 * walk + lifting
        const hx = hipX + sign * 0.085, hy = hipY - 0.05
        reach(hx, hy, hipZ, footX, footY, footZ, 0.42, 0.43, sign * 0.18, 0, 1)
        const [kx, ky, kz] = joint
        bone(part.thigh, n, hx, hy, hipZ, kx, ky, kz)
        bone(part.shin, n, kx, ky, kz, footX, footY, footZ)
        block(part.shoe, n, footX, footY - 0.045, footZ + 0.05, rise > 0.02 ? 0.35 : 0, 0, sign * 0.18)

        // Hands blend from hanging, to dancing, to raised, to holding a phone.
        const first = (a.id + s) % 2 === 0, swing = Math.sin(tempo * Math.PI * (a.look > 0.6 ? 2 : 1) + s * Math.PI)
        const raise = first ? smooth(0.15, 0.6, v[ARMS]) : smooth(0.62, 0.95, v[ARMS]), dance = smooth(0.1, 0.7, v[BOUNCE]) * (1 - walk), film = first ? v[PHONE] : v[PHONE] * (a.look > 0.72 ? 1 : 0), chat = v[TURN] * (first ? 0.7 : 0.25)
        let x = sign * 0.25, y = -0.5, z = 0.05 - Math.sin(step) * 0.16 * walk
        x = mix(x, sign * (0.19 + 0.05 * swing), dance); y = mix(y, -0.22 + 0.075 * swing * motion, dance); z = mix(z, 0.27, dance)
        x = mix(x, sign * 0.17, chat); y = mix(y, -0.17 + 0.05 * Math.sin(t * 3.1 + i), chat); z = mix(z, 0.3, chat)
        x = mix(x, sign * (0.24 + a.look * 0.1) + Math.sin(tempo * Math.PI) * 0.07 * motion, raise); y = mix(y, 0.5 - down * 0.5 + 0.03 * swing * motion, raise); z = mix(z, 0.1, raise)
        x = mix(x, (a.look > 0.72 ? sign * 0.045 : sign * 0.1), film); y = mix(y, 0.2 + 0.18 * a.look, film); z = mix(z, 0.36, film)
        const sx = chestX + sign * 0.2, sy = chestY - 0.05 + raise * 0.03, tx = chestX + x, ty = chestY + y, tz = chestZ + z
        reach(sx, sy, chestZ, tx, ty, tz, 0.285, 0.275, sign * (0.3 + 0.45 * raise), -0.8 + raise * 0.6, -0.55 * (1 - raise))
        const [ex, ey, ez] = joint
        // The hand sits where the arm actually ends, so it can never drift off the wrist.
        const dx = tx - ex, dy = ty - ey, dz = tz - ez, l = 0.275 / (Math.hypot(dx, dy, dz) || 1), gx = ex + dx * l, gy = ey + dy * l, gz = ez + dz * l
        bone(part.upper, n, sx, sy, chestZ, ex, ey, ez)
        bone(part.fore, n, ex, ey, ez, gx, gy, gz)
        block(part.hand, n, gx, gy, gz, 0, 0)
        if (first) { if (v[PHONE] > 0.25) block(part.phone, i, gx, gy + 0.075, gz + 0.045, -0.12, 0, 0, smooth(0.25, 0.6, v[PHONE])); else none(part.phone, i) }
      }

      const nod = Math.max(0, Math.cos(u * tau)) * v[NOD] * 0.2 * motion + v[SLUMP] * 0.3 - v[PHONE] * 0.03
      const headY = chestY + 0.235 - v[SLUMP] * 0.02, headZ = chestZ + 0.03 + lean * 0.25 + nod * 0.08, headX = chestX + side * 0.25, tilt = side * 0.8, glance = Math.sin(t * 0.31 + i * 2.4) * 0.16 * (1 - v[PHONE])
      bone(part.neck, i, chestX, chestY - 0.04, chestZ, headX, headY - 0.06, headZ - 0.01)
      const scale = 1.1
      for (const m of [part.head, part.nose]) block(m, i, headX, headY, headZ, nod, tilt, glance, scale)
      const happy = v[SMILE] > 0.45
      block(happy ? part.happy : part.calm, i, headX, headY, headZ, nod, tilt, glance, scale); none(happy ? part.calm : part.happy, i)
      block(hair[look.style], look.slot, headX, headY, headZ, nod, tilt, glance, scale)
      const e = part.shadow.instanceMatrix.array, q = i * 16, spread = 1 - rise
      e.fill(0, q, q + 16); e[q] = e[q + 10] = spread; e[q + 5] = 1; e[q + 12] = px; e[q + 13] = 0.012; e[q + 14] = pz; e[q + 15] = 1
    }
    for (const m of group.children) m.instanceMatrix.needsUpdate = true
  }
  return { group, count, update }
}
