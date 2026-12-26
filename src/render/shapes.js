import * as T from '../../vendor/three.js'

const color = new T.Color()

// Merges shapes into one faceted, vertex-colored geometry.
export function merge(parts, extra = {}) {
  const position = [], colors = [], more = Object.fromEntries(Object.keys(extra).map(k => [k, []]))
  for (const part of parts) {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
    const m = new T.Matrix4().compose(new T.Vector3(...(part.at ?? [0, 0, 0])), new T.Quaternion().setFromEuler(new T.Euler(...(part.turn ?? [0, 0, 0]))), new T.Vector3(...(part.scale ?? [1, 1, 1])))
    g.applyMatrix4(m)
    const p = g.attributes.position
    color.set(part.color ?? '#ffffff')
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i)); colors.push(color.r, color.g, color.b)
      for (const k in extra) more[k].push(...extra[k](part, p.getX(i), p.getY(i), p.getZ(i)))
    }
    g.dispose(); part.geometry.dispose()
  }
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3))
  out.setAttribute('color', new T.BufferAttribute(new Float32Array(colors), 3))
  for (const k in extra) out.setAttribute(k, new T.BufferAttribute(new Float32Array(more[k]), more[k].length / (position.length / 3)))
  out.computeVertexNormals()
  return out
}

export const box = (w, h, d) => new T.BoxGeometry(w, h, d)
// A limb from y=0 to y=1, thicker at the start.
export const limb = (start, end, sides = 6) => new T.CylinderGeometry(end, start, 1, sides, 1).translate(0, 0.5, 0)

export function headShape() {
  const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), jaw = y < 0 ? 1 + y * 0.3 : 1
    // Flatten the front so the face sits on it, and narrow the jaw.
    p.setXYZ(i, x * 0.118 * jaw, y * 0.15, Math.min(z, 0.86) * 0.128 * (y < 0 ? 1 + y * 0.1 : 1))
  }
  return g
}

export function faceShape(happy) {
  const white = '#f4efe8', dark = '#17100f', parts = []
  for (const s of [-1, 1]) {
    parts.push({ geometry: box(0.036, happy ? 0.02 : 0.024, 0.012), at: [s * 0.045, 0.018, 0.112], color: white },
      { geometry: box(0.017, 0.02, 0.012), at: [s * 0.043, 0.018, 0.116], color: dark },
      { geometry: box(0.046, 0.011, 0.014), at: [s * 0.046, happy ? 0.056 : 0.044, 0.112], turn: [0, 0, s * (happy ? -0.07 : 0.03)], color: '#241613' })
  }
  if (happy) parts.push({ geometry: box(0.066, 0.026, 0.012), at: [0, -0.066, 0.1], color: '#5c1d1d' }, { geometry: box(0.06, 0.012, 0.014), at: [0, -0.057, 0.101], color: white })
  else parts.push({ geometry: box(0.046, 0.01, 0.012), at: [0, -0.066, 0.1], color: '#6d2b28' })
  return merge(parts)
}
export const noseShape = () => new T.ConeGeometry(0.02, 0.045, 4).rotateX(0.25).translate(0, -0.012, 0.12)

const cap = (r, squash, from = -0.02) => {
  const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    // Hairline: high at the forehead, low at the back.
    const floor = z > 0.2 ? 0.07 : from - 0.05
    p.setXYZ(i, x * r, Math.max(floor, y * r * squash), z * r - 0.012)
  }
  return g
}
export const HAIR = [
  () => merge([{ geometry: cap(0.137, 1.2) }]),
  () => merge([{ geometry: cap(0.141, 1.2) }, { geometry: box(0.24, 0.25, 0.07), at: [0, -0.07, -0.1] }, { geometry: box(0.04, 0.22, 0.11), at: [-0.122, -0.05, -0.02] }, { geometry: box(0.04, 0.22, 0.11), at: [0.122, -0.05, -0.02] }]),
  () => merge([0, 1, 2, 3, 4].map(i => ({ geometry: new T.ConeGeometry(0.05, 0.2 - Math.abs(i - 1.5) * 0.015, 4), at: [0, 0.2 - (i - 1) ** 2 * 0.014, 0.075 - i * 0.05], turn: [-0.2 - i * 0.16, 0, 0] }))),
  () => merge([{ geometry: cap(0.137, 1.18) }, { geometry: new T.IcosahedronGeometry(0.068, 0), at: [0, 0.2, -0.05] }]),
  () => merge([{ geometry: cap(0.146, 1.3, 0.03) }, { geometry: box(0.27, 0.04, 0.26), at: [0, 0.075, -0.005] }]),
  () => merge([{ geometry: cap(0.144, 1.1, 0.03) }, { geometry: box(0.19, 0.018, 0.14), at: [0, 0.075, 0.16], turn: [0.12, 0, 0] }]),
  () => merge([{ geometry: new T.IcosahedronGeometry(0.2, 1), at: [0, 0.1, -0.05], scale: [1, 0.92, 0.88] }])
]
export const torsoShape = () => {
  const g = new T.CylinderGeometry(0.205, 0.15, 1, 8, 2).rotateY(Math.PI / 8).translate(0, 0.5, 0), p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * 0.62)
  return g
}
export const phoneShape = () => merge([
  { geometry: box(0.085, 0.17, 0.012), color: '#14131a' }, { geometry: box(0.074, 0.15, 0.004), at: [0, 0, -0.008], color: '#9fc6ff' },
  { geometry: box(0.018, 0.018, 0.006), at: [-0.024, 0.06, 0.008], color: '#fff6df' }
])
