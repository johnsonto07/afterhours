import * as T from '../../vendor/three.js'
import { WAVE } from '../sim/crowd.js'
import { createRandom } from '../sim/random.js'
import { box, merge } from './shapes.js'

const TOPS = ['#e8e1d6', '#c23b2e', '#2f4f7f', '#e2a03f', '#2c2b33', '#6f8f6a', '#b45f8d', '#3e7f86', '#7a4a2f', '#4b3f73', '#24232b', '#34313d']

// One person in about 40 triangles. `low` holds the arms-down position, `who` tells people
// in a shared cluster apart, and the vertex shader moves everyone from the room's energy wave.
function person(x, z, who, simple) {
  const parts = [
    { geometry: new T.CylinderGeometry(0.21, 0.15, 0.85, 4, 1, true), at: [x, 1.0, z], kind: 0, who },
    { geometry: new T.OctahedronGeometry(0.165, 0), at: [x, 1.6, z], kind: 1, who }
  ]
  if (!simple) parts.push({ geometry: box(0.24, 0.62, 0.14), at: [x, 0.31, z], kind: 2, who })
  for (const s of [-1, 1]) parts.push({ geometry: new T.CylinderGeometry(0.035, 0.05, 0.62, 3, 1, true), at: [x + s * 0.23, 1.62, z + 0.04], turn: [0.12, 0, -s * 0.12], kind: 3 + (s > 0 ? 1 : 0), who, pivot: 1.32 })
  return parts
}
const attributes = {
  kind: p => [p.kind], who: p => [p.who],
  low: (p, x, y, z) => p.kind > 2 ? [x + (p.kind === 3 ? 0.02 : -0.02), p.pivot - (y - p.pivot) * 0.92, z + 0.06] : [x, y, z]
}

export function createDeepCrowd({ spots, clusters, seed = 5, shades }) {
  const group = new T.Group(), random = createRandom(seed), color = new T.Color()
  const uniforms = { wave: { value: new Float32Array(WAVE) }, beat: { value: 0 }, motion: { value: 1 }, clock: { value: 0 }, lift: { value: new T.Color(shades.glow) } }
  const material = new T.MeshLambertMaterial({ flatShading: true, side: T.DoubleSide })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float kind; attribute float who; attribute vec3 low; attribute vec3 trait;
        uniform float wave[${WAVE}]; uniform float beat; uniform float motion; uniform float clock; varying float vKind; varying float vSkin;`)
      .replace('#include <begin_vertex>', `
        float self = fract(trait.x + who * 0.618);
        float power = wave[int(clamp(trait.y, 0., ${WAVE - 1}.))];
        float up = smoothstep(self * .55 + .42, self * .55 + .56, power + sin(clock * .23 + self * 40.) * .07);
        if (kind > 3.5) up *= step(.45, fract(self * 7.3));
        vec3 transformed = mix(low, position, up);
        float turn = beat + self * .12;
        float hop = abs(sin(turn * 3.14159)) * smoothstep(.35, 1., power) * (.05 + .22 * step(.45, self) * smoothstep(.7, 1.05, power));
        float held = smoothstep(.0, .5, transformed.y);
        transformed.y += (hop - .05 * power * (1. - hop)) * motion * held * trait.z;
        transformed.x += sin(turn * 3.14159 + self * 6.28) * .06 * (.3 + power) * motion * held;
        if (kind > 2.5) transformed.x += sin(turn * 3.14159) * .1 * up * motion * (transformed.y - 1.3);
        vKind = kind; vSkin = fract(self * 3.7);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind; varying float vSkin;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vKind > .5 && vKind < 1.5) diffuseColor.rgb = mix(vec3(.14, .06, .035), vec3(.72, .42, .27), vSkin);
        else if (vKind > 1.5 && vKind < 2.5) diffuseColor.rgb *= .25;
        else if (vKind > 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.14, .06, .035), vec3(.72, .42, .27), vSkin), step(.5, fract(vSkin * 5.)));`)
  }
  const fill = (geometry, list) => {
    if (!list.length) return null
    const m = new T.InstancedMesh(geometry, material, list.length), trait = new Float32Array(list.length * 3), at = new T.Matrix4(), turn = new T.Quaternion(), up = new T.Vector3(0, 1, 0), one = new T.Vector3()
    list.forEach((s, i) => {
      const heading = Math.atan2(-s.x, -s.z + 0.6) + random.range(-0.3, 0.3), scale = random.range(0.92, 1.08)
      m.setMatrixAt(i, at.compose(new T.Vector3(s.x, s.y ?? 0, s.z), turn.setFromAxisAngle(up, heading), one.setScalar(scale)))
      m.setColorAt(i, color.set(random.pick(TOPS)))
      const distance = Math.hypot(s.x, s.z)
      trait.set([random.next(), Math.min(WAVE - 1, distance * 0.075 / 0.12 * (distance > 40 ? 0.55 : 1)), 1], i * 3)
    })
    geometry.setAttribute('trait', new T.InstancedBufferAttribute(trait, 3))
    m.frustumCulled = false
    group.add(m)
    return m
  }
  const single = fill(merge(person(0, 0, 0), attributes), spots)
  const places = [[0, 0], [0.8, 0.25], [-0.75, 0.3], [0.35, 0.95], [-0.45, 1.1], [1.15, 1.0]]
  const many = fill(merge(places.flatMap(([x, z], i) => person(x, z, i + 1, true)), attributes), clusters)
  const full = [single?.count ?? 0, many?.count ?? 0]
  return {
    group, people: full[0] + full[1] * places.length,
    // Spots are shuffled, so drawing fewer thins the crowd evenly.
    density(share) { if (single) single.count = Math.round(full[0] * share); if (many) many.count = Math.round(full[1] * share) },
    update(room, reduced) { uniforms.wave.value.set(room.wave); uniforms.beat.value = room.beat % 1000; uniforms.clock.value = room.t; uniforms.motion.value = reduced ? 0.25 : 1 }
  }
}
