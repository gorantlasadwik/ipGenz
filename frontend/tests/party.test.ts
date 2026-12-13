import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { encodePacket, decodePacket, isSession, type Packet } from '../src/lib/partySignal'
import { adjust, budget, cameraSize, cap, Monitor, PlayoutMonitor, openCamera } from '../src/lib/partyQuality'
import { DirectRoutes } from '../src/lib/partyPaths'
import { queueForSource } from '../src/lib/partyLibrary'
import type { CatalogItem } from '../src/lib/playlists'
import { joinRoom, roomCode } from '../src/lib/partyLobby'

test('room codes accept links and readable separators, excluding ambiguous characters', () => {
  assert.equal(roomCode('https://ip-genz.vercel.app/party#k7m4qp'), 'K7M4QP')
  assert.equal(roomCode(' k7m-4qp '), 'K7M4QP')
  for (const bad of ['abc', 'ABCDEFG', 'IL0QO1', '!!!!!?', '']) assert.equal(roomCode(bad), '')
})

test('a lost response reuses the same request and a host decline stops retries', async () => {
  const original = globalThis.fetch
  const actions: string[] = []
  const keys: string[] = []
  globalThis.fetch = async (_, options) => {
    const data = JSON.parse(String(options?.body))
    actions.push(data.action)
    if (data.action === 'join') {
      keys.push(data.requestId)
      if (keys.length === 1) throw new TypeError('Lost response')
      return Response.json({id:'test',token:'token'})
    }
    if (data.action === 'wait') return Response.json({ declined:true })
    return Response.json({done:true})
  }
  try {
    await assert.rejects(joinRoom('K7M4QP', 'Guest', () => {}, new AbortController().signal), /declined/)
    assert.match(keys[0], /^[a-f0-9]{32}$/)
    assert.equal(keys[0], keys[1])
    assert.deepEqual(actions, ['join','join','wait','cancel'])
  } finally { globalThis.fetch = original }
})

const example: Packet = {
  room: crypto.randomUUID(), seat: crypto.randomUUID(), name: 'Mira', title: 'Movie 🍿', type: 'offer',
  sdp: 'v=0\r\nm=audio 9\r\nm=video 9\r\nm=video 9\r\nm=audio 9\r\nm=application 9\r\n',
}
test('private invitations round-trip through a URL fragment or pasted code', async () => {
  const code = await encodePacket(example)
  assert.match(code, /^ipg1\.[a-zA-Z0-9_-]+$/)
  assert.deepEqual(await decodePacket('https://example.org/party#' + code,'offer'), example)
  assert.deepEqual(await decodePacket(code,'offer'), example)
  await assert.rejects(decodePacket(code,'answer'))
  await assert.rejects(decodePacket('ipg1.' + 'a'.repeat(30000),'offer'))
  await assert.rejects(decodePacket(await encodePacket({ ...example, name: 'a'.repeat(60100) }), 'offer'))
  assert.equal(isSession(example.sdp + 'm=video 9\r\n'), false)
})
test('camera yields bandwidth to the movie and keeps speech distinct', () => {
  assert.equal(budget(1, 0, false).maxBitrate, 128000)
  assert.equal(budget(1, 0, true).maxBitrate, 78000)
  assert.equal(budget(1, 2, true).maxBitrate, 42000)
  assert.deepEqual(cameraSize(2).frameRate, { ideal: 6 })
  for (const level of [0,1,2]) {
    assert.ok(budget(2, level, true).maxBitrate > 10 * budget(1, level, true).maxBitrate)
    assert.equal(budget(0, level, true).maxBitrate, 28000)
  }
})
test('quality reacts quickly to congestion but needs sustained recovery', () => {
  let q = adjust({level:0,good:0}, {loss:2.5,jitter:12})
  assert.equal(q.level, 1)
  q = adjust(q, {loss:0,jitter:70})
  assert.equal(q.level, 2)
  for (let i=0;i<4;i++) q = adjust(q, {loss:0,jitter:5})
  assert.equal(q.level, 2)
  assert.equal(adjust(q,{loss:0,jitter:5}).level,1)
  assert.equal(adjust(q,{loss:1,jitter:5}).good,0)
})
test('loss uses packet deltas and ignores duplicates and reset counters', () => {
  const monitor = new Monitor()
  const read = (n: number, lost: number) => monitor.sample(new Map([['v', { id:'v',type:'inbound-rtp',
    packetsReceived:n, packetsLost:lost, jitter:.015 }]]) as unknown as RTCStatsReport)
  assert.equal(read(400, 8), undefined)
  assert.deepEqual(read(497, 11), { loss:3, jitter:15 })
  assert.equal(read(497, 11), undefined)
  assert.equal(read(4, 0), undefined)
  assert.deepEqual(read(50, -1), { loss:0, jitter:15 })
})
test('unsupported sender parameters fall back to a simple bitrate cap', async () => {
  const attempts: unknown[] = []
  const sender = {
    getParameters: () => ({ encodings: [{}] }),
    setParameters: async (params: RTCRtpSendParameters) => {
      attempts.push(params.encodings[0])
      if (attempts.length === 1) throw Error()
    },
  } as unknown as RTCRtpSender
  assert.equal(await cap(sender, 1, 1, false), true)
  assert.deepEqual(attempts, [{maxBitrate:78000, maxFramerate:9, scaleResolutionDownBy:1.5},{maxBitrate:78000}])
})

test('camera requests the front camera without rejecting higher resolution devices', async () => {
  const track = { readyState:'live' } as MediaStreamTrack
  const stream = {getVideoTracks:()=>[track], getTracks:()=>[track]} as MediaStream
  const constraints: (MediaStreamConstraints | undefined)[] = []
  const opened = await openCamera({getUserMedia: async options => {
    constraints.push(options)
    if (constraints.length === 1) throw new DOMException('unsupported','OverconstrainedError')
    return stream
  }})
  assert.equal(opened,track)
  assert.deepEqual((constraints[0]?.video as MediaTrackConstraints).width,{ideal:320})
  assert.equal(constraints[1]?.video,true)
  let tries = 0
  await assert.rejects(openCamera({getUserMedia: async () => {
    tries++
    throw new DOMException('disabled','NotAllowedError')
  }}))
  assert.equal(tries,1)
})

test('a late network route is delivered after the initial session description', async () => {
  const candidate = 'candidate:1 1 udp 100 192.0.2.1 44000 typ srflx'
  let added = ''
  const pc = {
    signalingState:'stable', localDescription:{sdp:'v=0\r\nm=audio 9\r\na='+candidate+'\r\n'},
    addEventListener:()=>{}, addIceCandidate:async (route:RTCIceCandidateInit) => { added=route.candidate! },
  } as unknown as RTCPeerConnection
  await new DirectRoutes(pc).exchange(async routes => {
    assert.equal(JSON.parse(routes)[0].candidate,candidate)
    return {routes:[{candidate,sdpMLineIndex:0}]}
  }, () => !!added)
  assert.equal(added,candidate)
})

test('the party library orders episodes across seasons without publishing playlist metadata', () => {
  const episode = (num:number) => ({id:String(num),episodeNumber:num,title:'Episode '+num,streamUrl:'https://example.org/'+num})
  const show = {name:'Sample',seasons:[
    { seasonNumber:2,episodes:[episode(3)] },
    { seasonNumber:1,episodes:[episode(2),episode(1)] },
  ]} as CatalogItem
  const items = queueForSource('series',show)
  assert.deepEqual(items.map(item=>item.source),[1,2,3].map(n=>episode(n).streamUrl))
  assert.equal(queueForSource('live',{...show,streamUrl:'https://example.org/live.m3u8'})[0].live,true)
  assert.throws(()=>queueForSource('movies',show))
})

test('catch-up uses sustained playout delay and ignores a transient spike', () => {
  const monitor = new PlayoutMonitor()
  const feed = (frames:number,delay:number) => monitor.behind(new Map([['v',{id:'v',type:'inbound-rtp',
    kind:'video',jitterBufferDelay:delay,jitterBufferEmittedCount:frames}]]) as unknown as RTCStatsReport,frames*40)
  assert.equal(feed(100,20),false)
  assert.equal(feed(200,90),false)
  assert.equal(feed(300,95),false)
  assert.equal(feed(400,170),false)
  assert.equal(feed(500,235),true)
  assert.equal(feed(600,315),false)
  assert.equal(feed(700,385),false)
})

import { alignLive, pointAt } from '../src/lib/partyLive'
import { advance, correction, elapsed, HostClock, validWatch, type RoomControls, type Watch } from '../src/lib/partyTimeline'
import { broadcasts } from '../src/lib/partyBroadcasts'
import { matchesSelection, resolveSelection } from '../src/lib/partyLibrary'
import type { Party } from '../src/lib/party'
import { followRoom, selectTrack } from '../src/lib/partySync'

const film:Watch = {id:crypto.randomUUID(),media:{kind:'movies',title:'Film'},revision:0,at:1000,seconds:0,paused:false,rate:1}

test('private streams share only a title and episode reference, and match different qualities', () => {
  const item = {name:'Film (2020) 1080p', id:'private-id',providerId:'private',
    streamUrl:'https://provider.example/password/secret',providerStreamId:'private-stream',
    category:{id:'1',name:'Cinema'}, provider:{providerName:'Test'}}
  const [movie] = queueForSource('movies',item)
  assert.deepEqual(movie.media,{kind:'movies',title:item.name})
  assert.equal(matchesSelection(movie.media!,{...item,name:'Film 720p',year:2020}),true)
  assert.equal(matchesSelection(movie.media!,{...item,name:'Film 720p',year:2021}),false)
  assert.equal(validWatch({...film,media:{...film.media,title:item.streamUrl}}),false)
  assert.equal(validWatch({...film,media:{...film.media,feed:item.streamUrl}}),false)
  assert.equal(validWatch({...film,seconds:Infinity}),false)
  assert.equal(validWatch({...film,rate:-1}),false)
  assert.equal(validWatch({...film,media:{kind:'live',title:'Channel',feed:'iptv-org:Example.in@SD'}}),true)
})

test('only explicit commands move or freeze the playback clock', () => {
  const paused = advance(film,{type:'pause',seconds:5},6200)
  assert.equal(elapsed(paused,99000),5)
  const sought = advance(paused,{type:'seek',seconds:35},100000)
  const played = advance(sought,{type:'play'},101000)
  const faster = advance(played,{type:'speed',rate:1.5},103000)
  assert.equal(elapsed(faster,105000),40)
  assert.equal(faster.revision,4)
  assert.equal(advance(faster,{type:'seek',seconds:NaN},105000),faster)
})

test('a slow device catches up without a global pause or a jump for healthy viewers', () => {
  const clock = new HostClock()
  clock.record(1000,7050,1100)
  clock.record(2000,8020,3900)
  clock.record(2500,8900,6800)
  const position = elapsed(film,clock.now(5000))
  assert.equal(position,10)
  assert.deepEqual(correction(4,position,1,false,false),{seek:10,rate:1})
  assert.deepEqual(correction(10.05,position,1,false,false),{rate:1})
  assert.equal(correction(9.55,position,1,false,false).seek,undefined)
  assert.ok(correction(9.55,position,1,false,false).rate > 1)
  assert.equal(correction(9.55,position,1,true,false).seek,10)
  assert.equal(elapsed(film,12000),11)
})

test('live viewers with different playlist windows use the same broadcast frame, even while paused', () => {
  const live = {...film,media:{kind:'live' as const,title:'TV'}}
  const host = {fragments:[{start:118,end:130,programDateTime:100000,sn:480,cc:2}]}
  const guest = {fragments:[{start:11,end:23,programDateTime:100000,sn:480,cc:2}]}
  const reference = advance(live,{type:'reference',point:pointAt(host,118)},1000)
  assert.equal(alignLive(reference,6,host,120)?.target,124)
  assert.equal(alignLive(reference,6,guest,16.8)?.target,17)
  const paused = advance(reference,{type:'pause',point:pointAt(host,124.02)},7000)
  assert.ok(Math.abs(alignLive(paused,elapsed(paused,9500),guest,17.25)!.target-17.02) < 1e-6)
  assert.equal(advance(paused,{type:'reference',point:pointAt(host,126)},7300),paused)
  const resumed = advance(paused,{type:'play'},12000)
  assert.equal(resumed.program,105020)
  assert.ok(Math.abs(alignLive(resumed,6,guest,17)!.target-22.02) < 1e-6)
  assert.equal(advance(live,{type:'seek',seconds:10},2000),live)
})

test('untimestamped HLS can use a common segment and rejects a different discontinuity', () => {
  const live = {...film,media:{kind:'live' as const,title:'TV'}}
  const fragment = {start:100,end:106,programDateTime:null,sn:52,cc:2}
  const point = pointAt({fragments:[fragment]},103.25)
  const state = advance(live,{type:'reference',point},2000)
  const guest = {...fragment,start:10,end:16}
  assert.deepEqual(alignLive(state,2,{fragments:[guest]},14),{method:'Segment sync',target:14.25})
  assert.equal(alignLive(state,2,{fragments:[{...guest,cc:3}]},14),undefined)
  assert.equal(validWatch({...state,segment:{sn:1,offset:-1,cc:1}}),false)
})

test('correct subsecond live drift, seek bigger gaps and pin the paused frame', () => {
  assert.ok(correction(10.1,10,1,false,true).rate < 1)
  assert.ok(correction(9.96,10,1,false,true).rate > 1)
  assert.equal(correction(10.008,10,1,false,true).rate,1)
  assert.equal(correction(10.04,10,1,true,true).seek,10)
  assert.equal(correction(10.55,10,1,false,true).seek,10)
})

test('local language, subtitle and quality settings never affect a second viewer', () => {
  const viewer = () => ({hls:{audioTrack:0,subtitleTrack:-1,subtitleDisplay:false,nextLevel:-1}} as unknown as RoomControls)
  const alice = viewer(), bob = viewer()
  selectTrack(alice,'audio',2)
  selectTrack(alice,'captions',1)
  selectTrack(alice,'quality',3)
  assert.equal(alice.hls?.audioTrack,2)
  assert.equal(alice.hls?.subtitleDisplay,true)
  assert.equal(alice.hls?.nextLevel,3)
  assert.deepEqual(bob,viewer())
  selectTrack(alice,'captions',-1)
  assert.equal(alice.hls?.subtitleDisplay,false)
})

test('a stalled player and a manual recovery do not send group playback commands', async () => {
  const env = {window:globalThis.window,document:globalThis.document}
  const listeners = new EventTarget()
  Object.assign(globalThis,{window:Object.assign(listeners,{setInterval,clearInterval}),document:new EventTarget()})
  let position = 24
  const state = {...film}
  const room = {currentWatch:state,position:()=>position,command(){assert.fail('Unexpected room command')}}
  function viewer() {
    const video = {readyState:4,playbackRate:1,currentTime:24,duration:130,paused:false,dataset:{},
      pause(){this.paused=true},async play(){this.paused=false}}
    const stage = Object.assign(new EventTarget(),{querySelector:()=>video})
    let status = ''
    const player = followRoom(stage as unknown as HTMLElement,room as unknown as Party,state.id,
      {} as RoomControls,s => {status=s},()=>{})
    return {video,player,status:()=>status}
  }
  const host = viewer(),guest = viewer()
  try {
    guest.video.readyState = 2
    guest.video.paused = true
    position = 47
    host.video.currentTime = 47
    host.player.follow()
    guest.player.follow()
    assert.equal(host.status(),'Following room')
    assert.equal(guest.status(),'Buffering on this device')
    assert.equal(guest.video.currentTime,47)
    await new Promise(resolve=>setImmediate(resolve))
    guest.video.readyState = 4
    guest.player.catchUp()
    assert.equal(guest.status(),'Following room')
    for (const paused of [true,false]) {
      state.paused = paused
      state.revision++
      for (const client of [host,guest]) {
        client.player.follow()
        assert.equal(client.video.paused,paused)
      }
    }
  } finally {
    host.player.destroy()
    guest.player.destroy()
    Object.assign(globalThis,env)
  }
})

test('public broadcasts resolve from the local directory without an account or a shared URL',async () => {
  for (const channel of broadcasts()) {
    const [{media}] = queueForSource('live',channel)
    assert.ok(media && validWatch({...film,media}))
    assert.equal(JSON.stringify(media).includes('https:'),false)
    const guest = await resolveSelection(media,new AbortController().signal)
    assert.equal(guest.source,channel.streamUrl)
  }
  assert.equal(validWatch({...film,media:{kind:'live',title:'TV',feed:'dw:unknown'}}),false)
})
