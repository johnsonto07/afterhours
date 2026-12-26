// Every sound here is synthesized at run time, so there are no samples to license.
// It has its own AudioContext and output bus and shares no node with the analyser.
export function createCrowdSound() {
  let context, bus, murmur, voices, noise, level = 0, target = 0, nextCheer = 0, nextWhistle = 0, wasReleased = false

  function start() {
    if (context) return
    context = new AudioContext()
    bus = context.createGain(); bus.gain.value = 0
    const limit = context.createDynamicsCompressor()
    limit.threshold.value = -18; limit.ratio.value = 12
    bus.connect(limit).connect(context.destination)
    noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    murmur = context.createGain(); murmur.gain.value = 0.2; murmur.connect(bus)
    // Speech-band noise with each band fading at its own syllable-like rate.
    voices = [310, 520, 760, 1150, 1900].map((f, i) => {
      const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain(), wobble = context.createOscillator(), depth = context.createGain()
      source.buffer = noise; source.loop = true; source.playbackRate.value = 0.8 + i * 0.07
      filter.type = 'bandpass'; filter.frequency.value = f; filter.Q.value = 3.5
      gain.gain.value = 0.35 / (1 + i * 0.5); wobble.frequency.value = 2.1 + i * 0.83; depth.gain.value = 0.16 / (1 + i * 0.5)
      wobble.connect(depth).connect(gain.gain); source.connect(filter).connect(gain).connect(murmur)
      source.start(0, i * 0.4); wobble.start()
      return [source, wobble]
    })
  }

  function cheer(strength) {
    const t = context.currentTime
    for (let i = 0; i < 7; i++) {
      const at = t + Math.random() * 0.5, voice = context.createOscillator(), filter = context.createBiquadFilter(), gain = context.createGain(), pitch = 190 + Math.random() * 280
      voice.type = 'sawtooth'
      voice.frequency.setValueAtTime(pitch, at); voice.frequency.linearRampToValueAtTime(pitch * 1.4, at + 0.25); voice.frequency.linearRampToValueAtTime(pitch * 1.1, at + 1.3)
      filter.type = 'bandpass'; filter.frequency.value = 750 + Math.random() * 700; filter.Q.value = 2.2
      gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(0.05 * strength, at + 0.15); gain.gain.exponentialRampToValueAtTime(0.0005, at + 1.5)
      voice.connect(filter).connect(gain).connect(bus); voice.start(at); voice.stop(at + 1.6)
    }
    const air = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain()
    air.buffer = noise; filter.type = 'bandpass'; filter.frequency.value = 1500; filter.Q.value = 0.6
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.28 * strength, t + 0.3); gain.gain.exponentialRampToValueAtTime(0.001, t + 2.6)
    air.connect(filter).connect(gain).connect(bus); air.start(t); air.stop(t + 2.7)
  }

  function whistle() {
    const t = context.currentTime, tone = context.createOscillator(), gain = context.createGain()
    tone.frequency.setValueAtTime(1900, t); tone.frequency.linearRampToValueAtTime(2900, t + 0.18); tone.frequency.linearRampToValueAtTime(2300, t + 0.45)
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.03, t + 0.05); gain.gain.linearRampToValueAtTime(0, t + 0.5)
    tone.connect(gain).connect(bus); tone.start(t); tone.stop(t + 0.55)
  }

  return {
    set(on, volume) { target = on ? volume * 0.6 : 0; if (on) { start(); context.resume() } },
    update(room, observation) {
      if (!context || context.state !== 'running') return
      const t = context.currentTime
      // Duck under busy music. People are easiest to hear in the gaps.
      const duck = observation?.audible ? 1 - 0.65 * observation.level : 1
      level += (target * duck - level) * 0.12
      bus.gain.setTargetAtTime(level, t, 0.04)
      if (!target) return
      murmur.gain.setTargetAtTime(0.1 + 0.25 * (1 - room.energy) + room.anticipation * 0.15, t, 0.5)
      const released = room.release > 0.5
      if (released && !wasReleased && t > nextCheer) { cheer(0.6 + room.release * 0.6); nextCheer = t + 6 }
      wasReleased = released
      if ((room.anticipation > 0.6 || room.energy > 0.85) && t > nextWhistle) { if (nextWhistle) whistle(); nextWhistle = t + 7 + Math.random() * 14 }
    },
    close() { if (!context) return; for (const v of voices) for (const n of v) n.stop(); context.close(); context = null; level = target = nextCheer = nextWhistle = 0 }
  }
}
