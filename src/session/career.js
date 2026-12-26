import { GIGS } from './goals.js'

const KEY = 'after-hours:career'
const empty = () => ({ version: 1, reputation: 0, earned: {}, plays: {} })

export function loadCareer(storage = globalThis.localStorage) {
  try { const c = JSON.parse(storage.getItem(KEY)); return c?.version === 1 ? c : empty() } catch { return empty() }
}
export function saveCareer(career, storage = globalThis.localStorage) {
  try { storage.setItem(KEY, JSON.stringify(career)); return true } catch { return false }
}
export function resetCareer(storage = globalThis.localStorage) {
  try { storage.removeItem(KEY) } catch {}
  return empty()
}
export const isUnlocked = (gig, career) => career.reputation >= gig.needs
export const nextGig = career => GIGS.find(g => isUnlocked(g, career) && g.goals.some(x => !career.earned[g.id + x.id])) ?? null

// Reputation is paid once per objective, only for a real input in Career mode.
export function settleGig({ career, gig, goals, mode, source }) {
  if (mode !== 'career' || source === 'demo' || !gig || !isUnlocked(gig, career)) return { career, gained: 0, unlocked: [] }
  const next = structuredClone(career)
  next.plays[gig.id] = (next.plays[gig.id] ?? 0) + 1
  let gained = 0
  for (const g of goals) if (g.done && !next.earned[gig.id + g.id]) { next.earned[gig.id + g.id] = true; gained += g.rep }
  next.reputation += gained
  return { career: next, gained, unlocked: GIGS.filter(g => !isUnlocked(g, career) && isUnlocked(g, next)) }
}
