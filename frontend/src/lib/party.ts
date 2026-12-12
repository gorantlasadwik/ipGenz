import { Monitor, adjust, budget, cap, cameraSize, type Feedback, type Quality } from './partyQuality'
import { cleanName, decodePacket, encodePacket, gather, isSession, maxGuests, validId, type Packet } from './partySignal'

export type Slot = 'mic' | 'camera' | 'screen' | 'sound'
const slots: Slot[] = ['mic','camera','screen','sound']
const host = 'host'
type Media = Partial<Record<Slot, MediaStreamTrack>>
export type Participant = {
  id: string
  name: string
  connected: boolean
  hasQueue?: boolean
  stats?: Feedback
  cameraKbps?: number
  tracks: Media
}
export type PartyView = { members: Participant[]; local: Media; notice: string; ended: boolean }
type Peer = {
  pc: RTCPeerConnection
  channel: RTCDataChannel
  info: Participant
  senders: RTCRtpSender[]
  timeout?: ReturnType<typeof setTimeout>
  interval?: ReturnType<typeof setInterval>
  repair?: ReturnType<typeof setTimeout>
  initiator: boolean
  repairing?: boolean
  quality: Quality
  monitor: Monitor
  needsFallback?: boolean
}
const disconnected = 'No direct route to a friend. Try another network or rejoin using the room code. Media relays are off.'
const id = () => crypto.randomUUID()

export class Party {
  private peers = new Map<string, Peer>()
  private local: Media = {}
  private captureLevel = 0
  private queue = false
  recover?: () => Promise<void>
  private closed = false
  private notice = ''
  private pending = ''
  readonly room: string
  readonly self: string
  readonly title: string

  constructor(readonly name: string, title: string, private update: (view: PartyView) => void, invite?: Packet, private internet = true) {
    this.room = invite?.room || id()
    this.self = invite?.seat || host
    this.title = invite?.title || title
  }

  get hosting() { return this.self === host }

  private emit() {
    if (!this.closed) this.update({
      local: { ...this.local }, ended: false, notice: this.notice,
      members: [...this.peers.values()].filter(peer => peer.info.id !== this.pending).map(peer => ({ ...peer.info })),
    })
  }

  private send(peer: Peer | undefined, data: object) {
    if (peer?.channel.readyState === 'open') peer.channel.send(JSON.stringify(data))
  }

  setQueue(value: boolean) {
    if (this.closed || this.queue === value) return
    this.queue = value
    for (const peer of this.peers.values()) this.presence(peer)
  }

  private presence(peer: Peer) {
    this.send(peer, { type: 'presence', name: this.name, queue: this.queue, slots: slots.filter(s => this.local[s]?.readyState === 'live') })
  }

  // Four fixed send/receive slots avoid negotiating another offer every time
  // someone toggles a mic, camera, presentation or presentation soundtrack.
  publish(changes: Media) {
    if (this.closed) {
      for (const track of Object.values(changes)) track?.stop()
      return
    }
    for (const key of slots) {
      if (!(key in changes)) continue
      const previous = this.local[key]
      const track = changes[key]
      if (previous === track) continue
      previous?.stop()
      this.local[key] = track
      if (key === 'camera') this.captureLevel = 0
      track?.addEventListener('ended', () => {
        if (this.local[key] === track) this.publish(key === 'screen' ? { screen: undefined, sound: undefined } : { [key]: undefined })
      }, { once: true })
    }
    this.adjustCamera()
    for (const peer of this.peers.values()) {
      if (peer.info.connected) this.attach(peer)
    }
    this.emit()
  }

  private async sample(peer: Peer) {
    try {
      if (peer.repairing) this.send(peer, { type: 'ping' })
      const stats = peer.monitor.sample(await peer.pc.getStats())
      if (!peer.info.connected) return
      peer.info.stats = stats
      if (stats) this.send(peer, { type: 'feedback', ...stats })
      this.emit()
    } catch { /* WebRTC still performs its own congestion control. */ }
  }

  private adjustCamera() {
    const camera = this.local.camera
    if (!camera?.applyConstraints) return
    const peers = [...this.peers.values()]
    const sharing = this.queue || !!this.local.screen || peers.some(p => p.info.hasQueue || p.info.tracks.screen)
    const level = Math.max(sharing ? 1 : 0, ...peers.map(p => p.needsFallback ? p.quality.level : 0))
    if (this.captureLevel === level) return
    this.captureLevel = level
    void camera.applyConstraints(cameraSize(level)).catch(() => {
      if (this.local.camera === camera && this.captureLevel === level) {
        this.notice = 'Your camera kept its original low resolution. Turn it off if playback slows.'
        this.emit()
      }
    })
  }

  private tune(peer: Peer) {
    const presenting = this.queue || !!this.local.screen || [...this.peers.values()].some(p => p.info.hasQueue || p.info.tracks.screen)
    const requested = peer.senders.map(async (sender, slot) =>
      !sender.track || cap(sender, slot, peer.quality.level, presenting))
    void Promise.all(requested).then(result => {
      if (!peer.info.connected) return
      peer.needsFallback = !!this.local.camera && !result[1]
      this.adjustCamera()
      peer.info.cameraKbps = this.local.camera && result[1]
        ? budget(1, peer.quality.level, presenting).maxBitrate / 1000 : undefined
      this.emit()
    })
  }

  private attach(peer: Peer) {
    const tasks = slots.map((s, n) => {
      const sender = peer.senders[n]
      const track = this.local[s] || null
      if (sender && sender.track !== track) return sender.replaceTrack(track)
    })
    void Promise.all(tasks).then(() => { this.tune(peer); this.presence(peer) }).catch(() => {
      if (peer.info.connected) {
        this.notice = 'A media track could not be sent. Stop it and try again at a lower resolution.'
        this.emit()
      }
    })
  }

  private connect(seat: string, initiator: boolean) {
    if (this.closed || this.peers.has(seat) || this.peers.size >= maxGuests || seat === this.self)
      throw new Error('This room has no available seat.')
    const pc = new RTCPeerConnection({ iceServers: this.internet ? [{ urls: 'stun:stun.cloudflare.com:3478' }] : [], bundlePolicy: 'max-bundle' })
    if (initiator) for (const slot of slots)
      pc.addTransceiver(slot === 'mic' || slot === 'sound' ? 'audio' : 'video', { direction: 'sendrecv' })
    const channel = pc.createDataChannel('ipgenz-party', { negotiated: true, id: 0 })
    const peer: Peer = { pc, channel, initiator, senders: [], monitor: new Monitor(), quality: { level: 0, good: 0 }, info: { id: seat, name: seat === host ? 'Host' : 'Guest', connected: false, tracks: {} } }
    this.peers.set(seat, peer)
    const ready = () => this.peers.get(seat) === peer
    channel.onopen = () => {
      if (!ready()) return
      clearTimeout(peer.timeout)
      clearTimeout(peer.repair)
      peer.repair = undefined
      peer.repairing = false
      peer.info.connected = true
      peer.interval = setInterval(() => void this.sample(peer), 4000)
      void this.sample(peer)
      this.notice = ''
      peer.senders = pc.getTransceivers().map(t => t.sender)
      this.attach(peer)
      // A new guest dials existing guests over the established host channels.
      // Each pair exchanges its own media directly, including voice and camera.
      if (this.hosting) for (const other of this.peers.values()) {
        if (other !== peer && other.info.connected) this.send(peer, { type: 'meet', seat: other.info.id })
      }
      this.emit()
    }
    channel.onmessage = e => {
      if (!ready() || typeof e.data !== 'string' || e.data.length > 60000) return
      void this.receive(peer, e.data).catch(() => {
        this.notice = 'One direct connection could not be set up. Ask that friend to rejoin.'
        this.emit()
      })
    }
    channel.onclose = () => { if (ready()) this.drop(seat, peer.info.name + ' left the room.') }
    const check = () => {
      if (!ready()) return
      if (peer.info.connected && pc.connectionState === 'connected' && ['connected','completed'].includes(pc.iceConnectionState)) {
        this.restored(peer)
        return
      }
      const weak = [pc.connectionState, pc.iceConnectionState].some(s => s === 'failed' || s === 'disconnected')
      if (!weak || peer.repair || peer.repairing) return
      peer.repair = setTimeout(() => this.repair(peer), 3500)
    }
    pc.onconnectionstatechange = check
    pc.oniceconnectionstatechange = check
    this.emit()
    return peer
  }

  private restored(peer: Peer) {
    clearTimeout(peer.repair)
    peer.repair = undefined
    if (!peer.repairing) return
    peer.repairing = false
    this.notice = ''
    this.emit()
  }

  private repair(peer: Peer) {
    const seat = peer.info.id
    if (this.peers.get(seat) !== peer || peer.repairing) return
    peer.repairing = true
    this.notice = 'Looking for a new direct route to ' + peer.info.name + '…'
    this.emit()
    clearTimeout(peer.timeout)
    clearTimeout(peer.repair)
    peer.repair = setTimeout(() => {
      if (this.peers.get(seat) === peer) this.drop(seat, disconnected)
    }, 35000)
    if (seat === host) {
      void this.recover?.().catch(() => {
        if (this.peers.get(seat) === peer && peer.repairing) this.drop(seat, disconnected)
      })
    } else if (!this.hosting && peer.initiator) {
      void this.restart(peer).then(sdp => this.send(this.peers.get(host), { type:'offer', seat, sdp }))
        .catch(() => { if (this.peers.get(seat) === peer) this.drop(seat, disconnected) })
    }
  }

  private async restart(peer: Peer) {
    return gather(peer.pc, 'offer', true)
  }

  async retryOffer(seat: string) {
    const peer = this.peers.get(seat)
    if (!this.hosting || !peer || peer.pc.signalingState !== 'stable') throw new Error('Guest left.')
    const sdp = await this.restart(peer)
    return encodePacket({ type:'offer', seat, room:this.room, title:this.title, name:this.name, sdp })
  }

  async cancelRetry(seat: string) {
    const pc = this.peers.get(seat)?.pc
    if (pc?.signalingState === 'have-local-offer') {
      await pc.setLocalDescription({ type: 'rollback' }).catch(() => {})
    }
  }

  hasSeat(seat: string) { return this.peers.has(seat) }

  private watch(peer: Peer) {
    clearTimeout(peer.timeout)
    if (!peer.info.connected && !peer.repairing) peer.timeout = setTimeout(() => {
      // Some networks silently discard connection checks without reporting a failure.
      if (!peer.info.connected) this.repair(peer)
    }, 18000)
  }

  private async answer(peer: Peer, sdp: string) {
    await peer.pc.setRemoteDescription({ type: 'offer', sdp })
    for (const transceiver of peer.pc.getTransceivers()) transceiver.direction = 'sendrecv'
    return gather(peer.pc, 'answer')
  }

  private async receive(peer: Peer, text: string) {
    const msg = JSON.parse(text)
    const from = peer.info.id
    // Some browsers keep the connection state unchanged across a successful ICE restart.
    if (msg?.type === 'ping') return this.send(peer, { type: 'pong' })
    if (msg?.type === 'pong' && peer.repairing && peer.info.connected) return this.restored(peer)
    if (msg?.type === 'feedback' && Number.isFinite(msg.loss) && Number.isFinite(msg.jitter) &&
        msg.loss >= 0 && msg.loss <= 100 && msg.jitter >= 0 && msg.jitter <= 60000) {
      const before = peer.quality.level
      peer.quality = adjust(peer.quality, msg)
      if (peer.quality.level !== before) this.tune(peer)
      return
    }
    if (msg?.type === 'presence' && Array.isArray(msg.slots)) {
      const tracks: Media = {}
      const transceivers = peer.pc.getTransceivers()
      slots.forEach((key, i) => {
        if (msg.slots.includes(key)) tracks[key] = transceivers[i]?.receiver.track
      })
      const changed = !!tracks.screen !== !!peer.info.tracks.screen || !!peer.info.hasQueue !== (msg.queue === true)
      peer.info = { ...peer.info, name: cleanName(msg.name, 'Guest'), hasQueue: msg.queue === true, tracks }
      if (changed) {
        this.adjustCamera()
        for (const other of this.peers.values()) if (other.info.connected) this.tune(other)
      }
      this.emit()
      return
    }
    if (msg?.type === 'bye') return this.drop(from, peer.info.name + ' left the room.')
    const target = msg?.seat
    if (!validId(target) || target === from || target === this.self) return
    const signal = (msg.type === 'offer' || msg.type === 'answer') && isSession(msg.sdp)
    if (this.hosting) {
      // Use the actual sender identity. A guest cannot announce a departure
      // for another member or send an introduction as the host.
      if (signal) this.send(this.peers.get(target), { type: msg.type, seat: from, sdp: msg.sdp })
      return
    }
    if (from !== host) return
    if (msg.type === 'left') { this.drop(target); return }
    const existing = this.peers.get(target)
    if (signal && msg.type === 'offer' && existing?.pc.signalingState === 'stable') {
      this.send(peer, { type: 'answer', seat: target, sdp: await this.answer(existing, msg.sdp) })
    } else if (signal && msg.type === 'answer' && existing?.pc.signalingState === 'have-local-offer') {
      await existing.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp })
    } else if (!existing && (msg.type === 'meet' || (signal && msg.type === 'offer'))) {
      const call = msg.type === 'meet'
      const link = this.connect(target, call)
      this.watch(link)
      const sdp = call ? await gather(link.pc, 'offer') : await this.answer(link, msg.sdp)
      this.send(peer, { type: call ? 'offer' : 'answer', seat: target, sdp })
    }
  }

  async invite() {
    if (!this.hosting || this.pending) throw new Error('Complete or cancel the current invitation first.')
    const seat = id()
    this.pending = seat
    try {
      const peer = this.connect(seat, true)
      const sdp = await gather(peer.pc, 'offer')
      return await encodePacket({ type: 'offer', seat, room: this.room, title: this.title, name: this.name, sdp })
    } catch (e) { this.cancelInvite(); throw e }
  }

  async join(offer: Packet) {
    if (this.hosting || offer.seat !== this.self || offer.room !== this.room) throw new Error('This invitation does not match.')
    const peer = this.peers.get(host) || this.connect(host, false)
    peer.info.name = offer.name
    this.watch(peer)
    const sdp = await this.answer(peer, offer.sdp)
    return encodePacket({ ...offer, type: 'answer', name: this.name, sdp })
  }

  async accept(code: string, seat = this.pending) {
    const reply = await decodePacket(code, 'answer')
    const peer = this.peers.get(seat)
    if (!this.hosting || reply.room !== this.room || reply.seat !== seat || !peer)
      throw new Error('This reply is for another invitation. Ask your friend for the latest code.')
    peer.info.name = reply.name
    await peer.pc.setRemoteDescription({ type: 'answer', sdp: reply.sdp })
    if (this.pending === seat) this.pending = ''
    this.watch(peer)
    this.emit()
    return seat
  }

  cancelInvite() {
    if (this.pending) this.drop(this.pending)
    this.pending = ''
  }

  drop(seat: string, message = '') {
    const peer = this.peers.get(seat)
    if (!peer) return
    if (seat === host) { this.close(message || 'The host ended this room.'); return }
    this.peers.delete(seat)
    clearTimeout(peer.timeout)
    clearInterval(peer.interval)
    clearTimeout(peer.repair)
    peer.info.connected = false
    peer.channel.close()
    peer.pc.close()
    if (this.hosting) for (const other of this.peers.values()) this.send(other, { type: 'left', seat })
    if (peer.info.tracks.screen || peer.info.hasQueue) for (const other of this.peers.values()) this.tune(other)
    this.adjustCamera()
    this.notice = message
    this.emit()
  }

  close(message = '') {
    if (this.closed) return
    this.closed = true
    const all = [...this.peers.values()]
    this.peers.clear()
    for (const peer of all) {
      clearTimeout(peer.timeout)
      clearInterval(peer.interval)
      clearTimeout(peer.repair)
      peer.info.connected = false
      this.send(peer, { type: 'bye' })
      peer.channel.close()
      peer.pc.close()
    }
    for (const track of Object.values(this.local)) track?.stop()
    this.local = {}
    if (message) this.update({ local: {}, members: [], ended: true, notice: message })
  }
}
