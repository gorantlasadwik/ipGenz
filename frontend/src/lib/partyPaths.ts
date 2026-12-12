type Route = { candidate: string; sdpMLineIndex: number }
export type SendRoutes = (routes: string) => Promise<{routes: Route[]}>

// Initial offers include any routes already known. A phone can discover a public
// address much later, especially on a network switch or after radio wake-up.
export class DirectRoutes {
  private paths = new Map<string, Route>()
  private generation = 0

  constructor(private pc: RTCPeerConnection) {
    pc.addEventListener('icecandidate', e => {
      const ice = e.candidate
      if (ice?.candidate) this.add(ice.candidate, ice.sdpMLineIndex ?? 0)
    })
  }

  reset() {
    this.generation++
    this.paths.clear()
  }

  private add(candidate: string, sdpMLineIndex: number) {
    if (this.paths.size >= 32 || candidate.length > 480 || !/ typ (host|srflx|prflx)( |$)/.test(candidate)) return
    this.paths.set(candidate, { candidate, sdpMLineIndex })
  }

  async exchange(send: SendRoutes, done: () => boolean) {
    const generation = this.generation
    const current = () => !done() && this.generation === generation && this.pc.signalingState === 'stable'
    const received = new Set<string>()
    const deadline = Date.now() + 15000
    while (current() && Date.now() < deadline) {
      let index = -1
      for (const line of this.pc.localDescription?.sdp.split(/\r?\n/) ?? []) {
        if (line.startsWith('m=')) index++
        if (index >= 0 && line.startsWith('a=candidate:')) this.add(line.slice(2), index)
      }
      try {
        const result = await send(JSON.stringify([...this.paths.values()]))
        for (const route of result.routes) {
          if (!current()) return
          if (received.has(route.candidate) || this.pc.remoteDescription?.sdp.includes(route.candidate)) continue
          try {
            await this.pc.addIceCandidate(route)
            received.add(route.candidate)
          } catch { /* Other interfaces may still be reachable. */ }
        }
      } catch (error) {
        if (!(error instanceof TypeError)) return
      }
      if (current()) await new Promise(resolve => setTimeout(resolve, 850))
    }
  }
}
