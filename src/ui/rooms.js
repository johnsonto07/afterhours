import { $, h, svg, segmented, MODES } from './dom.js'
import { VENUES, venueById } from '../venues.js'
import { GIGS } from '../session/goals.js'
import { isUnlocked } from '../session/career.js'

function preview(venue) {
  const { back, glow, accent, haze } = venue.colors, id = 'g-' + venue.id
  let seed = venue.capacity
  const r = () => (seed = (seed * 16807 + 11) % 2147483647) / 2147483647
  const people = Math.min(130, 14 + Math.sqrt(venue.capacity) * 1.6), size = venue.capacity > 5000 ? 1.4 : venue.capacity > 1000 ? 2.4 : venue.capacity > 100 ? 4 : 7
  const roof = { house: 8, underground: 20, round: 4, warehouse: 2, festival: -20 }[venue.id]
  return svg('svg', { viewBox: '0 0 220 84', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' },
    svg('defs', {}, svg('radialGradient', { id, cy: '62%' }, svg('stop', { offset: 0, 'stop-color': glow }), svg('stop', { offset: 0.35, 'stop-color': accent, 'stop-opacity': 0.75 }), svg('stop', { offset: 1, 'stop-color': haze }))),
    svg('rect', { width: 220, height: 84, fill: back }), svg('rect', { width: 220, height: 84, fill: `url(#${id})`, opacity: 0.85 }),
    [0, 1, 2, 3].map(i => svg('path', { d: `M${40 + i * 47} ${roof} L${10 + i * 60} 70 L${44 + i * 58} 70Z`, fill: glow, opacity: 0.16 })),
    roof > 0 ? svg('rect', { width: 220, height: roof, fill: back }) : null,
    Array.from({ length: people }, () => { const depth = r(), s = size * (0.5 + depth); return svg('path', { d: `M${(r() * 230 - 5).toFixed(1)} ${(56 + depth * 26).toFixed(1)} m${-s} ${s * 4} v${-s * 2.4} l${s} ${-s} l${s} ${s} v${s * 2.4}z`, fill: back }) }))
}

export function createRooms({ prefs, career, onRoom, onNext }) {
  let gig = null
  function draw() {
    const list = $('venue-list'), careerMode = prefs.mode === 'career'
    $('mode-about').textContent = MODES.find(m => m.id === prefs.mode).about + (careerMode ? ` You have ${career().reputation} reputation.` : '')
    $('venues-title').textContent = careerMode ? 'Pick a gig' : 'Pick a room'
    if (careerMode && (!gig || !isUnlocked(gig, career()))) gig = GIGS.findLast(g => isUnlocked(g, career()))
    list.replaceChildren(...(careerMode ? GIGS : VENUES).map(item => {
      const venue = careerMode ? venueById(item.venue) : item, locked = careerMode && !isUnlocked(item, career())
      const on = careerMode ? gig === item : prefs.venue === venue.id
      return h('button', {
        className: 'card', type: 'button', 'aria-pressed': String(on), disabled: locked, style: '--room:' + venue.colors.accent,
        onclick: () => { if (careerMode) gig = item; onRoom(venue.id); draw(); list.querySelector('[aria-pressed="true"]')?.focus() }
      }, preview(venue), h('strong', {}, item.name),
      careerMode
        ? [h('small', {}, venue.name), ...item.goals.map(g => h('small', {}, (career().earned[item.id + g.id] ? 'Done: ' : '') + g.text + ` (${g.rep} rep)`)), locked ? h('small', {}, `Locked. Needs ${item.needs} reputation.`) : null].filter(Boolean)
        : [h('small', {}, `Holds ${venue.capacity.toLocaleString()}. ${venue.about}`), h('small', {}, `Likes: ${venue.likes}. ${venue.response}`)])
    }))
    if (careerMode) onRoom(gig.venue)
  }
  $('venues-next').onclick = onNext
  return {
    get gig() { return prefs.mode === 'career' ? gig : null },
    choose(value) { gig = value },
    open() { segmented($('modes'), MODES, prefs.mode, mode => { prefs.mode = mode; draw(); onRoom(prefs.venue) }); draw() }
  }
}
