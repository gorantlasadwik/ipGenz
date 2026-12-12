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
  quality: Quality
  monitor: Monitor
  needsFallback?: boolean
}
const disconnected = 'Direct connection failed. Check that everyone is on the same reachable network, then create a fresh invite.'
const id = () => crypto.randomUUID()

export class Party {
  private peers = new Map<string, Peer>()
  private local: Media = {}
  private captureLevel = 0
  private closed = false
  private notice = ''
  private pending = ''
  readonly room: string
  readonly self: string
  readonly title: string

  constructor(readonly name: string, title: string, private update: (view: PartyView) => void, invite?: Packet) {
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

  private presence(peer: Peer) {
    this.send(peer, { type: 'presence', name: this.name, slots: slots.filter(s => this.local[s]?.readyState === 'live') })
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
    const sharing = !!this.local.screen || peers.some(p => p.info.tracks.screen)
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
    const presenting = !!this.local.screen || [...this.peers.values()].some(p => p.info.tracks.screen)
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
    const pc = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' })
    if (initiator) for (const slot of slots)
      pc.addTransceiver(slot === 'mic' || slot === 'sound' ? 'audio' : 'video', { direction: 'sendrecv' })
    const channel = pc.createDataChannel('ipgenz-party', { negotiated: true, id: 0 })
    const peer: Peer = { pc, channel, senders: [], monitor: new Monitor(), quality: { level: 0, good: 0 }, info: { id: seat, name: seat === host ? 'Host' : 'Guest', connected: false, tracks: {} } }
    this.peers.set(seat, peer)
    const ready = () => this.peers.get(seat) === peer
    channel.onopen = () => {
      if (!ready()) return
      clearTimeout(peer.timeout)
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
      if (ready() && (pc.connectionState === 'failed' || pc.iceConnectionState === 'failed')) this.drop(seat, disconnected)
    }
    pc.onconnectionstatechange = check
    pc.oniceconnectionstatechange = check
    this.emit()
    return peer
  }

  private watch(peer: Peer) {
    if (!peer.info.connected) peer.timeout = setTimeout(() => {
      if (this.peers.get(peer.info.id) === peer && !peer.info.connected) this.drop(peer.info.id, disconnected)
    }, 35000)
  }

  private async answer(peer: Peer, sdp: string) {
    await peer.pc.setRemoteDescription({ type: 'offer', sdp })
    for (const transceiver of peer.pc.getTransceivers()) transceiver.direction = 'sendrecv'
    return gather(peer.pc, 'answer')
  }

  private async receive(peer: Peer, text: string) {
    const msg = JSON.parse(text)
    const from = peer.info.id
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
      const changed = !!tracks.screen !== !!peer.info.tracks.screen
      peer.info = { ...peer.info, name: cleanName(msg.name, 'Guest'), tracks }
      if (changed) for (const other of this.peers.values()) if (other.info.connected) this.tune(other)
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
    if (signal && msg.type === 'answer' && existing?.pc.signalingState === 'have-local-offer') {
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
    const peer = this.connect(host, false)
    peer.info.name = offer.name
    const sdp = await this.answer(peer, offer.sdp)
    return encodePacket({ ...offer, type: 'answer', name: this.name, sdp })
  }

  async accept(code: string) {
    const reply = await decodePacket(code, 'answer')
    const peer = this.peers.get(this.pending)
    if (!this.hosting || reply.room !== this.room || reply.seat !== this.pending || !peer)
      throw new Error('This reply is for another invitation. Ask your friend for the latest code.')
    peer.info.name = reply.name
    await peer.pc.setRemoteDescription({ type: 'answer', sdp: reply.sdp })
    this.pending = ''
    this.watch(peer)
    this.emit()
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
    peer.info.connected = false
    peer.channel.close()
    peer.pc.close()
    if (this.hosting) for (const other of this.peers.values()) this.send(other, { type: 'left', seat })
    if (peer.info.tracks.screen) for (const other of this.peers.values()) this.tune(other)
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
