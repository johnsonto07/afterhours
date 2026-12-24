import { render } from './warehouse.js'
import { createRoom } from './energy.js'
import { connect } from './input.js'

const $ = id => document.getElementById(id)
const controls = document.querySelectorAll('[data-k]')
let room = createRoom()
let source = null, demo = false, mode = 0, last = 0
const intro = $('info').textContent

function select(value) {
  mode = value
  for (const button of controls) {
    const active = Number(button.dataset.k) === mode
    button.classList.toggle('on', active)
    button.setAttribute('aria-pressed', active)
  }
}

// Silent measurement fixtures exercise the same estimator as the microphone.
function preview(t) {
  if (mode === 2) return { rms: 0, bass: 0 }
  const offset = t % 1
  const second = mode === 1 ? 0.66 : 0.5
  const hit = offset < 0.1 || (offset >= second && offset < second + 0.1)
  return { rms: 0.1, bass: hit ? 1 : 0.01 }
}

function change(next = null, simulate = false) {
  source?.close()
  source = next
  demo = simulate
  room = createRoom()
  select(0)
  $('switches').hidden = !demo
  $('stop').hidden = !source && !demo
  $('demo').hidden = $('live').hidden = !!source || demo
  $('status').textContent = demo ? '● Preview' : source ? '● Live' : '● Standby'
  $('title').textContent = 'Read the room.'
  $('info').textContent = intro
  $('bar').value = 0
  $('pct').textContent = '—'
}

function frame(ms) {
  const t = ms / 1000
  const dt = Math.min(0.1, t - last)
  last = t
  const state = room(t, dt, demo ? preview(t) : source?.read())
  if (source || demo) {
    const e = state.energy
    $('bar').value = Math.round(100 * e)
    $('pct').textContent = $('bar').value + '%'
    $('title').textContent = e > 0.77 ? 'Hands up.' : e > 0.5 ? 'Locked in.'
      : e > 0.24 ? 'Finding the groove.' : 'Room cooling down.'
    $('info').textContent = demo ? 'Silent simulation · Change the pulse to test the crowd.' : state.message
  }
  render(t, state)
  requestAnimationFrame(frame)
}

for (const button of controls) button.onclick = () => select(Number(button.dataset.k))
$('demo').onclick = () => change(null, true)
$('stop').onclick = () => change()
$('cancel').onclick = () => $('box').close()
$('live').onclick = async () => {
  $('box').showModal()
  $('msg').textContent = ''
  const devices = $('devices')
  devices.length = 1
  try {
    for (const device of await navigator.mediaDevices.enumerateDevices()) {
      if (device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default') {
        devices.add(new Option(device.label || 'Input ' + devices.length, device.deviceId))
      }
    }
  } catch {
    $('msg').textContent = 'Use HTTPS or localhost and enable microphone access.'
  }
}

$('go').onclick = async () => {
  $('go').disabled = true
  try {
    const input = await connect($('devices').value, () => change())
    if (!$('box').open) return input.close()
    change(input)
    $('box').close()
  } catch {
    $('msg').textContent = 'Check microphone permissions, or try another device on HTTPS or localhost.'
  } finally {
    $('go').disabled = false
  }
}
$('full').hidden = !document.fullscreenEnabled
$('full').onclick = () => document.fullscreenElement
  ? document.exitFullscreen() : document.documentElement.requestFullscreen()
window.addEventListener('pagehide', () => change())
requestAnimationFrame(frame)
