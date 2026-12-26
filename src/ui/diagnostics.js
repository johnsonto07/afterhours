import { h, percent, time } from './dom.js'

const SPAN = 600   // half a minute at 20 points per second

export function createDiagnostics(node, onBookmark) {
  const canvas = h('canvas', { width: 640, height: 220 }), table = h('table'), reasons = h('ul'), log = h('ul')
  node.replaceChildren(
    h('p', { className: 'faint', style: 'margin:0 0 6px' }, 'Orange: level. Blue: tempo confidence. White: crowd energy. Ticks: kicks.'),
    canvas, table, h('strong', {}, 'Why this state'), reasons, h('strong', {}, 'Changes'), log,
    h('button', { className: 'small', onclick: onBookmark }, 'Bookmark this'))
  const g = canvas.getContext('2d')
  let rows = [], pending = null, shownAt = 0
  return {
    reset() { rows = []; pending = null; log.replaceChildren() },
    event(e) { log.prepend(h('li', {}, `${time(e.t)} ${e.text} (${percent(e.confidence)})`)); while (log.children.length > 6) log.lastChild.remove() },
    observe(o, room) {
      pending ??= { level: 0, kick: false, n: 0 }
      pending.level = Math.max(pending.level, o.level); pending.kick ||= o.kick
      if (++pending.n < 5) return
      rows.push({ level: pending.level, kick: pending.kick, confidence: o.confidence, energy: room.energy })
      if (rows.length > SPAN) rows.shift()
      pending = null
    },
    draw(o, room, input, now, stage) {
      if (node.hidden || !o || now - shownAt < 0.12) return
      shownAt = now
      const { width, height } = canvas, x = i => width - (rows.length - i) * width / SPAN
      g.clearRect(0, 0, width, height)
      g.fillStyle = '#ffffff55'
      rows.forEach((r, i) => { if (r.kick) g.fillRect(x(i), height - 12, 2, 12) })
      for (const [key, color] of [['level', '#e8743f'], ['confidence', '#5b9bf0'], ['energy', '#ffffff']]) {
        g.strokeStyle = color; g.lineWidth = 2; g.beginPath()
        rows.forEach((r, i) => g.lineTo(x(i), height - 14 - r[key] * (height - 20)))
        g.stroke()
      }
      const db = v => v > 1e-6 ? (20 * Math.log10(v)).toFixed(1) + ' dB' : 'silent'
      const s = stage.info(), graphics = s ? { Frame: `${s.frame.toFixed(1)} ms, script ${s.script.toFixed(1)} ms`, 'Draw calls': `${s.calls}, ${Math.round(s.triangles / 1000)}k triangles`, Memory: `${s.geometries} geometries, ${s.programs} programs`, People: `${s.people} drawn, scale ${s.pixels.toFixed(2)}` } : { Renderer: stage.kind }
      const data = {
        Input: input.listener, 'RMS / peak': db(o.rms) + ' / ' + db(o.peak), 'Noise floor': db(o.floor), Clipping: o.clipping ? 'yes' : 'no',
        'Bass / mid / high': [o.bass, o.mid, o.high].map(v => v.toFixed(2)).join(' / '), Transient: o.transient.toFixed(2),
        'Tempo shown': o.bpm ? o.bpm.toFixed(1) : '—', 'Tempo candidate': o.candidate ? o.candidate.toFixed(1) : '—', 'Half/double option': o.alternate ? o.alternate.toFixed(1) : '—',
        Confidence: percent(o.confidence), 'Kick regularity': percent(o.regularity), 'Off-grid hits': percent(o.clutter),
        Pulse: o.pulse, State: `${o.state} ${o.stateFor.toFixed(0)} s`, Anticipation: percent(room.anticipation), 'Mean trust': percent(room.trust),
        Crowd: Object.entries(room.states).filter(([, n]) => n).map(([s, n]) => s + ' ' + n).join(', '), ...graphics
      }
      table.replaceChildren(...Object.entries(data).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v))))
      reasons.replaceChildren(...o.reasons.map(r => h('li', {}, r)))
    }
  }
}
