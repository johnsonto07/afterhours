import { createExtractor } from './features.js'

class Listener extends AudioWorkletProcessor {
  constructor() {
    super()
    this.batch = []
    this.running = true
    this.push = createExtractor(sampleRate, m => {
      this.batch.push(m)
      if (this.batch.length === 2) { this.port.postMessage(this.batch); this.batch = [] }
    })
    this.port.onmessage = () => { this.running = false }
  }

  process([input]) {
    const mono = this.mono ??= new Float32Array(128)
    mono.fill(0)
    for (const channel of input) for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / input.length
    this.push(mono, currentFrame / sampleRate)
    return this.running
  }
}
registerProcessor('after-hours-listener', Listener)
