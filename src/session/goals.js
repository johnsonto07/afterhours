// Objectives read measured signals and the simulated room. They never look at input level.
export const EXERCISES = [
  { id: 'none', name: 'Open practice', about: 'No target. Bookmark moments and review them after.', goals: [] },
  { id: 'steady', name: 'Hold a steady pulse', about: 'Keep the kick spacing even for 90 seconds, through at least one blend.',
    goals: [{ id: 'hold', type: 'steady', seconds: 90, text: 'Steady pulse for 90 s without a break' }] },
  { id: 'recover', name: 'Recover after drift', about: 'Let a blend slip on purpose, then bring it back within 15 seconds.',
    goals: [{ id: 'recover', type: 'recover', within: 15, seconds: 1, text: 'From uneven back to steady within 15 s' }] },
  { id: 'breakdown', name: 'Manage a breakdown', about: 'Take the bass out for 8 to 45 seconds, then bring the kick back.',
    goals: [{ id: 'drop', type: 'drop', min: 8, max: 45, seconds: 1, text: 'Return the kick after 8 to 45 s without bass' }] }
]

const minutes = n => n * 60
export const GIGS = [
  { id: 'g1', venue: 'house', name: 'Living room warm-up', needs: 0, goals: [
    { id: 'a', type: 'duration', seconds: minutes(3), rep: 10, text: 'Play for 3 minutes' },
    { id: 'b', type: 'energy', min: 0.5, seconds: 45, rep: 10, text: 'Keep crowd energy above 50% for 45 s in a row' }] },
  { id: 'g2', venue: 'house', name: 'Kitchen closes at two', needs: 10, goals: [
    { id: 'a', type: 'duration', seconds: minutes(6), rep: 10, text: 'Play for 6 minutes' },
    { id: 'b', type: 'steady', seconds: 90, rep: 15, text: 'Steady pulse for 90 s in a row' }] },
  { id: 'g3', venue: 'underground', name: 'Opening slot', needs: 30, goals: [
    { id: 'a', type: 'duration', seconds: minutes(8), rep: 15, text: 'Play for 8 minutes' },
    { id: 'b', type: 'energy', min: 0.6, seconds: 90, rep: 20, text: 'Keep crowd energy above 60% for 90 s in a row' }] },
  { id: 'g4', venue: 'round', name: 'All eyes in', needs: 60, goals: [
    { id: 'a', type: 'duration', seconds: minutes(10), rep: 20, text: 'Play for 10 minutes' },
    { id: 'b', type: 'drop', min: 8, max: 60, count: 2, seconds: 2, rep: 25, text: 'Bring the kick back after 8 to 60 s without bass, twice' }] },
  { id: 'g5', venue: 'warehouse', name: 'Room 01', needs: 100, goals: [
    { id: 'a', type: 'duration', seconds: minutes(15), rep: 25, text: 'Play for 15 minutes' },
    { id: 'b', type: 'energy', min: 0.65, seconds: 180, rep: 35, text: 'Keep crowd energy above 65% for 3 minutes in a row' }] },
  { id: 'g6', venue: 'festival', name: 'Sunset on the main stage', needs: 160, goals: [
    { id: 'a', type: 'duration', seconds: minutes(20), rep: 30, text: 'Play for 20 minutes' },
    { id: 'b', type: 'energy', min: 0.7, seconds: 180, rep: 40, text: 'Keep crowd energy above 70% for 3 minutes in a row' },
    { id: 'c', type: 'drop', min: 8, max: 60, count: 3, seconds: 3, rep: 30, text: 'Bring the kick back after 8 to 60 s without bass, 3 times' }] }
]

export function createGoals(definitions) {
  const goals = definitions.map(g => ({ ...g, progress: 0, best: 0, done: false }))
  let unevenAt = null, elapsed = 0, settle = 0, bassOut = 0
  return {
    goals,
    // Skipping around a track restarts anything that must be continuous.
    interrupt() { settle = 5; unevenAt = null; bassOut = 0; for (const g of goals) if (!g.done && (g.type === 'steady' || g.type === 'energy')) g.progress = 0 },
    update(o, room) {
      elapsed += o.dt
      if (settle > 0) { settle -= o.dt; return goals }
      const steady = o.pulse === 'steady' && o.confidence > 0.45
      const deliberate = o.state === 'breakdown' || o.state === 'build' || o.state === 'pause' || o.state === 'drop'
      for (const e of o.events) if (e.type === 'uneven') unevenAt = elapsed
      const dropped = o.events.some(e => e.type === 'drop')
      for (const g of goals) {
        if (g.done) continue
        if (g.type === 'duration') { if (o.audible) g.progress += o.dt }
        else if (g.type === 'steady') g.progress = steady ? g.progress + o.dt : deliberate ? g.progress : 0
        else if (g.type === 'energy') g.progress = room.energy >= g.min && (steady || deliberate) ? g.progress + o.dt : room.energy >= g.min ? g.progress : 0
        else if (g.type === 'recover' && steady && unevenAt !== null && elapsed - unevenAt > 2) { if (elapsed - unevenAt <= g.within) g.progress = 1; }
        else if (g.type === 'drop' && dropped && bassOut >= g.min && bassOut <= g.max) g.progress += 1
        g.best = Math.max(g.best, g.progress)
        if (g.progress >= g.seconds) { g.progress = g.seconds; g.done = true }
      }
      if (steady && unevenAt !== null && elapsed - unevenAt > 2) unevenAt = null
      bassOut = o.bassOutFor || (o.state === 'pause' ? bassOut : 0)
      return goals
    }
  }
}
