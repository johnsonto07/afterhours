// Room data shared by the selector, the simulation and both renderers.
// Distances are meters. The booth is at the origin and the crowd is toward -z.
export const VENUES = [
  {
    id: 'house', name: 'House party', capacity: 50, likes: 'House, disco, familiar vocals',
    about: 'Warm lamps, a tight living room and friends chatting by the kitchen.',
    response: 'Forgiving. Friends pull each other back in, but many came to talk.',
    colors: { back: '#140b08', glow: '#ffb35c', accent: '#ff8a4c', cool: '#31506b', haze: '#3a2114' },
    layout: { width: 9, rows: 7, gap: 1, loose: 0.97, near: 50, aisle: 2.25, wide: 2.7 }, room: { width: 10, depth: 11, height: 3.1 },
    crowd: { patience: 0.15, social: 0.25, critic: -0.1, fan: 0 }, haze: 0.018
  },
  {
    id: 'underground', name: 'Underground club', capacity: 250, likes: 'Deep house, minimal, long blends',
    about: 'A low ceiling, cool purple light and dancers who came to listen.',
    response: 'Focused. Steady grooves build trust; uneven kicks cost more here.',
    colors: { back: '#07060f', glow: '#a06bff', accent: '#6f7dff', cool: '#1c2a66', haze: '#150f2e' },
    layout: { width: 11, rows: 11, gap: 1.02, loose: 0.93, near: 110 }, room: { width: 13, depth: 24, height: 3.6 },
    crowd: { patience: -0.1, social: -0.15, critic: 0.25, fan: 0 }, haze: 0.05
  },
  {
    id: 'round', name: 'In the round', capacity: 400, likes: 'Tech house, edits, quick cuts',
    about: 'People beside and behind the decks, handheld phones everywhere.',
    response: 'Reactive. Phones come out early and big moments travel all the way around.',
    colors: { back: '#06090d', glow: '#4fe0d0', accent: '#ff5f7e', cool: '#16465a', haze: '#0b2026' },
    layout: { width: 13, rows: 10, gap: 1.02, loose: 0.95, near: 130, round: true }, room: { width: 24, depth: 22, height: 6 },
    crowd: { patience: 0, social: 0.05, critic: 0, fan: 0.2, film: 0.35 }, haze: 0.035
  },
  {
    id: 'warehouse', name: 'The Warehouse', capacity: 2000, likes: 'House, techno, long builds',
    about: 'Steel trusses, amber haze and a deep room where reactions roll backward.',
    response: 'Balanced. The front row answers first and the back takes a moment.',
    colors: { back: '#090712', glow: '#ffab5e', accent: '#ff4f30', cool: '#1d2c50', haze: '#2a0f14' },
    layout: { width: 15, rows: 12, gap: 1.02, loose: 0.97, near: 150 }, room: { width: 38, depth: 62, height: 13 },
    crowd: { patience: 0, social: 0, critic: 0, fan: 0.05 }, haze: 0.026
  },
  {
    id: 'festival', name: 'Outdoor festival', capacity: 20000, likes: 'Big-room EDM, clear builds and drops',
    about: 'Open sky, distant towers and light sweeping over a field of people.',
    response: 'Built for drops. Anticipation is huge, and long quiet stretches lose the back.',
    colors: { back: '#071022', glow: '#ff9d5c', accent: '#ff3d81', cool: '#24508f', haze: '#142443' },
    layout: { width: 17, rows: 11, gap: 1.05, loose: 0.97, near: 150 }, room: { width: 190, depth: 170, height: 60 },
    crowd: { patience: 0.05, social: 0.05, critic: -0.1, fan: 0.2 }, haze: 0.0075
  }
]
export const venueById = id => VENUES.find(v => v.id === id) ?? VENUES[3]
