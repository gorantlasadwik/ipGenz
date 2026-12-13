import { Monitor, PlayoutMonitor, adjust, budget, cap, cameraSize, type Feedback, type Quality } from './partyQuality'
import { cleanName, decodePacket, encodePacket, gather, isSession, maxGuests, validId, type Packet } from './partySignal'

import { DirectRoutes, type SendRoutes } from './partyPaths'

import { advance, elapsed, HostClock, validWatch, type Watch, type Selection, type WatchCommand } from './partyTimeline'

export type Slot = 'mic' | 'camera' | 'screen' | 'sound'
const slots: Slot[] = ['mic','camera','screen','sound']
const host = 'host'
type Media = Partial<Record<Slot, MediaStreamTrack>>
export type Participant = {
  id: string
  name: string
  connected: boolean
  reconnecting?: boolean
  revision?: number
  hasQueue?: boolean
  stats?: Feedback
  cameraKbps?: number
  tracks: Media
}
export type PartyView = { watch?: Watch; members: Participant[]; local: Media; notice: string; ended: boolean }
type Peer = {
  pc: RTCPeerConnection
  channel?: RTCDataChannel
  paths: DirectRoutes
  nonce: string
  lastPong: number
  sampleTimer?: ReturnType<typeof setInterval>
  bufferTimer?: ReturnType<typeof setTimeout>
  info: Participant
  senders: RTCRtpSender[]
  timeout?: ReturnType<typeof setTimeout>
  interval?: ReturnType<typeof setInterval>
  repair?: ReturnType<typeof setTimeout>
  initiator: boolean
  repairing?: boolean
  quality: Quality
  monitor: Monitor
  playout: PlayoutMonitor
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
  matchingCode = ''
  joined = false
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

  private clock = new HostClock()
  private timeline?: Watch

  get currentWatch() { return this.timeline }

  position() {
    return this.timeline ? elapsed(this.timeline, this.clock.now(Date.now())) : 0
  }

  present(media?: Selection) {
    if (!this.hosting || this.closed) return
    if (!media) this.timeline = undefined
    else {
      const { kind,title,year,season,episode,feed,sample } = media
      const next = {media:{kind,title,year,season,episode,feed,sample}, id:id(), revision:0, at:Date.now(), paused:false, seconds:0, rate:1}
      if (!validWatch(next)) throw Error('Unsupported title')
      this.timeline = next
    }
    this.broadcast()
  }

  command(session: string, change: WatchCommand) {
    if (!this.hosting || this.closed || this.timeline?.id !== session) return
    const next = advance(this.timeline,change,Date.now())
    if (next === this.timeline) return
    this.timeline = next
    this.broadcast()
  }

  private sync(peer: Peer) {
    if (this.hosting && peer.info.connected) this.send(peer, {type:'watch', state:this.timeline ?? null})
  }

  private broadcast() {
    for (const peer of this.peers.values()) this.sync(peer)
    this.emit()
  }

  private emit() {
    if (!this.closed) this.update({
      watch: this.timeline, local: { ...this.local }, ended: false, notice: this.notice,
      members: [...this.peers.values()].filter(peer => peer.info.id !== this.pending).map(peer => ({ ...peer.info })),
    })
  }

  private send(peer: Peer | undefined, data: object) {
    if (peer?.channel?.readyState === 'open') {
      try { peer.channel.send(JSON.stringify(data)) } catch { /* Closed during a network change. */ }
    }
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
      const report = await peer.pc.getStats()
      if (!peer.info.connected) return
      const stats = peer.monitor.sample(report)
      if (peer.info.tracks.screen && peer.playout.behind(report,Date.now())) this.trimDelay(peer)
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
    const peer: Peer = {
      pc, initiator, senders: [], monitor: new Monitor(), playout:new PlayoutMonitor(), quality: { level: 0, good: 0 },
      paths: new DirectRoutes(pc), nonce: id(), lastPong: 0,
      info: { id:seat, name:seat === host ? 'Host' : 'Guest', connected:false, tracks:{} },
    }
    this.peers.set(seat, peer)
    const ready = () => this.peers.get(seat) === peer

    // Let the browser negotiate the SCTP stream ID. In particular an inbound
    // channel can already be open by the time Safari dispatches datachannel.
    const bind = (channel: RTCDataChannel) => {
      if (!ready() || peer.channel || channel.label !== 'ipgenz-party') { channel.close(); return }
      peer.channel = channel
      const open = () => {
        if (!ready() || peer.interval) return
        this.probe(peer)
        peer.interval = setInterval(() => this.tick(peer), 1500)
      }
      channel.onmessage = e => {
        if (!ready() || typeof e.data !== 'string' || e.data.length > 60000) return
        void this.receive(peer, e.data).catch(() => {
          this.notice = 'One direct connection could not be set up. Ask that friend to rejoin.'
          this.emit()
        })
      }
      channel.onclose = () => {
        if (!ready()) return
        if ((this.hosting || seat === host) && peer.info.connected) this.repair(peer)
        else this.drop(seat, peer.info.name + ' left the room.')
      }
      channel.onopen = open
      if (channel.readyState === 'open') open()
    }
    if (initiator) bind(pc.createDataChannel('ipgenz-party'))
    else pc.ondatachannel = e => bind(e.channel)
    const check = () => {
      if (!ready()) return
      const weak = [pc.connectionState, pc.iceConnectionState].some(s => s === 'failed' || s === 'disconnected')
      if (weak) {
        if (!peer.repair && !peer.repairing) {
          peer.repair = setTimeout(() => this.repair(peer), 3500)
          peer.info.reconnecting = peer.info.connected
          this.emit()
        }
      } else if (peer.repair || peer.repairing) this.probe(peer)
    }
    pc.onconnectionstatechange = check
    pc.oniceconnectionstatechange = check
    this.emit()
    return peer
  }

  private probe(peer: Peer) {
    this.send(peer, { type: 'ping', nonce: peer.nonce, sent:Date.now() })
  }

  private tick(peer: Peer) {
    const elapsed = Date.now() - peer.lastPong
    if (!peer.info.connected || elapsed >= 3500 || peer.repairing || (peer.info.id === host && this.timeline?.media.kind === 'live')) this.probe(peer)
    if (peer.info.connected && elapsed > 13500 && !peer.repairing) this.repair(peer)
  }

  private confirmed(peer: Peer) {
    const first = !peer.info.connected
    const recovered = peer.repairing || peer.info.reconnecting || Date.now() - peer.lastPong > 10000
    peer.lastPong = Date.now()
    clearTimeout(peer.timeout)
    clearTimeout(peer.repair)
    peer.repair = undefined
    peer.repairing = false
    if (!first && !recovered) return
    peer.info.connected = true
    this.sync(peer)
    if (peer.info.id === host) this.joined = true
    peer.info.reconnecting = false
    this.notice = ''
    peer.senders = peer.pc.getTransceivers().map(t => t.sender)
    this.attach(peer)
    if (this.hosting) this.send(peer, {type:'matcher',code:this.matchingCode})
    if (first) {
      peer.sampleTimer = setInterval(() => void this.sample(peer), 4000)
      void this.sample(peer)
      if (this.hosting) for (const other of this.peers.values()) {
        if (other !== peer && other.info.connected) this.send(peer, { type:'meet', seat:other.info.id })
      }
    } else this.catchUp(peer.info.id)
    this.emit()
  }

  // Exchange only routes for the current, host-approved connection attempt.
  async exchangeRoutes(seat: string, send: SendRoutes) {
    const peer = this.peers.get(seat)
    if (peer) await peer.paths.exchange(send, () =>
      this.peers.get(seat) !== peer || (peer.info.connected && !peer.repairing && !peer.info.reconnecting))
  }

  renewCode(code: string) {
    this.matchingCode = code
    for (const peer of this.peers.values()) if (peer.info.connected) this.send(peer,{type:'matcher',code})
  }

  resume() {
    if (this.closed) return
    for (const peer of this.peers.values()) {
      this.probe(peer)
      if (peer.info.connected && !peer.info.reconnecting) this.catchUp(peer.info.id)
    }
  }

  catchUp(seat: string) {
    const peer = this.peers.get(seat)
    if (!peer?.info.connected) return
    this.send(peer, { type: 'sync' })
    // A WebRTC presentation is a live track. Rebind to current frames and
    // temporarily favor a shorter playout delay for just this viewer.
    peer.info.revision = (peer.info.revision || 0) + 1
    this.trimDelay(peer)
    this.emit()
  }

  private trimDelay(peer: Peer) {
    const set = (target: number | null) => {
      for (const {receiver} of peer.pc.getTransceivers()) {
        if ('jitterBufferTarget' in receiver) {
          try { receiver.jitterBufferTarget = target } catch { /* Browser selects its own delay. */ }
        }
      }
    }
    clearTimeout(peer.bufferTimer)
    set(45)
    peer.bufferTimer = setTimeout(() => set(null), 3000)
  }

  private repair(peer: Peer) {
    const seat = peer.info.id
    if (this.peers.get(seat) !== peer || peer.repairing) return
    peer.repairing = true
    peer.info.reconnecting = peer.info.connected
    peer.nonce = id()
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
    peer.paths.reset()
    return gather(peer.pc, 'offer', true, this.hosting)
  }

  private dispose(peer: Peer) {
    clearTimeout(peer.timeout)
    clearInterval(peer.interval)
    clearInterval(peer.sampleTimer)
    clearTimeout(peer.bufferTimer)
    clearTimeout(peer.repair)
    peer.info.connected = false
    peer.channel?.close()
    peer.pc.close()
  }

  // A closed SCTP channel cannot be reopened by an ICE restart. Replace just
  // this connection, retaining the approved seat and all local media tracks.
  private replacePeer(old: Peer) {
    const { id:seat, name, connected } = old.info
    this.peers.delete(seat)
    this.dispose(old)
    const peer = this.connect(seat, old.initiator)
    peer.info.name = name
    peer.info.reconnecting = connected
    this.watch(peer)
    this.emit()
    return peer
  }

  async retryOffer(seat: string) {
    let peer = this.peers.get(seat)
    if (!this.hosting || !peer) throw new Error('Guest left.')
    const reset = peer.pc.connectionState === 'failed' || peer.channel?.readyState === 'closed' ||
      peer.channel?.readyState === 'closing' || peer.pc.signalingState !== 'stable'
    if (reset) peer = this.replacePeer(peer)
    const sdp = reset ? await gather(peer.pc,'offer',false,true) : await this.restart(peer)
    return encodePacket({ type:'offer', seat, room:this.room, title:this.title, name:this.name, sdp, reset })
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
    peer.paths.reset()
    await peer.pc.setRemoteDescription({ type: 'offer', sdp })
    for (const transceiver of peer.pc.getTransceivers()) transceiver.direction = 'sendrecv'
    return gather(peer.pc, 'answer', false, peer.info.id === host)
  }

  private async receive(peer: Peer, text: string) {
    const msg = JSON.parse(text)
    const from = peer.info.id
    if (from === host && msg?.type === 'matcher' && typeof msg.code === 'string' && /^[A-HJ-NP-Z2-9]{6}$/.test(msg.code)) {
      this.matchingCode = msg.code
      return
    }
    if (msg?.type === 'watch' && from === host) {
      if (msg.state !== null && !validWatch(msg.state)) return
      if (msg.state && this.timeline && this.timeline.id === msg.state.id && this.timeline.revision >= msg.state.revision) return
      this.timeline = msg.state ?? undefined
      this.emit()
      return
    }
    if (msg?.type === 'ping' && validId(msg.nonce)) {
      return this.send(peer, { type:'pong', nonce:msg.nonce, sent:msg.sent, clock:Date.now() })
    }
    if (msg?.type === 'pong' && msg.nonce === peer.nonce) {
      if (from === host) this.clock.record(msg.sent,msg.clock,Date.now())
      return this.confirmed(peer)
    }
    if (msg?.type === 'sync') { this.sync(peer); return this.presence(peer) }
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
      const sdp = await gather(peer.pc, 'offer', false, true)
      return await encodePacket({ type: 'offer', seat, room: this.room, title: this.title, name: this.name, sdp })
    } catch (e) { this.cancelInvite(); throw e }
  }

  async join(offer: Packet) {
    if (this.hosting || offer.seat !== this.self || offer.room !== this.room) throw new Error('This invitation does not match.')
    const original = this.peers.get(host)
    const peer = original ? (offer.reset ? this.replacePeer(original) : original) : this.connect(host,false)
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
    if (this.hosting) this.send(peer,{type:'bye'})
    this.dispose(peer)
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
      this.send(peer, { type: 'bye' })
      this.dispose(peer)
    }
    for (const track of Object.values(this.local)) track?.stop()
    this.local = {}
    if (message) this.update({ local: {}, members: [], ended: true, notice: message })
  }
}
