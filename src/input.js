export async function connect(deviceId, onEnd) {
  const context = new AudioContext()
  let stream
  function close() {
    stream?.getTracks().forEach(track => track.stop())
    context.close()
  }
  try {
    await context.resume()
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false, noiseSuppression: false, autoGainControl: false
      }
    })
    stream.getAudioTracks()[0].onended = onEnd
    const analyser = context.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.12
    // No connection to speakers. Avoid feedback while listening to a mic.
    context.createMediaStreamSource(stream).connect(analyser)
    const wave = new Float32Array(analyser.fftSize)
    const bins = new Float32Array(analyser.frequencyBinCount)
    const limit = Math.floor(150 * analyser.fftSize / context.sampleRate)
    function read() {
      analyser.getFloatTimeDomainData(wave)
      analyser.getFloatFrequencyData(bins)
      let power = 0, bass = 0
      for (const sample of wave) power += sample * sample
      for (let i = 1; i <= limit; i++) bass += 10 ** (bins[i] / 20)
      return { rms: Math.sqrt(power / wave.length), bass }
    }
    return { read, close }
  } catch (error) {
    close()
    throw error
  }
}
