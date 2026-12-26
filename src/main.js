import { $, h, time, percent } from './ui/dom.js'
import { createRooms } from './ui/rooms.js'
import { createSetup } from './ui/setup.js'
import { createRecords } from './ui/records.js'
import { createDiagnostics } from './ui/diagnostics.js'
import { createFlatStage } from './render/flat.js'
import { createCrowd, STEP } from './sim/crowd.js'
import { createCrowdSound } from './audio/crowd-sound.js'
import { DEMO_PATTERNS } from './audio/demo.js'
import { openFile, openLive } from './input.js'
import { createSession } from './session/session.js'
import { createStore, loadPrefs, savePrefs } from './session/store.js'
import { loadCareer, resetCareer, saveCareer, settleGig } from './session/career.js'
import { venueById } from './venues.js'

const prefs = loadPrefs(), store = await createStore(), sound = createCrowdSound()
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)')
const reduced = () => prefs.motion === 'reduced' || (prefs.motion === 'system' && systemMotion.matches)
let career = loadCareer(), screen = 'landing', session = null, last = null, ambient = null, stage = null, skipIntro = null
let latestSave = 0, busy = false

const remember = () => savePrefs(prefs)
const applyMotion = () => document.documentElement.classList.toggle('reduced', reduced())
systemMotion.addEventListener('change', applyMotion)
applyMotion()

/* Stage */
let stageRequest = 0
async function chooseStage() {
  const mine = ++stageRequest
  let next = null
  if (prefs.quality !== 'flat') {
    try {
      const { createStage } = await import('./render/stage.js')
      if (mine !== stageRequest) return
      next = createStage($('stage'), { quality: prefs.quality, onLost: () => { prefs.quality = 'flat'; chooseStage(); toast('3D stopped working, so the room switched to 2D.') } })
    } catch (error) { console.warn('3D is unavailable, using the 2D room.', error) }
  }
  if (mine !== stageRequest) return next?.dispose()
  stage?.dispose()
  stage = next ?? createFlatStage($('club'))
  setRoom(session?.venue.id ?? prefs.venue)
}
function setRoom(id) {
  const venue = venueById(id)
  ambient = createCrowd({ venue })
  document.documentElement.style.setProperty('--accent', venue.colors.accent)
  stage?.setVenue(venue, ambient.room)
}

/* Screens */
function show(name) {
  if (name !== 'setup') setup.close()
  if (name !== 'recap' && name !== 'dashboard') records.stopPlayer()
  screen = document.body.dataset.screen = name
  for (const id of ['landing', 'venues', 'setup', 'play', 'recap', 'dashboard', 'lab']) $(id).hidden = id !== name
  if (name !== 'play') document.body.classList.remove('calm', 'bare')
  $('status').textContent = ''
  if (name === 'landing') { $('resume').hidden = !prefs.source; stage?.home?.() }
  $(name).scrollTop = 0
  $(name).querySelector('h2')?.focus({ preventScroll: true })
}
function finishIntro() { skipIntro?.(); skipIntro = null; $('skip').hidden = true }
function openRooms() { finishIntro(); rooms.open(); setRoom(prefs.mode === 'career' ? rooms.gig.venue : prefs.venue); show('venues') }
function openSetup() { finishIntro(); show('setup'); setup.open() }
async function openDashboard() { finishIntro(); await records.dashboard(); show('dashboard') }
async function openLab() {
  const { createLab } = await import('./ui/lab.js')
  createLab($('lab'), { store, confirm: ask, back: openDashboard })
  show('lab')
}

const rooms = createRooms({
  prefs, career: () => career, onNext: () => { remember(); openSetup() },
  onRoom: id => { if (prefs.mode !== 'career') prefs.venue = id; remember(); setRoom(id) }
})
const setup = createSetup({ prefs, gig: () => rooms.gig, onStart: begin })
const records = createRecords({
  store, career: () => career, confirm: ask, setCareer: () => { career = resetCareer() },
  actions: {
    again: () => { setRoom(last.venue); openSetup() }, rooms: openRooms, dashboard: openDashboard, lab: openLab,
    practice: id => { prefs.mode = 'practice'; prefs.exercise = id; remember(); openSetup() },
    career: gig => { prefs.mode = 'career'; if (gig) rooms.choose(gig); openRooms() }
  }
})
const dev = createDiagnostics($('dev'), () => bookmark())

function ask(title, text, action) {
  $('confirm-title').textContent = title; $('confirm-text').textContent = text; $('confirm-yes').textContent = action
  const dialog = $('confirm')
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true }))
}

/* Performance */
function listen(input) {
  input.onProblem = (code, text) => { session.hold(); notice(code, text) }
  input.onResume = () => { if ($('notice').dataset.code === 'suspended') { session.release(); $('notice').hidden = true } }
  input.onEnded = () => { showControls(true); toast('The file finished. Seek back, replace it or end the set.') }
  $('transport').hidden = !input.media
  $('patterns').hidden = !input.demo
  if (input.media) { input.media.volume = prefs.volume; $('volume').value = prefs.volume; $('seek').max = input.media.duration }
}

async function begin(input, exercise) {
  if (session) { input.close(); return }
  const gig = rooms.gig, venue = venueById(gig?.venue ?? prefs.venue)
  remember()
  dev.reset()
  session = createSession({
    input, venue, mode: prefs.mode, gig, exercise,
    onEvent: e => { dev.event(e); if (e.type === 'clip') toast(e.text) },
    onObservation: o => dev.observe(o, session.room)
  })
  latestSave = 0
  stage.setVenue(venue, session.room)
  listen(input)
  $('notice').hidden = true
  $('patterns').replaceChildren(...DEMO_PATTERNS.map((name, i) => h('button', { 'aria-pressed': String(i === 0), onclick: e => { input.demo?.select(i); for (const b of $('patterns').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)) } }, name)))
  show('play')
  updateSound()
  showControls()
  if (input.media) await input.media.play().catch(() => { showControls(true); toast('Press Play to start the file.') })
}

async function save(complete) {
  const data = complete ? session.end() : session.export(false)
  if (data.summary.duration >= 3) await store.put({ sessions: data.summary, timelines: data.timeline })
  return data
}

async function finish() {
  if (!session || busy) return
  busy = true
  try {
    const current = session, saving = save(true)
    session = null
    sound.close()
    const { summary, timeline } = await saving
    let reward = null
    if (current.mode === 'career') {
      reward = settleGig({ career, gig: current.gig, goals: current.goals, mode: current.mode, source: summary.source })
      career = reward.career
      saveCareer(career)
    }
    last = summary
    setRoom(summary.venue)
    records.recap(summary, timeline, reward)
    show('recap')
  } finally { busy = false }
}
async function leave() {
  if (!session) return true
  if (!await ask('End this set?', 'The crowd goes home and the set is saved with what you have played so far.', 'End set')) return false
  await finish()
  return true
}

function notice(code, text) {
  $('notice').dataset.code = code
  $('notice-text').textContent = text + ' Scoring is paused.'
  $('notice-fix').textContent = code === 'suspended' ? 'Resume audio' : session.input.kind === 'file' ? 'Choose file' : 'Reconnect'
  $('notice').hidden = false
  showControls(true)
  $('notice-fix').focus()
}
$('notice-fix').onclick = async () => {
  const input = session?.input
  if (!input || busy) return
  if ($('notice').dataset.code === 'suspended') return input.resume()
  if (input.kind === 'file') return $('file').click()
  busy = true
  const mine = session
  try {
    const next = await openLive({ deviceId: input.deviceId }).catch(() => openLive())
    if (session !== mine) return next.close()
    session.attach(next); listen(next)
    $('notice').hidden = true
  } catch (error) { $('notice-text').textContent = error.message }
  finally { busy = false }
}
$('notice-end').onclick = $('end').onclick = finish

$('file').onchange = async () => {
  const file = $('file').files[0]
  $('file').value = ''
  if (!file) return
  if (!session) return setup.useFile(file)
  const mine = session
  try {
    const next = await openFile(file)
    if (session !== mine) return next.close()
    session.attach(next); listen(next)
    $('notice').hidden = true
    await next.media.play()
  } catch (error) { toast(error.message) }
}
$('replace').onclick = () => $('file').click()
$('toggle').onclick = () => { const { input } = session; input.paused ? input.media.play().catch(() => toast('The file could not be played.')) : input.media.pause() }
$('seek').oninput = () => { $('clock').textContent = time($('seek').value) + ' / ' + time(session.input.media.duration) }
$('seek').onchange = () => session?.input.media.seek(Number($('seek').value))
$('volume').oninput = () => { prefs.volume = session.input.media.volume = Number($('volume').value); remember() }

function bookmark() { if (session) toast('Bookmarked ' + time(session.bookmark().t)) }
$('bookmark').onclick = bookmark
$('diagnostics').onclick = () => { $('dev').hidden = !$('dev').hidden; $('diagnostics').setAttribute('aria-pressed', String(!$('dev').hidden)) }
$('hide-hud').onclick = () => toggleHud()
$('crowd-sound').onclick = () => {
  const kind = session.input.kind, on = prefs.muted || !prefs.crowdSound[kind]
  prefs.crowdSound[kind] = on
  if (on) prefs.muted = false
  remember(); updateSound()
  if (on && kind === 'live') toast('With an open mic, use headphones for crowd sound so it does not reach the input.')
}
function updateSound() {
  const on = !!session && !prefs.muted && prefs.crowdSound[session.input.kind]
  sound.set(on, prefs.crowdVolume)
  $('crowd-sound').textContent = on ? 'Crowd sound on' : 'Crowd sound off'
  $('crowd-sound').setAttribute('aria-pressed', String(on))
}

let toastTimer = 0, calmTimer = 0
function toast(text) { $('toast').textContent = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').textContent = '' }, 4500) }
function showControls(stay = false) {
  document.body.classList.remove('calm')
  clearTimeout(calmTimer)
  if (screen !== 'play' || stay) return
  calmTimer = setTimeout(() => {
    // Leave controls up while someone is using them or needs to answer something.
    const using = document.activeElement?.closest('#controls, header, #dev') && document.activeElement.matches(':focus-visible')
    if (using || !$('notice').hidden || document.querySelector('dialog[open]') || (session?.input.media && session.input.paused)) return showControls()
    document.body.classList.add('calm')
  }, 3200)
}
const toggleHud = () => { const bare = document.body.classList.toggle('bare'); $('hide-hud').textContent = bare ? 'Show HUD' : 'Hide HUD' }
const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())?.catch(() => {})

for (const type of ['pointermove', 'pointerdown', 'focusin']) addEventListener(type, () => { if (screen === 'play') showControls() }, { passive: true })
addEventListener('keydown', e => {
  if (skipIntro && ['Escape', ' ', 'Enter'].includes(e.key) && !e.target.closest('button')) return finishIntro()
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input, select, textarea') || document.querySelector('dialog[open]')) return
  const key = e.key.toLowerCase()
  if (key === 'f' && document.fullscreenEnabled) toggleFull()
  if (screen !== 'play') return
  if (key === 'h') toggleHud()
  else if (key === 'b') bookmark()
  if (key === 'escape') { document.body.classList.remove('bare'); $('hide-hud').textContent = 'Hide HUD' }
  if (key === 'escape' || key === 'tab') showControls()
})
$('full').hidden = !document.fullscreenEnabled
$('full').onclick = toggleFull

/* Settings */
$('settings-open').onclick = () => {
  const field = (label, control) => h('label', { className: 'field' }, h('span', {}, label), control)
  const choice = (key, options, after) => h('select', { onchange: e => { prefs[key] = e.target.value; remember(); after?.() } }, options.map(([v, n]) => new Option(n, v, false, prefs[key] === v)))
  const range = (key, min, after) => h('input', { type: 'range', min, max: 1, step: 0.05, value: prefs[key], oninput: e => { prefs[key] = Number(e.target.value); remember(); after?.() } })
  $('settings').replaceChildren(h('h2', { id: 'settings-title' }, 'Settings'),
    field('Motion', choice('motion', [['system', 'Follow system'], ['reduced', 'Reduced'], ['full', 'Full']], applyMotion)),
    field('Light intensity', range('light', 0.2)),
    field('Mute crowd sound everywhere', h('input', { type: 'checkbox', checked: prefs.muted, onchange: e => { prefs.muted = e.target.checked; remember(); updateSound() } })),
    field('Crowd sound volume', range('crowdVolume', 0, updateSound)),
    field('Graphics', choice('quality', [['auto', 'Automatic'], ['high', 'High'], ['low', 'Low'], ['flat', '2D']], chooseStage)),
    h('p', { className: 'faint', style: 'margin-top:12px' }, stage ? 'Now drawing with ' + stage.kind + '. ' : '', 'Keys during a set: H hides the HUD, F is full screen, B bookmarks, Esc shows controls.'),
    h('form', { method: 'dialog', className: 'row end' }, h('button', { className: 'main' }, 'Done')))
  $('settings').showModal()
}

/* Navigation */
$('home').onclick = async e => { e.preventDefault(); if (await leave() && screen !== 'recap') show('landing') }
$('enter').onclick = openRooms
$('to-dashboard').onclick = openDashboard
$('resume').onclick = openSetup
$('skip').onclick = finishIntro
$('venues-back').onclick = () => show('landing')
$('setup-back').onclick = openRooms
addEventListener('beforeunload', e => { if (session && session.elapsed > 5 && session.input.kind !== 'demo') e.preventDefault() })
addEventListener('pagehide', () => { if (session) { save(true); session = null } setup.close(); sound.close() })
// A page restored from the back/forward cache has already closed its audio.
addEventListener('pageshow', e => { if (e.persisted) show('landing') })
addEventListener('resize', () => stage?.resize())
document.addEventListener('visibilitychange', () => { if (!document.hidden) session?.input.resume() })

/* Loop */
let previous = performance.now(), idleClock = 0, readAt = 0
function readout(now) {
  if (now - readAt < 0.15) return
  readAt = now
  const o = session.observation, live = o && !session.held
  $('energy').textContent = percent(session.room.energy)
  $('energy-bar').value = Math.round(session.room.energy * 100)
  $('bpm').textContent = live && o.bpm ? Math.round(o.bpm) : '—'
  const { media } = session.input
  if (media) {
    $('toggle').textContent = session.input.paused ? 'Play' : 'Pause'
    if (document.activeElement !== $('seek') || !$('seek').matches(':active')) { $('seek').value = media.time; $('clock').textContent = time(media.time) + ' / ' + time(media.duration) }
  }
  const text = session.goals.map(g => `${g.done ? 'Done' : g.seconds > 3 ? time(g.progress) + ' of ' + time(g.seconds) : g.progress + ' of ' + g.seconds}: ${g.text}`)
  if ($('objectives').dataset.text !== text.join()) { $('objectives').dataset.text = text.join(); $('objectives').replaceChildren(...text.map(t => h('li', {}, t))) }
  if (session.elapsed - latestSave > 30) { latestSave = session.elapsed; save(false) }
}

function frame(ms) {
  const now = ms / 1000, dt = Math.min(0.1, Math.max(0, (ms - previous) / 1000))
  previous = ms
  const resting = !session || session.held || (session.input.media && session.input.paused)
  let alpha = 1
  if (resting) {
    idleClock += dt
    while (idleClock >= STEP) {
      idleClock -= STEP
      // Before a set, the house system is playing and people are warming up.
      if (session) session.idle()
      else ambient?.step({ state: 'groove', pulse: 'steady', confidence: 0.42, regularity: 0.5, period: 0.5, phase: ambient.room.t / 0.5 % 1, events: [], bassOutFor: 0, silentFor: 0 })
    }
    alpha = idleClock / STEP
  } else alpha = session.alpha()
  const room = session?.room ?? ambient?.room
  if (session) { readout(now); dev.draw(session.observation, room, session.input, now, stage); sound.update(room, session.observation) }
  if (stage && room) stage.frame({ dt, alpha, room, reduced: reduced(), light: prefs.light, playing: screen === 'play' })
  requestAnimationFrame(frame)
}

await chooseStage()
show('landing')
if (!reduced() && !prefs.seen) { $('skip').hidden = false; skipIntro = stage.intro(() => { skipIntro = null; $('skip').hidden = true }) }
prefs.seen = true
remember()
requestAnimationFrame(frame)
