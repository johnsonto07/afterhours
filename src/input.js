import { createExtractor } from './audio/features.js'
import { createDemoSignal } from './audio/demo.js'

// Every adapter has the same shape: now(), onMeasure, onReset, onProblem, onResume, close().
// Measurement times and now() come from one clock per adapter.
const noop = () => {}
const handlers = () => ({ onMeasure: noop, onReset: noop, onProblem: noop, onResume: noop, onEnded: noop })

export class InputError extends Error {
  constructor(code, message) { super(message); this.code = code }
}

const MESSAGES = {
  NotAllowedError: 'Microphone access was blocked. Allow it from the icon in your address bar, then try again.',
  NotFoundError: 'No audio input was found. Plug one in or check your system sound settings.',
  NotReadableError: 'That input is in use by another app or unavailable. Close the other app or pick another input.',
  OverconstrainedError: 'That input is no longer connected. Pick another one.'
}

async function attachListener(context, node, emit) {
  if (context.audioWorklet && globalThis.AudioWorkletNode) {
    try {
      await context.audioWorklet.addModule(new URL('./audio/worklet.js', import.meta.url))
      const worklet = new AudioWorkletNode(context, 'after-hours-listener', { numberOfInputs: 1, numberOfOutputs: 1 })
      worklet.port.onmessage = ({ data }) => { for (const m of data) emit(m) }
      node.connect(worklet)
      // The worklet writes silence. Connecting it only keeps the graph running.
      worklet.connect(context.destination)
      return { type: 'AudioWorklet', stop() { worklet.port.postMessage('stop'); worklet.port.onmessage = null; node.disconnect(worklet); worklet.disconnect() } }
    } catch (error) { console.warn('AudioWorklet unavailable, using the fallback listener.', error) }
  }
  // Older browsers. Sample counts still give audio-clock times; only delivery is less smooth.
  const processor = context.createScriptProcessor(1024, 2, 1)
  const push = createExtractor(context.sampleRate, emit)
  let start = null, frames = 0
  processor.onaudioprocess = ({ inputBuffer: buffer }) => {
    start ??= context.currentTime
    const mono = new Float32Array(buffer.length)
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const channel = buffer.getChannelData(c)
      for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / buffer.numberOfChannels
    }
    push(mono, start + frames / context.sampleRate)
    frames += mono.length
  }
  node.connect(processor)
  processor.connect(context.destination)
  return { type: 'ScriptProcessor fallback', stop() { processor.onaudioprocess = null; node.disconnect(processor); processor.disconnect() } }
}

function watchContext(context, input) {
  context.onstatechange = () => {
    if (input.closed) return
    if (context.state === 'running') input.onResume()
    else input.onProblem('suspended', 'The browser paused audio for this tab.')
  }
}

export async function listInputs() {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default')
}

export async function openLive({ deviceId = '', signal } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new InputError('insecure', 'Live audio needs HTTPS or localhost.')
  const context = new AudioContext({ latencyHint: 'interactive' })
  let stream, listener
  const release = () => { stream?.getTracks().forEach(t => { t.onended = null; t.stop() }); if (context.state !== 'closed') context.close() }
  // A permission prompt can be answered long after the person moved on.
  const check = () => { if (signal?.aborted) throw new InputError('cancelled', 'Cancelled') }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    })
    check()
    await context.resume()
    const track = stream.getAudioTracks()[0]
    const input = {
      ...handlers(), kind: 'live', label: track.label || 'Audio input', deviceId: track.getSettings().deviceId ?? deviceId, closed: false, paused: false,
      now: () => context.currentTime,
      resume: () => context.resume(),
      close() { if (input.closed) return; input.closed = true; listener?.stop(); release() }
    }
    listener = await attachListener(context, context.createMediaStreamSource(stream), m => { if (!input.closed) input.onMeasure(m) })
    check()
    input.listener = listener.type
    track.onended = () => input.onProblem('lost', 'The audio input was disconnected.')
    watchContext(context, input)
    return input
  } catch (error) {
    listener?.stop(); release()
    if (error instanceof InputError) throw error
    throw new InputError(error.name, MESSAGES[error.name] ?? 'The input could not be opened. Try another device.')
  }
}

export async function openFile(file, { signal } = {}) {
  const url = URL.createObjectURL(file), audio = new Audio()
  audio.preload = 'auto'
  try {
    await new Promise((resolve, reject) => {
      const bad = () => reject(new InputError('unsupported', 'This browser cannot play ' + file.name + '. Try an MP3 or WAV file.'))
      audio.onloadedmetadata = () => audio.duration > 0 ? resolve() : bad()
      audio.onerror = bad
      signal?.addEventListener('abort', () => reject(new InputError('cancelled', 'Cancelled')), { once: true })
      audio.src = url
    })
  } catch (error) {
    audio.removeAttribute('src'); URL.revokeObjectURL(url)
    throw error
  }
  const context = new AudioContext({ latencyHint: 'interactive' })
  const source = context.createMediaElementSource(audio), volume = context.createGain()
  // The listener taps the signal before the volume control, so volume never affects the crowd.
  source.connect(volume).connect(context.destination)
  let listener
  const input = {
    ...handlers(), kind: 'file', label: file.name, size: file.size, closed: false, paused: true,
    now: () => context.currentTime,
    resume: () => context.resume(),
    media: {
      get time() { return audio.currentTime }, get duration() { return audio.duration },
      get volume() { return volume.gain.value }, set volume(v) { volume.gain.value = v },
      async play() { await context.resume(); await audio.play() },
      pause: () => audio.pause(),
      seek(t) { audio.currentTime = Math.min(Math.max(0, t), Math.max(0, audio.duration - 0.05)) }
    },
    close() {
      if (input.closed) return
      input.closed = true
      listener?.stop()
      audio.onplaying = audio.onpause = audio.onseeking = audio.onended = audio.onerror = null
      audio.pause(); audio.removeAttribute('src'); audio.load(); URL.revokeObjectURL(url)
      if (context.state !== 'closed') context.close()
    }
  }
  listener = await attachListener(context, source, m => { if (!input.closed && !input.paused) input.onMeasure(m) })
  input.listener = listener.type
  audio.onplaying = () => { if (input.paused) { input.paused = false; input.onReset('play') } }
  audio.onpause = () => { input.paused = true }
  audio.onseeking = () => input.onReset('seek')
  audio.onended = () => { input.paused = true; input.onEnded() }
  audio.onerror = () => input.onProblem('lost', 'Playback stopped because the file could not be read.')
  watchContext(context, input)
  if (signal?.aborted) { input.close(); throw new InputError('cancelled', 'Cancelled') }
  return input
}

export function openDemo() {
  const now = () => performance.now() / 1000
  const demo = createDemoSignal(now())
  const input = {
    ...handlers(), kind: 'demo', label: 'Silent demo', closed: false, paused: false, listener: 'Simulated measurements', now, demo,
    resume: noop,
    close() { input.closed = true; clearInterval(timer) }
  }
  let last = now()
  const timer = setInterval(() => {
    const t = now()
    // After a long sleep, start fresh instead of replaying the gap.
    if (t - last > 2) { demo.advance(t, noop); input.onReset('gap') } else demo.advance(t, m => input.onMeasure(m))
    last = t
  }, 20)
  return input
}
