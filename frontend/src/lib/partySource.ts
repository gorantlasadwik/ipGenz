type Capturable = HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream }

// Browsers without element capture can stream painted frames and Web Audio.
// The originating video still needs to permit cross-origin access.
export function capturePresentation(el: Capturable, stop: AbortSignal, offerAudio: (ctx:AudioContext) => void) {
  const capture = el.captureStream || el.mozCaptureStream
  if (capture) {
    try {
      const stream = capture.call(el)
      if (stream.getVideoTracks().length) return stream
      stream.getTracks().forEach(t => t.stop())
    } catch { /* Try the canvas path below. */ }
  }
  const canvas = document.createElement('canvas')
  const scale = Math.min(1,1280 / el.videoWidth,720 / el.videoHeight)
  canvas.width = Math.max(2,Math.round(el.videoWidth * scale / 2) * 2)
  canvas.height = Math.max(2,Math.round(el.videoHeight * scale / 2) * 2)
  const ctx = canvas.getContext('2d')
  if (!ctx || !canvas.captureStream) throw Error('Capture unavailable')
  const paint = () => ctx.drawImage(el,0,0,canvas.width,canvas.height)
  paint()
  const stream = canvas.captureStream(24)
  const audio = new AudioContext()
  const frames = setInterval(() => {
    if (!el.paused && el.readyState >= 2) paint()
  },1000/24)
  stop.addEventListener('abort',() => {
    clearInterval(frames)
    stream.getTracks().forEach(track => track.stop())
    void audio?.close().catch(() => {})
  },{once:true})
  const input = audio.createMediaElementSource(el)
  const sound = audio.createMediaStreamDestination()
  input.connect(audio.destination)
  input.connect(sound)
  stream.addTrack(sound.stream.getAudioTracks()[0])
  if (audio.state !== 'running') offerAudio(audio)
  return stream
}
