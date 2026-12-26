import { svg, h, time } from './dom.js'

// One series, one axis: a 0 to 100% line with a crosshair and optional clickable moments.
export function lineChart({ points, height = 170, xLabel = time, unit = '%', moments = [], onMoment, label, name = 'Energy', dots = false }) {
  const width = 760, pad = { l: 38, r: 10, t: 12, b: 24 }
  const first = points[0]?.x ?? 0, last = Math.max(first + 1, points.at(-1)?.x ?? 1)
  const x = v => pad.l + (v - first) / (last - first) * (width - pad.l - pad.r), y = v => pad.t + (1 - v) * (height - pad.t - pad.b)
  // Thin long sessions to about one point per pixel.
  const every = Math.max(1, Math.ceil(points.length / 700)), shown = points.filter((_, i) => i % every === 0 || i === points.length - 1)
  const path = shown.map((p, i) => (i ? 'L' : 'M') + x(p.x).toFixed(1) + ' ' + y(p.y).toFixed(1)).join('')
  const cross = svg('line', { class: 'cross', y1: pad.t, y2: height - pad.b, visibility: 'hidden' })
  const tip = h('div', { className: 'tip', hidden: true })
  const ticks = dots ? points.filter((_, i) => i === 0 || i === points.length - 1).map(p => p.x) : [0, 0.25, 0.5, 0.75, 1].map(f => first + f * (last - first))
  const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': label },
    [0, 0.5, 1].map(v => [svg('line', { class: 'grid', x1: pad.l, x2: width - pad.r, y1: y(v), y2: y(v) }), svg('text', { x: pad.l - 7, y: y(v) + 4, 'text-anchor': 'end' }, v * 100 + unit)]).flat(),
    [...new Set(ticks)].map((v, i, all) => svg('text', { x: x(v), y: height - 6, 'text-anchor': i === 0 ? 'start' : i === all.length - 1 ? 'end' : 'middle' }, xLabel(v))),
    points.length > 1 ? svg('path', { class: 'area', d: path + `L${x(shown.at(-1).x)} ${y(0)}L${x(first)} ${y(0)}Z` }) : null,
    svg('path', { class: 'line', d: path }), cross,
    dots ? points.map(p => svg('circle', { cx: x(p.x), cy: y(p.y), r: 4, fill: '#e8743f', stroke: '#0a080c', 'stroke-width': 2 })) : null,
    moments.map(m => svg('circle', { class: 'moment', cx: x(m.t), cy: y(valueAt(points, m.t)), r: 6, onclick: () => onMoment?.(m) }, svg('title', {}, xLabel(m.t) + ' ' + m.text))))
  const box = h('div', { className: 'chart' }, chart, tip)
  chart.addEventListener('pointermove', e => {
    if (!points.length) return
    const area = chart.getBoundingClientRect(), at = first + ((e.clientX - area.left) / area.width * width - pad.l) / (width - pad.l - pad.r) * (last - first)
    const p = points.reduce((a, b) => Math.abs(b.x - at) < Math.abs(a.x - at) ? b : a)
    cross.setAttribute('x1', x(p.x)); cross.setAttribute('x2', x(p.x)); cross.setAttribute('visibility', 'visible')
    tip.hidden = false
    tip.textContent = `${p.label ?? xLabel(p.x)} · ${name} ${Math.round(p.y * 100)}${unit}${p.note ? ' · ' + p.note : ''}`
    tip.style.left = Math.min(area.width - tip.offsetWidth, Math.max(0, x(p.x) / width * area.width - tip.offsetWidth / 2)) + 'px'
  })
  chart.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true })
  return box
}
const valueAt = (points, t) => points.length ? points.reduce((a, b) => Math.abs(b.x - t) < Math.abs(a.x - t) ? b : a).y : 0
