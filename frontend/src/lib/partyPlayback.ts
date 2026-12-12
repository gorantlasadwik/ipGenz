// Keep a camera preview independent of remote audio policy and the party handshake.
export type PlaybackPrompt = '' | 'Enable sound' | 'Play video' | 'Start preview'

export function bindLiveVideo(el: HTMLVideoElement, stream: MediaStream, preview: boolean,
  prompt: (message: PlaybackPrompt) => void) {
  const video = stream.getVideoTracks()[0]
  const sound = stream.getAudioTracks()[0]
  let active = true
  let pending = false
  let watchdog: ReturnType<typeof setTimeout> | undefined
  const current = () => active && el.srcObject === stream

  el.playsInline = true
  el.defaultMuted = !sound
  el.muted = !sound
  el.srcObject = stream
  prompt('')

  const check = () => {
    clearTimeout(watchdog)
    if (!video || !current()) return
    watchdog = setTimeout(() => {
      if (current() && (!el.videoWidth || el.paused || video.muted)) prompt(preview ? 'Start preview' : 'Play video')
    }, 4500)
  }
  const play = async () => {
    if (!current() || pending) return
    pending = true
    check()
    try {
      await el.play()
      if (current()) prompt(sound && el.muted ? 'Enable sound' : '')
    } catch {
      if (!current()) return
      if (video && sound && !el.muted) {
        // A mobile browser can allow the picture while waiting for a tap for audio.
        el.muted = true
        try {
          await el.play()
          if (current()) prompt('Enable sound')
          return
        } catch { /* Show one visible user-gesture control below. */ }
      }
      if (current()) prompt(preview ? 'Start preview' : sound ? 'Enable sound' : 'Play video')
    } finally { pending = false }
  }
  const visible = () => { if (document.visibilityState === 'visible') void play() }
  video?.addEventListener('unmute', play)
  video?.addEventListener('mute', check)
  sound?.addEventListener('unmute', play)
  el.addEventListener('loadedmetadata', play)
  document.addEventListener('visibilitychange', visible)
  void play()
  return () => {
    active = false
    clearTimeout(watchdog)
    video?.removeEventListener('unmute', play)
    video?.removeEventListener('mute', check)
    sound?.removeEventListener('unmute', play)
    el.removeEventListener('loadedmetadata', play)
    document.removeEventListener('visibilitychange', visible)
    if (el.srcObject === stream) el.srcObject = null
  }
}
