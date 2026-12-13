export type Packet = {
  room: string
  seat: string
  reset?: boolean
  title: string
  name: string
  type: 'offer' | 'answer'
  sdp: string
}

export const maxGuests = 3
export const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)

export function isSession(value: unknown): value is string {
  return typeof value === 'string' && value.length < 48000 && value.startsWith('v=0') &&
    Array.from(value.matchAll(/^m=(\S+)/gm), m => m[1]).join(',') === 'audio,video,video,audio,application'
}

export function cleanName(input: unknown, fallback: string) {
  return typeof input === 'string' && input.trim() ? input.trim().slice(0, 36) : fallback
}

// The matching API holds these signaling messages only during a handshake.
// Keep both compressed and expanded messages bounded before parsing.
export async function encodePacket(info: Packet) {
  const json = new Blob([JSON.stringify(info)])
  const stream = json.stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  if (bytes.length > 20000) throw new Error('Invite too large. Try another browser.')
  return 'ipg1.' + btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '')
}

export async function decodePacket(input: string, expected: Packet['type']): Promise<Packet> {
  try {
    const text = input.trim().split('#').pop() || ''
    if (text.length > 28000 || !/^ipg1\.[A-Za-z0-9_-]+$/.test(text)) throw Error()
    const raw = atob(text.slice(5).replaceAll('-', '+').replaceAll('_', '/'))
    const blob = new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))])
    const reader = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
    const pieces: string[] = []
    const decoder = new TextDecoder()
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 60000) { await reader.cancel(); throw Error() }
      pieces.push(decoder.decode(value, { stream: true }))
    }
    const p = JSON.parse(pieces.join('') + decoder.decode())
    if (p?.type !== expected || !validId(p.room) || !validId(p.seat) || !isSession(p.sdp)) throw Error()
    return { ...(p.reset === true && { reset:true }), room: p.room, seat: p.seat, name: cleanName(p.name, 'Guest'), title: cleanName(p.title, 'Movie night'), type: expected, sdp: p.sdp }
  } catch {
    throw new Error('The connection message was incomplete. Request to join again.')
  }
}

export async function gather(pc: RTCPeerConnection, type: Packet['type'], iceRestart = false, trickle = false) {
  await pc.setLocalDescription(type === 'offer' ? await pc.createOffer({ iceRestart }) : await pc.createAnswer())
  if (pc.iceGatheringState !== 'complete') {
    await new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timeout)
        pc.removeEventListener('icegatheringstatechange', check)
        resolve()
      }
      const check = () => { if (pc.iceGatheringState === 'complete' || pc.signalingState === 'closed') finish() }
      const timeout = setTimeout(finish, trickle ? 650 : 8500)
      pc.addEventListener('icegatheringstatechange', check)
      check()
    })
  }
  const sdp = pc.localDescription?.sdp
  if (!isSession(sdp) || (!trickle && !sdp.includes('a=candidate:'))) throw new Error('No direct connection available. Check local network access and try again.')
  return sdp
}
