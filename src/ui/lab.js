import { h, time } from './dom.js'
import { download } from './records.js'
import { measureBuffer } from '../audio/features.js'
import { BASELINES, describeWindow, evaluate, LABELS, LEAD_IN, readiness } from '../eval/evaluate.js'

const LIMIT = 15 * 60

export async function createLab(root, { store, confirm, back }) {
  let file = null, url = null, samples = null, rate = 0, start = null, end = null
  const message = h('p', { className: 'problem', role: 'alert' }), audio = h('audio', { controls: true, hidden: true, style: 'width:100%' })
  const range = h('p', {}, 'Choose a recording first.'), pair = h('input', { type: 'text', id: 'pair', placeholder: 'Track A into Track B', maxLength: 80 }), label = h('select', { id: 'label' }, LABELS.map(l => new Option(l.name, l.id)))
  const list = h('div'), results = h('div')
  const close = () => { audio.pause(); if (url) URL.revokeObjectURL(url); url = samples = null }
  const examples = async () => { const windows = new Map((await store.all('windows')).map(w => [w.id, w.window])); return (await store.all('labels')).map(l => ({ ...l, window: windows.get(l.id) })).filter(e => e.window) }

  async function choose(e) {
    close(); message.textContent = ''; file = e.target.files[0]
    if (!file) return
    range.textContent = 'Reading the file on this computer.'
    const context = new OfflineAudioContext(1, 1, 44100)
    try {
      const probe = URL.createObjectURL(file)
      audio.src = url = probe
      await new Promise((ok, bad) => { audio.onloadedmetadata = ok; audio.onerror = () => bad(new Error('This browser cannot read that file. Try MP3 or WAV.')) })
      if (audio.duration > LIMIT) throw new Error('Use a recording under 15 minutes. Trim longer sets around the blend.')
      const buffer = await context.decodeAudioData(await file.arrayBuffer())
      rate = buffer.sampleRate; samples = new Float32Array(buffer.length)
      for (let c = 0; c < buffer.numberOfChannels; c++) { const data = buffer.getChannelData(c); for (let i = 0; i < samples.length; i++) samples[i] += data[i] / buffer.numberOfChannels }
      audio.hidden = false; start = end = null; showRange()
    } catch (error) { message.textContent = error.message || 'That file could not be read.'; audio.hidden = true; range.textContent = 'Choose a recording first.' }
  }
  const showRange = () => { range.textContent = start === null ? 'Play to the start of the blend and mark it.' : `From ${time(start)} to ${end === null ? 'not marked yet' : time(end)}.` }

  async function add() {
    message.textContent = ''
    if (!samples) return message.textContent = 'Choose a recording first.'
    if (start === null || end === null || end - start < 4) return message.textContent = 'Mark a start and an end at least 4 seconds apart.'
    if (!pair.value.trim()) return message.textContent = 'Name the track pair, so versions of the same blend are grouped.'
    const from = Math.max(0, start - LEAD_IN), slice = samples.subarray(Math.floor(from * rate), Math.ceil(end * rate))
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    const saved = await store.put({
      labels: { id, pair: pair.value.trim(), label: label.value, start, end, file: { name: file.name, size: file.size }, createdAt: new Date().toISOString() },
      windows: { id, window: describeWindow(measureBuffer(slice, rate, from), start, end) }
    })
    if (!saved) message.textContent = 'Storage is blocked. This label lasts until you close the tab, so export it.'
    start = end = null; showRange(); draw()
  }

  async function draw() {
    const all = await examples(), ready = readiness(all), cell = c => c.of ? `${c.n} of ${c.of}` : '—'
    list.replaceChildren(all.length ? h('div', { className: 'scroll' }, h('table', { className: 'sessions' }, h('thead', {}, h('tr', {}, ['Track pair', 'Label', 'Part', ''].map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, all.map(e => h('tr', {}, h('td', {}, e.pair), h('td', {}, LABELS.find(l => l.id === e.label).name), h('td', {}, `${time(e.start)} to ${time(e.end)}`), h('td', {}, h('button', { className: 'small', onclick: async () => { await store.remove(['labels', 'windows'], e.id); draw() } }, 'Delete'))))))) : h('p', {}, 'No examples yet. Record the same blend twice, once clean and once rough on purpose, and tag both with the same pair name.'))
    results.replaceChildren(
      h('p', {}, `${ready.matched} matched clean and rough pairs, ${ready.intentional} intentional cuts or breakdowns.`),
      h('p', {}, ready.enough ? 'There is enough here for a first comparison.' : 'Treat these numbers as a preview. Aim for at least 10 matched pairs and 10 intentional moments before trusting them.'),
      all.length ? h('div', { className: 'scroll' }, h('table', { className: 'sessions' }, h('thead', {}, h('tr', {}, ['Method', 'Missed rough blends', 'False alarms, clean', 'False alarms, intentional', 'Uncertain'].map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, evaluate(all, BASELINES).map(r => h('tr', {}, h('td', {}, r.name), ...[r.missedRough, r.falseOnClean, r.falseOnIntentional, r.uncertain].map(c => h('td', {}, cell(c)))))))) : '',
      h('p', { className: 'faint', style: 'margin-top:12px' }, 'No trained model ships with After Hours. Training and validation are pending until there is labeled material.'),
      h('div', { className: 'row' }, h('button', { className: 'small', disabled: !all.length, onclick: () => download('after-hours-labels.json', { version: 1, examples: all }) }, 'Export labels and features'),
        h('button', { className: 'small', disabled: !all.length, onclick: async () => { if (await confirm('Delete every example?', 'All labels and feature windows are deleted. Your audio files are untouched.', 'Delete examples')) { await store.clear(['labels', 'windows']); draw() } } }, 'Delete all')))
  }

  root.replaceChildren(
    h('div', { className: 'heading' }, h('h2', { id: 'lab-title', tabIndex: -1 }, 'Transition lab'), h('button', { onclick: () => { close(); back() } }, 'Back to dashboard')),
    h('p', {}, 'Tag your own blends to measure how often the uneven-kick detector is right. Audio stays on this computer. Only your labels and measured features are saved, and only use recordings you have permission to process.'),
    h('div', { className: 'split block' },
      h('div', {}, h('h3', {}, 'Tag a blend'), h('label', { htmlFor: 'lab-file' }, 'Recording'), h('br'), h('input', { type: 'file', id: 'lab-file', accept: 'audio/*,.mp3,.wav', onchange: choose }), audio, range,
        h('div', { className: 'row' }, h('button', { onclick: () => { start = audio.currentTime; if (end !== null && end <= start) end = null; showRange() } }, 'Mark start'), h('button', { onclick: () => { end = audio.currentTime; showRange() } }, 'Mark end')),
        h('div', { className: 'field' }, h('label', { htmlFor: 'pair' }, 'Track pair'), pair), h('div', { className: 'field' }, h('label', { htmlFor: 'label' }, 'What it is'), label), message, h('button', { className: 'main', onclick: add }, 'Save example')),
      h('div', {}, h('h3', {}, 'How the detector does'), results)),
    h('div', { className: 'block' }, h('h3', {}, 'Examples'), list))
  await draw()
}
