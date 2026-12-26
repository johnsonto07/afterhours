import { $, h, segmented, time, MODES } from './dom.js'
import { listInputs, openDemo, openFile, openLive } from '../input.js'
import { createAnalyser } from '../analysis/analyser.js'
import { EXERCISES } from '../session/goals.js'
import { venueById } from '../venues.js'

const SOURCES = [{ id: 'live', name: 'Mic or line in' }, { id: 'file', name: 'Audio file' }, { id: 'demo', name: 'Silent demo' }]

export function createSetup({ prefs, gig, onStart }) {
  let input = null, attempt = null, ready = false, kind = 'live', heard = 0

  function drop() {
    attempt?.abort(); attempt = null
    if (input) { input.onMeasure = () => {}; input.close(); input = null }
    ready = false; heard = 0
    $('start').disabled = true
    $('signal-meter').value = 0
    $('signal-text').textContent = 'No input yet.'
    $('setup-error').textContent = ''
  }
  const enable = text => { ready = true; $('start').disabled = false; $('signal-text').textContent = text }

  // Each attempt can be cancelled, including while the browser's permission prompt is open.
  async function open(opener) {
    drop()
    const mine = attempt = new AbortController()
    try {
      const next = await opener(mine.signal)
      if (mine.signal.aborted) { next.close(); return null }
      return input = next
    } catch (error) {
      if (!mine.signal.aborted) $('setup-error').textContent = error.message
      return null
    }
  }

  async function connect(deviceId) {
    $('signal-text').textContent = 'Waiting for permission.'
    const live = await open(signal => openLive({ deviceId, signal }))
    if (!live) { if ($('signal-text').textContent.startsWith('Waiting')) $('signal-text').textContent = 'No input yet.'; return }
    const probe = createAnalyser()
    let shown = 0
    $('signal-text').textContent = 'Connected to ' + live.label + '. Play some music.'
    live.onMeasure = m => {
      const o = probe.update(m)
      if (o.audible && m.rms > 0.002) heard += m.dt
      if (m.t - shown < 0.05) return
      shown = m.t
      // A decibel scale from -60 to 0 dB, closer to what a mixer meter shows.
      $('signal-meter').value = m.peak > 0 ? Math.max(0, 1 + 20 * Math.log10(m.peak) / 60) : 0
      if (!ready && heard > 1) enable('Signal received from ' + live.label + '.')
      else if (ready && o.clipping) $('signal-text').textContent = 'Signal received, but it is clipping. Turn the input down.'
    }
    live.onProblem = (code, text) => { if (code === 'lost') { drop(); $('setup-error').textContent = text } }
    if (kind === 'live') drawLive(live.deviceId)
  }

  async function drawLive(selected = '') {
    const select = h('select', { id: 'devices' }, h('option', { value: '' }, 'Default input'))
    for (const d of await listInputs().catch(() => [])) select.add(new Option(d.label || 'Input ' + select.length, d.deviceId))
    if ([...select.options].some(o => o.value === selected)) select.value = selected
    if (kind !== 'live') return
    $('source-body').replaceChildren(
      h('label', { htmlFor: 'devices' }, 'Audio input'), select,
      h('div', { className: 'row' }, h('button', { className: input ? '' : 'main', id: 'connect', onclick: () => connect(select.value) }, input ? 'Reconnect' : 'Connect input')),
      h('p', { className: 'faint', style: 'margin-top:12px' }, 'Your browser asks for microphone access. Audio stays in this tab and is never recorded or played back.'),
      h('details', {}, h('summary', {}, 'Using a DDJ-FLX4 with Rekordbox'), h('ol', {},
        h('li', {}, 'The simplest way to start: play through speakers and use your laptop mic near one of them.'),
        h('li', {}, 'For a cleaner signal, pick an input that carries your master mix, such as a line input or a virtual audio device you route Rekordbox into.'),
        h('li', {}, 'Plugging in the controller is not enough. Browsers may not see its master output as an input.'),
        h('li', {}, 'Keep headphone cue out of the signal, or the crowd hears what you are cueing.'))))
    select.onchange = () => { if (input) connect(select.value) }
  }

  async function useFile(file) {
    const opened = await open(signal => openFile(file, { signal }))
    if (!opened) return
    opened.media.volume = prefs.volume
    enable(`${file.name}, ${time(opened.media.duration)}. It plays when you start.`)
  }

  function drawFile() {
    $('source-body').replaceChildren(
      h('p', {}, 'Choose a mix or track from this computer. It is played from disk and never uploaded.'),
      h('button', { className: 'main', onclick: () => $('file').click() }, 'Choose audio file'),
      h('p', { className: 'faint', style: 'margin-top:12px' }, 'MP3 and WAV work in every current browser. You can seek, pause and swap files during the set.'))
  }

  async function drawDemo() {
    $('source-body').replaceChildren(h('p', {}, 'No sound and no microphone. Simulated measurements show how the room answers a steady pulse, drift, a breakdown and silence.'),
      h('p', { className: 'faint' }, 'Demo sets are kept apart from your practice and never count toward Career.'))
    if (await open(async () => openDemo())) enable('Simulated signal ready.')
  }

  function select(id) {
    kind = id; drop()
    if (id === 'live') drawLive(); else if (id === 'file') drawFile(); else drawDemo()
  }

  $('start').onclick = () => {
    if (!ready || !input) return
    const chosen = input
    input = null; ready = false; attempt = null
    $('start').disabled = true
    prefs.source = kind
    onStart(chosen, EXERCISES.find(e => e.id === prefs.exercise))
  }

  return {
    close: drop, useFile, get active() { return kind === 'file' },
    open() {
      const venue = venueById(gig()?.venue ?? prefs.venue), current = gig()
      // Career only pays for real input, so the demo is not offered there.
      const sources = current ? SOURCES.filter(s => s.id !== 'demo') : SOURCES
      const start = sources.some(s => s.id === prefs.source) ? prefs.source : 'live'
      segmented($('sources'), sources, start, select)
      const about = h('p', { className: 'faint' })
      const exercise = h('select', { id: 'exercise', onchange: () => { prefs.exercise = exercise.value; describe() } }, EXERCISES.map(e => new Option(e.name, e.id, false, e.id === prefs.exercise)))
      const describe = () => { about.textContent = EXERCISES.find(e => e.id === prefs.exercise).about }
      describe()
      $('setup-room').replaceChildren(
        h('h3', {}, current ? `${current.name} at ${venue.name}` : `${venue.name}, ${MODES.find(m => m.id === prefs.mode).name.toLowerCase()}`),
        ...(current ? [h('p', {}, 'Objectives:'), h('ul', {}, current.goals.map(g => h('li', {}, `${g.text} (${g.rep} rep)`))), h('p', { className: 'faint' }, 'Input volume does not affect the crowd. Seeking restarts anything that must be held in a row.')]
          : prefs.mode === 'practice' ? [h('label', { htmlFor: 'exercise' }, 'Exercise'), exercise, about] : [h('p', {}, venue.about)]))
      select(start)
    }
  }
}
