// Budget per outgoing connection. Keep the camera small enough to coexist
// with a presentation, even when several peers are receiving it.
export const cameraLevels = [
  { maxBitrate: 128000, maxFramerate: 12, scaleResolutionDownBy: 1 },
  { maxBitrate: 78000, maxFramerate: 9, scaleResolutionDownBy: 1.5 },
  { maxBitrate: 42000, maxFramerate: 6, scaleResolutionDownBy: 2 },
]

export const cameraConstraints: MediaTrackConstraints = {
  width: { ideal: 320 }, height: { ideal: 180 }, frameRate: { ideal: 12 }, facingMode: { ideal: 'user' },
}

export async function openCamera(devices: Pick<MediaDevices, 'getUserMedia'>) {
  let stream: MediaStream
  try {
    stream = await devices.getUserMedia({video:cameraConstraints, audio:false})
  } catch (error) {
    if (!(error instanceof Error) || !['OverconstrainedError','ConstraintNotSatisfiedError','TypeError'].includes(error.name)) throw error
    stream = await devices.getUserMedia({video:true, audio:false})
  }
  const track = stream.getVideoTracks().find(t => t.readyState === 'live')
  for (const other of stream.getTracks()) if (other !== track) other.stop()
  if (!track) throw new Error('Camera returned no video.')
  return track
}

export function cameraSize(level: number): MediaTrackConstraints {
  if (!level) return cameraConstraints
  const width = level === 1 ? 240 : 160
  const height = level === 1 ? 135 : 90
  const fps = level === 1 ? 9 : 6
  return { width: { ideal: width }, height: { ideal: height },
    frameRate: { ideal: fps } }
}

export const voiceConstraints: MediaTrackConstraints = {
  echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1,
}

export type Feedback = { loss: number; jitter: number }
export type Quality = { level: number; good: number }

export function adjust(current: Quality, report: Feedback): Quality {
  // Back off on one congested interval, recover one step only after 20s of calm.
  if (report.loss >= 2 || report.jitter >= 55) return { level: Math.min(2, current.level + 1), good: 0 }
  if (report.loss > 0.5 || report.jitter >= 30) return { level: current.level, good: 0 }
  if (current.good >= 4) return { level: Math.max(0, current.level - 1), good: 0 }
  return { level: current.level, good: current.good + 1 }
}

export function budget(slot: number, level: number, presenting: boolean) {
  if (slot === 0) return { maxBitrate: 28000 }
  if (slot === 1) return cameraLevels[Math.max(level, presenting ? 1 : 0)]
  if (slot === 2) return { maxBitrate: [1800000, 1300000, 900000][level], maxFramerate: 24 }
  return { maxBitrate: 96000 }
}

export async function cap(sender: RTCRtpSender, slot: number, level: number, presenting: boolean) {
  try {
    const params = sender.getParameters()
    if (!params.encodings?.length) return false
    const target = { ...budget(slot, level, presenting) }
    // Constrain the sender even if a camera can only capture larger frames.
    if (slot === 1 && 'scaleResolutionDownBy' in target) {
      const size = sender.track?.getSettings?.()
      const edge = Math.max(size?.width || 0, size?.height || 0)
      target.scaleResolutionDownBy = Math.max(target.scaleResolutionDownBy, edge / 320)
    }
    for (const enc of params.encodings) Object.assign(enc, target)
    await sender.setParameters(params)
    return true
  } catch {
    // Some implementations only support a bitrate limit.
    try {
      const params = sender.getParameters()
      if (!params.encodings?.length) return false
      for (const enc of params.encodings) enc.maxBitrate = budget(slot, level, presenting).maxBitrate
      await sender.setParameters(params)
      return true
    } catch { return false }
  }
}

type Counters = { received: number; lost: number }
export class Monitor {
  private prior = new Map<string, Counters>()
  sample(report: RTCStatsReport): Feedback | undefined {
    const next = new Map<string, Counters>()
    let received = 0, lost = 0, jitter = 0
    report.forEach(r => {
      if (r.type !== 'inbound-rtp' || !Number.isFinite(r.packetsReceived) || !Number.isFinite(r.packetsLost)) return
      const before = this.prior.get(r.id)
      next.set(r.id, { received: r.packetsReceived, lost: r.packetsLost })
      if (!before || before.received > r.packetsReceived) return
      const count = r.packetsReceived - before.received
      received += count
      lost += Math.max(0, r.packetsLost - before.lost)
      if (count && Number.isFinite(r.jitter)) jitter = Math.max(jitter, Math.round(1000 * r.jitter))
    })
    this.prior = next
    if (received + lost) return { loss: 100 * lost / (received + lost), jitter }
  }
}

// Use differences between samples, because WebRTC reports cumulative time.
// Ignore isolated jitter spikes and leave the other viewers' buffers alone.
export class PlayoutMonitor {
  private prior = new Map<string,{delay:number;frames:number}>()
  private slow = 0
  private next = 0

  behind(stats: RTCStatsReport, now: number) {
    let delay = 0
    stats.forEach(r => {
      if (r.type !== 'inbound-rtp' || r.kind !== 'video' || !Number.isFinite(r.jitterBufferDelay) ||
        !Number.isFinite(r.jitterBufferEmittedCount)) return
      const before = this.prior.get(r.id)
      const frames = r.jitterBufferEmittedCount
      this.prior.set(r.id,{delay:r.jitterBufferDelay,frames})
      if (before && frames > before.frames) delay = Math.max(delay,(r.jitterBufferDelay-before.delay)/(frames-before.frames))
    })
    this.slow = delay > .55 ? this.slow + 1 : 0
    if (this.slow < 2 || now < this.next) return false
    this.slow = 0
    this.next = now + 30000
    return true
  }
}
