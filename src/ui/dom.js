export const $ = id => document.getElementById(id)

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key in node && key !== 'list' && key !== 'form') node[key] = value
    else node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...children.flat().filter(c => c != null && c !== false))
  return node
}

export function svg(tag, props = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(props)) if (value != null) key.startsWith('on') ? node.addEventListener(key.slice(2), value) : node.setAttribute(key, value)
  node.append(...children.flat().filter(c => c != null))
  return node
}

// Radio buttons drawn as a switch, with the arrow keys people expect.
export function segmented(node, options, value, onSelect) {
  node.replaceChildren(...options.map(o => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(o.id === value), tabIndex: o.id === value ? 0 : -1, onclick: () => pick(o.id)
  }, o.name)))
  const pick = id => {
    ;[...node.children].forEach((b, i) => { const on = options[i].id === id; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1 })
    onSelect(id)
  }
  node.onkeydown = e => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const at = [...node.children].indexOf(document.activeElement), next = (at + step + options.length) % options.length
    node.children[next].focus(); pick(options[next].id)
  }
}

export const time = seconds => {
  const s = Math.max(0, Math.floor(seconds)), pad = n => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`
}
export const percent = x => Math.round(x * 100) + '%'
export const MODES = [
  { id: 'free', name: 'Free play', about: 'Play any room. No objectives and nothing to lose.' },
  { id: 'practice', name: 'Practice', about: 'Pick an exercise, bookmark moments and get feedback after the set.' },
  { id: 'career', name: 'Career', about: 'Start at a house party. Objectives are shown before each gig and earn reputation that unlocks the next room.' }
]
