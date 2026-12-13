import { Party, type PartyView } from './party'
import type { SendRoutes } from './partyPaths'
import { decodePacket } from './partySignal'

type Request = { id: string; name: string; invited: boolean; resume?: string; reply?: string }
export type Person = Pick<Request,'id'|'name'>
export type Inbox = { code: string; waiting: Person[]; admitting: string; problem: string }

const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '')
export function roomCode(text: string) {
  const input = (text.split('#').pop() || '').toUpperCase().replace(/[\s-]/g,'')
  return /^[A-HJ-NP-Z2-9]{6}$/.test(input) ? input : ''
}
class Expired extends Error {}
class Unavailable extends Error {}
async function exchange<T>(action: string, fields: Record<string,string>, stop?: AbortSignal): Promise<T> {
  // Use the same ticket key after a lost response. Host polling has its own timer.
  const delays = ['wait','join','admit','reply'].includes(action) ? [600, 1500, 3200, 5500] : []
  for (const delay of delays) {
    try { return await attempt<T>(action, fields, stop) }
    catch (error) {
      if (stop?.aborted || !(error instanceof TypeError || error instanceof Unavailable)) throw error
      await new Promise(resolve => setTimeout(resolve, delay))
    }
  }
  return attempt<T>(action, fields, stop)
}

async function attempt<T>(action: string, fields: Record<string,string>, stop?: AbortSignal): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (stop?.aborted) throw Error('Cancelled')
  stop?.addEventListener('abort', abort)
  const timer = setTimeout(abort, ['create','join'].includes(action) ? 50000 : 10000)
  try {
    const response = await fetch(base + '/party', {
      method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type':'application/json' },
      body: JSON.stringify({ action, ...fields }), signal: controller.signal,
      keepalive: action === 'close' || action === 'cancel',
    })
    if (response.status === 404 || response.status === 401) throw new Expired('Room or request expired. Check the code with the host.')
    if (response.status === 429) throw Error('Too many requests. Wait a minute and try again.')
    if (response.status >= 500) throw new Unavailable('Room matching is temporarily unavailable.')
    if (!response.ok) throw Error('Matching is unavailable. Try again shortly.')
    return await response.json()
  } finally {
    clearTimeout(timer)
    stop?.removeEventListener('abort', abort)
  }
}

export class HostLobby {
  private keys?: { code: string; token: string }
  private stop = new AbortController()
  private timer?: ReturnType<typeof setTimeout>
  private requests: Request[] = []
  private seats = new Map<string, string>()
  private restarting?: string
  private current = ''
  private inFlight = false
  private problem = ''
  private fresh = false

  constructor(private room: Party, private change: (state: Inbox) => void) {}

  private emit() {
    if (!this.stop.signal.aborted) this.change({
      code:this.keys?.code || '', problem:this.problem, admitting:this.current,
      waiting:this.requests.filter(r => !r.resume && !r.invited && r.id !== this.current).map(({id,name}) => ({id,name})),
    })
  }

  async open() {
    const keys = await exchange<{code:string;token:string}>('create', {}, this.stop.signal)
    if (this.stop.signal.aborted) return
    this.keys = keys
    this.room.renewCode(keys.code)
    this.emit()
    void this.poll()
  }

  private send<T>(action: string, data: Record<string,string> = {}) {
    if (!this.keys) throw Error('Room matching unavailable.')
    return exchange<T>(action, { ...this.keys, ...data }, this.stop.signal)
  }

  private finish(request: string) {
    this.restarting = undefined
    this.current = ''
    this.requests = this.requests.filter(r => r.id !== request)
    this.emit()
  }

  private cancelPending() {
    if (this.restarting) void this.room.cancelRetry(this.restarting)
    else this.room.cancelInvite()
    this.restarting = undefined
  }

  async decide(id: string, allow: boolean) {
    if (this.inFlight || this.current) return
    const request = this.requests.find(r => r.id === id)
    if (!request) return
    this.inFlight = true
    this.current = id
    this.problem = ''
    this.emit()
    try {
      if (!allow) {
        await this.send('decline', { id })
        this.finish(id)
        return
      }
      const seat = request.resume && this.seats.get(request.resume)
      if (request.resume && (!seat || !this.room.hasSeat(seat))) {
        await this.send('decline', { id })
        this.finish(id)
        return
      }
      this.restarting = seat || undefined
      const packet = seat ? await this.room.retryOffer(seat) : await this.room.invite()
      await this.send('admit', { id, packet })
    } catch (e) {
      this.cancelPending()
      this.problem = e instanceof Error ? e.message : 'Could not connect.'
      this.finish(id)
    } finally { this.inFlight = false }
  }

  private async poll() {
    try {
      if (this.inFlight) return
      if (!this.keys) {
        this.keys = await exchange<{code:string;token:string}>('create', {}, this.stop.signal)
        this.room.renewCode(this.keys.code)
        this.problem = 'Code renewed. Use the new code for invitations.'
        this.fresh = false
        this.emit()
        return
      }
      const {waiting} = await this.send<{ waiting:Request[] }>('poll')
      if (this.inFlight || this.stop.signal.aborted) return
      if (this.fresh) { this.problem = ''; this.fresh = false }
      this.requests = waiting
      for (const [key,seat] of this.seats) if (!this.room.hasSeat(seat)) this.seats.delete(key)
      const pending = waiting.find(r => r.id === this.current)
      if (this.current && !pending) {
        this.cancelPending()
        this.problem = 'The join request expired or was cancelled.'
        this.current = ''
      } else if (pending?.reply) {
        this.inFlight = true
        let paths: Promise<void> | undefined
        try {
          const seat = await this.room.accept(pending.reply, pending.resume ? this.seats.get(pending.resume) : undefined)
          if (!pending.resume) this.seats.set(pending.id, seat)
          paths = this.room.exchangeRoutes(seat, routes => this.send('paths', {id:pending.id, routes}))
        } catch {
          this.cancelPending()
          this.problem = 'The connection failed. Ask your friend to rejoin.'
        } finally {
          this.finish(pending.id)
          this.inFlight = false
          void Promise.resolve(paths).then(() => this.send('done', {id:pending.id})).catch(() => {})
        }
      } else if (!this.current) {
        const restart = waiting.find(r => r.resume && !r.invited)
        if (restart) await this.decide(restart.id, true)
      }
      this.emit()
    } catch (err) {
      if (this.stop.signal.aborted) return
      if (err instanceof Expired) {
        this.keys = undefined
        this.cancelPending()
        this.current = ''
        this.requests = []
        this.problem = 'Matching expired. Your existing calls are still direct. Creating a new code…'
        this.fresh = false
      } else {
        this.problem = 'Reconnecting to matching. Existing calls remain direct.'
        this.fresh = true
      }
      this.emit()
    } finally {
      if (!this.stop.signal.aborted) {
        this.timer = setTimeout(() => void this.poll(), !this.keys ? 6500 : this.current ? 950 : 3000)
      }
    }
  }

  close() {
    if (this.stop.signal.aborted) return
    this.stop.abort()
    clearTimeout(this.timer)
    if (this.keys) void exchange('close',this.keys).catch(() => {})
  }
}

async function requestSeat(code: string, name: string, stop: AbortSignal, resume?: string) {
  const requestId = crypto.randomUUID().replaceAll('-', '')
  const ticket = await exchange<{id:string;token:string}>('join', {code, name, requestId, ...(resume && {resume})},stop)
  const fields = {code, id:ticket.id, token:ticket.token}
  const cancel = () => { void exchange('cancel',fields).catch(() => {}) }
  try {
    while (!stop.aborted) {
      const result = await exchange<{declined?:boolean;offer?:string}>('wait',fields,stop)
      if (result.declined) throw Error('The host declined this request.')
      if (result.offer) {
        const packet = await decodePacket(result.offer,'offer')
        const paths: SendRoutes = routes => exchange('paths',{...fields,routes},stop)
        return {
          packet, id:ticket.id, cancel, paths,
          answer: (reply:string) => exchange('reply',{...fields,packet:reply},stop),
        }
      }
      await new Promise(resolve => setTimeout(resolve, 1200))
    }
    throw Error('Cancelled')
  } catch (err) {
    cancel()
    throw err
  }
}

export async function joinRoom(code: string, name: string, update: (data: PartyView) => void, stop: AbortSignal, admitted?: (room: Party) => void) {
  const ticket = await requestSeat(code, name, stop)
  if (stop.aborted) { ticket.cancel(); throw Error('Cancelled') }
  let confirmed = false
  const room = new Party(name, ticket.packet.title, view => {
    if (view.members.some(m => m.id === 'host' && m.connected)) confirmed = true
    update(view)
  }, ticket.packet)
  const abort = () => room.close()
  stop.addEventListener('abort',abort,{once:true})
  try {
    admitted?.(room)
    room.recover = async () => {
      const retry = await requestSeat(room.matchingCode || code, name, stop, ticket.id)
      try {
        await retry.answer(await room.join(retry.packet))
        void room.exchangeRoutes('host',retry.paths)
      }
      catch (error) { retry.cancel(); throw error }
    }
    const answer = await room.join(ticket.packet)
    try { await ticket.answer(answer) }
    catch (error) {
      // The host can acknowledge the handshake before the HTTP response arrives.
      if (!confirmed || stop.aborted) throw error
    }
    void room.exchangeRoutes('host',ticket.paths)
    return room
  } catch (err) {
    room.close()
    ticket.cancel()
    throw err
  }
}
