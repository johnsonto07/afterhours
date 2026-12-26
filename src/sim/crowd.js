import { createRandom } from './random.js'

export const STEP = 1 / 30
export const POSE = ['bounce', 'sway', 'arms', 'jump', 'phone', 'turn', 'walk', 'nod', 'slump', 'smile']
export const STATES = ['idle', 'nod', 'dance', 'talk', 'film', 'raise', 'jump', 'rest', 'leave', 'away', 'return']
const P = Object.fromEntries(POSE.map((name, i) => [name, i]))
const HISTORY = 120
export const WAVE = 32

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (dt, seconds) => 1 - Math.exp(-dt / seconds)

const KINDS = {
  enthusiast: { weight: 0.28, enthusiasm: 0.85, patience: 0.75, film: 0.25, social: 0.3 },
  socializer: { weight: 0.2, enthusiasm: 0.5, patience: 0.6, film: 0.4, social: 0.9 },
  casual: { weight: 0.26, enthusiasm: 0.55, patience: 0.45, film: 0.45, social: 0.5 },
  critic: { weight: 0.14, enthusiasm: 0.45, patience: 0.3, film: 0.05, social: 0.15 },
  fan: { weight: 0.12, enthusiasm: 0.95, patience: 0.8, film: 0.6, social: 0.2 }
}

// The same people turn up in every room, in the same clothes.
export const REGULARS = [
  { name: 'Mara', kind: 'fan', x: -1.35, row: 0 }, { name: 'Otis', kind: 'enthusiast', x: 1.25, row: 0 },
  { name: 'June', kind: 'critic', x: -2.9, row: 1 }, { name: 'Dez', kind: 'socializer', x: 2.7, row: 1 },
  { name: 'Pilar', kind: 'enthusiast', x: 0.2, row: 1 }
]

function choosePeople(venue, random) {
  const { width, rows, gap, loose, near, round } = venue.layout
  const spots = []
  const aisle = venue.layout.aisle ?? width / 2 - 1.1
  for (let row = 0; row < rows; row++) {
    const count = Math.floor(width / 0.86)
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * 0.86 + random.range(-0.13, 0.13) + (row % 2) * 0.3
      const z = -2.55 - row * gap + random.range(-0.14, 0.14)
      if (Math.abs(Math.abs(x) - aisle) < 0.62 || random.next() > loose) continue
      // Furniture along the walls at the far end of a small room.
      if (venue.layout.wide && z < -5.5 && Math.abs(x) > venue.layout.wide) continue
      spots.push({ x, z, row, distance: Math.hypot(x, z) })
    }
  }
  if (round) for (let ring = 0; ring < 3; ring++) for (let a = 0; a < 18; a++) {
    // Beside and behind the booth, facing in. The gap keeps heads out of the camera.
    const angle = -0.12 * Math.PI + a / 17 * 1.24 * Math.PI, radius = 3.4 + ring * 1.05
    spots.push({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius + 0.4, row: ring, distance: radius, ring: true })
  }
  // Everyone keeps clear of the regulars' places.
  const taken = REGULARS.map(r => ({ ...r, z: -2.45 - r.row * gap, distance: Math.hypot(r.x, 2.45 + r.row * gap) }))
  const others = spots.filter(s => taken.every(r => Math.hypot(s.x - r.x, s.z - r.z) > 0.72))
    .filter((s, i, all) => all.slice(0, i).every(o => Math.hypot(s.x - o.x, s.z - o.z) > 0.5))
    .sort((a, b) => a.distance - b.distance)
  return { spots: [...taken, ...others].slice(0, near), aisle, back: -2.55 - rows * gap - 2 }
}

export function createCrowd({ venue, seed = 73 }) {
  const random = createRandom(seed)
  const { spots, aisle, back } = choosePeople(venue, random)
  const bias = venue.crowd
  const kinds = Object.entries(KINDS)
  const agents = spots.map((spot, id) => {
    let roll = random.next(), kind = spot.kind
    if (!kind) for (const [name, k] of kinds) { kind = name; if ((roll -= k.weight) < 0) break }
    if (!spot.kind && random.next() < Math.abs(bias.critic) * 0.5) kind = bias.critic > 0 ? 'critic' : 'casual'
    const base = KINDS[kind], vary = () => random.range(-0.15, 0.15)
    return {
      id, kind, name: spot.name ?? null, home: spot, x: spot.x, z: spot.z, group: -1, friends: [],
      heading: Math.atan2(-spot.x, -spot.z + 0.6), look: random.next(), size: random.range(0.92, 1.08),
      enthusiasm: clamp(base.enthusiasm + vary() + bias.fan * 0.3), patience: clamp(base.patience + vary() + bias.patience, 0.05),
      filmer: clamp(base.film + vary() + (bias.film ?? 0)), social: clamp(base.social + vary() + bias.social),
      // A reaction starts at the booth and travels away from it.
      delay: 0.08 + spot.distance * 0.075 + random.range(0, 0.35), offset: random.range(-0.07, 0.07),
      enjoyment: random.range(0.25, 0.4), trust: random.range(0.5, 0.65), attention: 0.3, fatigue: random.range(0, 0.25),
      state: 'idle', since: -random.range(0, 3), next: random.range(0.1, 1.2), ready: { film: random.range(0, 12), jump: 0, leave: 25 },
      // A few weeks of taste in one number: how much of a weak patch this dancer ignores.
      stubborn: random.next() < 0.14 ? 0.35 : 0, side: spot.x < 0 ? -1 : 1, leg: 0, engagement: 0.3
    }
  })
  for (const a of agents) {
    if (a.group >= 0) continue
    const mates = agents.filter(b => b.group < 0 && b !== a && Math.hypot(a.x - b.x, a.z - b.z) < 1.45).slice(0, 1 + Math.floor(random.next() * 3))
    for (const m of [a, ...mates]) { m.group = a.id; m.friends = [a, ...mates].filter(f => f !== m) }
  }

  const count = agents.length
  const pose = new Float32Array(count * POSE.length), previousPose = new Float32Array(pose.length)
  const place = new Float32Array(count * 3), previousPlace = new Float32Array(place.length)
  const history = []
  const maxLeaving = Math.max(1, Math.floor(count * 0.04)), maxAway = Math.floor(count * 0.45)
  const room = {
    t: 0, agents, count, pose, previousPose, place, previousPlace, energy: 0.3, engagement: 0.3, anticipation: 0,
    release: 0, trust: 0.55, pulse: 0, beat: 0, period: 0.484, synced: 0, wave: new Float32Array(WAVE), states: {}
  }
  let mood = { lift: 0.35, uneven: 0, quiet: 0, unevenFor: 0, steadyFor: 0, calm: 0 }
  agents.forEach((a, i) => { place.set([a.x, a.z, a.heading], i * 3) })
  previousPlace.set(place)

  // One reading of the observation. Uncertainty pulls every response toward neutral.
  function interpret(o, dt) {
    let lift = 0.3, anticipation = 0, uneven = 0, quiet = 0
    if (o?.state === 'silence') { lift = 0; quiet = 1 }
    else if (o && o.state !== 'listening') {
      const sure = clamp((o.confidence - 0.15) / 0.5)
      if (o.pulse === 'steady') lift = 0.42 + sure * (0.12 + 0.24 * o.regularity)
      else if (o.pulse === 'uneven') { uneven = clamp(1.15 - o.regularity); lift = 0.3 - 0.2 * uneven }
      else lift = 0.36
      if (o.state === 'breakdown' || o.state === 'build') {
        // Waiting is exciting for a while, then it is only waiting.
        const wait = o.bassOutFor
        anticipation = clamp(wait / 7) * (wait > 45 ? Math.exp(-(wait - 45) / 25) : 1) * (o.state === 'build' ? 1 : 0.72)
        lift = 0.44; uneven = 0
      } else if (o.state === 'pause') { anticipation = clamp(0.35 + o.silentFor * 0.3); lift = mood.lift; uneven = 0 }
      if (o.state === 'drop') lift = 0.98
    }
    mood.unevenFor = uneven ? mood.unevenFor + dt : Math.max(0, mood.unevenFor - dt * 1.5)
    mood.lift += (lift - mood.lift) * ease(dt, 0.4)
    room.anticipation += (anticipation - room.anticipation) * ease(dt, anticipation > room.anticipation ? 1.4 : 0.5)
    if (o?.events) for (const e of o.events) if (e.type === 'drop') room.release = clamp(0.55 + room.anticipation * 0.5)
    room.release *= Math.exp(-dt / 5)
    // Nobody turns on the DJ for the first second of trouble.
    return { lift: mood.lift, uneven: mood.unevenFor > 1 ? uneven : 0, quiet, anticipation: room.anticipation, release: room.release, steady: o?.pulse === 'steady' && !quiet ? 1 : 0 }
  }

  function keepTime(o, dt) {
    room.pulse *= Math.exp(-dt * 7)
    if (o?.kick) room.pulse = 1
    if (o?.period) room.period += (o.period - room.period) * ease(dt, 0.5)
    room.beat += dt / room.period
    const locked = o?.phase != null && o.pulse !== 'uneven'
    if (locked) {
      let error = o.phase - room.beat % 1
      error -= Math.round(error)
      room.beat += error * ease(dt, 0.18)
    }
    // The kick that ends a breakdown is the beat, even before a tempo is certain again.
    else if (o?.kick && room.release > 0.2) room.beat = Math.round(room.beat)
    room.synced += ((locked ? 1 : 0) - room.synced) * ease(dt, 0.8)
  }

  function choose(a, d, t, leaving, away) {
    const e = a.enjoyment, tired = a.fatigue, noise = () => random.next() * 0.16
    const scores = {
      idle: 0.24 + (1 - e) * 0.2 + noise(),
      nod: 0.36 + 0.25 * (1 - Math.abs(e - 0.45) * 2) + d.anticipation * 0.12 + (a.kind === 'critic' ? 0.2 : 0) + noise(),
      dance: e * 0.86 + a.enthusiasm * 0.2 + a.stubborn - tired * 0.35 - d.anticipation * 0.35 + noise(),
      talk: a.friends.length ? a.social * 0.62 + (1 - e) * 0.18 - d.anticipation * 0.35 - d.release * 0.6 - e * 0.35 + noise() : 0,
      film: t > a.ready.film ? a.filmer * (0.2 + d.anticipation * 0.85 + d.release * 0.55) + noise() : 0,
      raise: (e > 0.5 ? a.enthusiasm * (e * 0.95 + d.release * 0.5 + d.anticipation * 0.22) : 0) - tired * 0.2 + noise(),
      jump: t > a.ready.jump && tired < 0.75 && (room.synced > 0.5 || d.release > 0.25) && e > 0.4
        ? a.enthusiasm * (e * 0.62 + d.release * 1.5) - tired * 0.4 + (a.home.row === 0 ? 0.08 : 0) + noise() : 0,
      rest: tired > 0.6 ? tired * 1.1 : 0,
      leave: t > a.ready.leave && !a.stubborn && !a.name && leaving < maxLeaving && away < maxAway && a.trust < 0.22 && e < 0.26 ? 1.5 - a.patience : 0
    }
    // Nobody does one thing forever. Each dancer has their own attention span for it.
    scores[a.state] = (scores[a.state] ?? 0) + 0.1 - clamp((t - a.since) / (7 + 16 * a.look)) * 0.42
    let best = 'idle'
    for (const key in scores) if (scores[key] > scores[best]) best = key
    if (best === a.state) return
    if (a.state === 'film') a.ready.film = t + random.range(14, 32)
    if (a.state === 'jump') a.ready.jump = t + random.range(4, 10)
    a.state = best; a.since = t; a.leg = 0
  }

  // Along the gap between rows, then down an aisle. Each direction keeps to its own lane.
  function walk(a, dt) {
    const out = a.state === 'leave', lane = a.side * (aisle + (out ? 0.24 : -0.24)), gapZ = a.home.z - venue.layout.gap / 2
    const route = [[a.home.x, gapZ], [lane, gapZ], [lane, back]]
    if (!out) route.reverse().push([a.home.x, a.home.z])
    const [tx, tz] = route[a.leg]
    const dx = tx - a.x, dz = tz - a.z, far = Math.hypot(dx, dz)
    if (far < 0.06) { a.leg++; return a.leg >= route.length }
    // Wait for anyone just ahead instead of walking through them.
    const blocked = agents.some(b => b !== a && (b.state === 'leave' || b.state === 'return') && b.state === a.state && b.side === a.side &&
      Math.hypot(b.x - a.x, b.z - a.z) < 0.75 && (b.x - a.x) * dx + (b.z - a.z) * dz > 0 && b.id < a.id)
    if (blocked) return false
    const speed = Math.min(far, 1.05 * dt)
    a.x += dx / far * speed; a.z += dz / far * speed
    const goal = Math.atan2(dx, dz)
    a.heading += Math.atan2(Math.sin(goal - a.heading), Math.cos(goal - a.heading)) * ease(dt, 0.2)
    return false
  }

  function step(observation = null) {
    const dt = STEP, t = room.t += dt
    previousPose.set(pose); previousPlace.set(place)
    keepTime(observation, dt)
    history.unshift(interpret(observation, dt))
    if (history.length > HISTORY) history.pop()

    let leaving = 0, away = 0
    for (const a of agents) { if (a.state === 'leave') leaving++; if (a.state === 'away') away++ }
    const states = Object.fromEntries(STATES.map(s => [s, 0]))
    let total = 0, trust = 0
    for (const a of agents) {
      const d = history[Math.min(history.length - 1, Math.round(a.delay / dt))]
      const critical = a.kind === 'critic' ? 1.5 : 1
      if (d.uneven) a.trust -= dt * d.uneven * (1.25 - a.patience) * critical * 0.055
      else if (d.quiet) a.trust -= dt * (1.2 - a.patience) * 0.035
      else if (d.steady) a.trust += dt * (0.95 - a.trust) * 0.02
      a.trust = clamp(a.trust + d.release * dt * 0.02)
      let friends = 0
      for (const f of a.friends) friends += f.enjoyment
      const influence = a.friends.length ? (friends / a.friends.length - a.enjoyment) * 0.25 : 0
      const target = clamp(d.lift * (0.62 + 0.45 * a.trust) * (0.88 + a.enthusiasm * 0.2) + d.release * 0.28 + influence + a.stubborn * 0.3)
      // Trust earned earlier slows the fall. Coming back always takes longer.
      const falling = 2.2 + 4.5 * a.trust * a.trust + a.patience * 1.5
      a.enjoyment += (target - a.enjoyment) * ease(dt, target < a.enjoyment ? falling : 5.6 - 2.2 * a.enthusiasm - d.release * 2)
      a.attention += (clamp(0.25 + a.enjoyment * 0.4 + d.anticipation * 0.6 + d.release * 0.3) - a.attention) * ease(dt, 0.7)

      const effort = { jump: 1, raise: 0.55, dance: 0.4, rest: -2.2, idle: -0.9, talk: -0.8, film: -0.5, nod: -0.3 }[a.state] ?? -0.5
      a.fatigue = clamp(a.fatigue + dt * effort / (effort > 0 ? 75 : 60) * (effort > 0 ? 1 : 0.7 + a.enthusiasm * 0.5))

      const minimum = { film: 4, talk: 4, rest: 7, jump: 1.4 }[a.state] ?? 1.8
      if (a.state === 'leave') { if (walk(a, dt)) { a.state = 'away'; a.since = t; a.ready.return = t + random.range(12, 30) } }
      else if (a.state === 'away') {
        if (t > a.ready.return && history[0].lift > 0.6 && leaving < maxLeaving) { a.state = 'return'; a.since = t; a.leg = 0; a.trust = Math.max(a.trust, 0.4) }
      } else if (a.state === 'return') { if (walk(a, dt)) { a.state = 'nod'; a.since = t; a.x = a.home.x; a.z = a.home.z; a.ready.leave = t + 40 } }
      else if (t > a.next) {
        a.next = t + random.range(0.35, 0.95)
        // A drop is worth interrupting almost anything for.
        if (t - a.since > minimum || (d.release > 0.5 && a.state !== 'jump' && t - a.since > 0.4)) {
          const before = a.state
          choose(a, d, t, leaving, away)
          if (a.state === 'leave' && before !== 'leave') leaving++
        }
      }
      states[a.state]++

      const e = a.enjoyment, gone = a.state === 'leave' || a.state === 'away'
      a.engagement = gone ? 0.04 : clamp(e * 0.86 + a.attention * d.anticipation * 0.22 + d.release * 0.1 + (a.trust - 0.5) * 0.12)
      total += a.engagement; trust += a.trust
      const s = a.state, moving = s === 'leave' || s === 'return', k = a.id * POSE.length
      const lost = d.uneven * (1 - a.stubborn)
      const want = {
        bounce: s === 'dance' ? 0.45 + e * 0.6 : s === 'raise' ? 0.6 : s === 'nod' ? 0.18 : s === 'film' ? 0.12 : 0.04,
        sway: s === 'dance' ? 0.6 + e * 0.4 : s === 'raise' ? 0.45 : s === 'talk' ? 0.12 : 0.22,
        arms: s === 'raise' ? 0.75 + a.look * 0.25 : s === 'jump' ? 0.35 + a.enthusiasm * 0.6 : s === 'dance' ? 0.12 + 0.2 * e : 0,
        jump: s === 'jump' ? 0.6 + 0.4 * e : 0, phone: s === 'film' ? 1 : 0,
        turn: s === 'talk' ? 1 : lost > 0.5 && a.look > 0.6 ? 0.45 : 0,
        walk: moving ? 1 : 0, nod: s === 'nod' ? 0.8 : s === 'dance' ? 0.45 : s === 'talk' ? 0.1 : 0.2,
        slump: s === 'rest' ? 1 : clamp(0.55 - e) * 0.8, smile: clamp(e * 1.5 - 0.35 + d.release)
      }
      // Losing the beat reads as smaller, hesitant movement before anyone stops.
      want.bounce *= 1 - 0.55 * lost; want.jump *= 1 - 0.8 * lost
      for (const name in want) {
        const i = k + P[name]
        pose[i] += (want[name] - pose[i]) * ease(dt, name === 'jump' ? 0.18 : name === 'turn' ? 0.5 : 0.28)
      }
      if (!moving && s !== 'away') {
        const mate = a.friends[0]
        const booth = Math.atan2(-a.home.x, -a.home.z + 0.6)
        let goal = mate ? Math.atan2(mate.x - a.x, mate.z - a.z) : booth
        goal = Math.atan2(Math.sin(goal - booth), Math.cos(goal - booth))
        const heading = booth + clamp(goal, -1.35, 1.35) * pose[k + P.turn]
        a.heading += Math.atan2(Math.sin(heading - a.heading), Math.cos(heading - a.heading)) * ease(dt, 0.3)
      }
      place[a.id * 3] = a.x; place[a.id * 3 + 1] = a.z; place[a.id * 3 + 2] = a.heading
    }
    room.engagement = total / count
    room.energy = clamp((room.engagement - 0.05) / 0.82)
    room.trust = trust / count
    room.states = states
    if (Math.floor(t / 0.12) !== Math.floor((t - dt) / 0.12)) {
      room.wave.copyWithin(1, 0)
      room.wave[0] = clamp(room.energy * 0.75 + room.release * 0.6 - room.anticipation * 0.25)
    }
    return room
  }
  return { room, step }
}
