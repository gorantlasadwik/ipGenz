import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { parsePlaylist } from '../src/lib/playlists'
import { buildIndex, searchTitles } from '../src/lib/catalog'

function file(name: string, rows: string[]) {
  return parsePlaylist(['#EXTM3U', ...rows].join('\r\n'), 'local-' + name, name)
}

test('twelve playlists keep distinct sources for each merged channel, movie and series', () => {
  const files = Array.from({ length: 12 }, (_, n) => file('Sample ' + n, [
    '#EXTINF:-1,Arena HD', 'https://media.example/live/' + n + '.ts',
    '#EXTINF:-1,Orbit (2024)', 'https://media.example/movie/' + n + '.mp4',
    '#EXTINF:-1,Road Show S01E01 - Pilot', 'https://media.example/series/' + n + '.mp4',
  ]))
  for (const [kind, name] of [['live', 'Arena'], ['movies', 'Orbit'], ['series', 'Road Show']] as const) {
    const index = buildIndex(kind, files.flatMap(items => items[kind]))
    assert.equal(index.all.length, 1)
    const [title] = searchTitles(index.all, name)
    assert.equal(title.sources.length, 12)
    assert.equal(new Set(title.sources.map(source => source.providerId)).size, 12)
    if (kind === 'series') {
      assert.equal(title.sources[11].seasons?.[0].episodes[0].streamUrl, 'https://media.example/series/11.mp4')
    }
  }
})

test('import accepts media entries and skips playlist endpoints, unsupported schemes and duplicate URLs', () => {
  const items = file('A', [
    '#EXTINF:-1 group-title="Film, TV",News 4K', 'https://media.example/live/7.ts',
    '#EXTINF:-1,News 4K', 'https://media.example/live/7.ts',
    '#EXTINF:-1,Broken', 'file:///missing',
    '#EXTINF:-1,Playlist', 'https://media.example/get.php',
    '#EXTINF:-1,API', 'https://media.example/player_api.php',
    '#EXTINF:-1 group-title="Movies",A film', 'https://media.example/movie/22',
  ])
  assert.equal(items.live.length, 1)
  assert.equal(items.live[0].category.name, 'Film, TV')
  assert.equal(items.movies.length, 1)
  assert.equal(items.series.length, 0)
})

test('alternate sources share one channel across categories and preserve both original labels', () => {
  const a = file('A', ['#EXTINF:-1 group-title="News",Arena HD HEVC','https://one.example/7.ts'])
  const b = file('B', [
    '#EXTINF:-1 group-title="Sport",ARENA [4K]', 'https://two.example/9.ts',
    '#EXTINF:-1,Arena 2 HD', 'https://two.example/8.ts',
    '#EXTINF:-1,Arena UK HD', 'https://two.example/1.ts',
  ])
  const index = buildIndex('live', [...a.live, ...b.live])
  assert.equal(index.all.length, 3)
  assert.equal(index.all[0].name, 'Arena')
  assert.equal(index.byId.get(b.live[0].id), index.all[0])
  assert.ok(index.categories.get('sport')?.titles.has(index.all[0]))
  assert.ok(index.categories.get('news')?.titles.has(index.all[0]))
  assert.deepEqual(index.all[0].sources.map(s => s.provider.providerName), ['A','B'])
  assert.equal(searchTitles(index.all, '4K')[0], index.all[0])
})

test('title year and metadata year match while remakes and unknown years stay separate', () => {
  const a = file('A', ['#EXTINF:-1,Orbit (2024) HD', 'https://one.example/1.mp4'])
  const b = file('B', [
    '#EXTINF:-1,Orbit 4K', 'https://two.example/1.mp4',
    '#EXTINF:-1,Orbit (1999)', 'https://two.example/2.mp4',
    '#EXTINF:-1,Orbit', 'https://two.example/3.mp4',
  ])
  b.movies[0].year = 2024
  const copy = file('Copy', ['#EXTINF:-1,Orbit (2024)', 'https://one.example/1.mp4'])
  const index = buildIndex('movies', [...a.movies, ...b.movies, ...copy.movies])
  assert.equal(index.all.length, 3)
  assert.equal(index.all[0].sources.length, 2)
  assert.equal(index.all[0].year, 2024)
  assert.equal(index.byId.get(copy.movies[0].id), index.all[0])
  assert.equal(searchTitles(index.all, 'orbit').length, 3)
})

test('series sources keep their own ordered episode lists and repeated copies collapse', () => {
  const rows = [
    '#EXTINF:-1,Road Show S02E01 - New', 'https://a.example/series/3.mp4',
    '#EXTINF:-1,Road Show S01E02 - Two', 'https://a.example/series/2.mp4',
    '#EXTINF:-1,Road Show 1x01 - Start', 'https://a.example/series/1.mp4',
  ]
  const a = file('A', rows)
  const b = file('B', ['#EXTINF:-1,Road Show S01E01 - First', 'https://b.example/series/1.mp4'])
  const copy = file('Copy', rows)
  const index = buildIndex('series', [...a.series, ...b.series, ...copy.series])
  assert.equal(index.all.length, 1)
  const sources = index.all[0].sources
  assert.equal(sources.length, 2)
  assert.deepEqual(sources[0].seasons?.map(s => s.seasonNumber), [1, 2])
  assert.deepEqual(sources[0].seasons?.[0].episodes.map(ep => ep.title), ['Start', 'Two'])
  assert.equal(sources[1].seasons?.[0].episodes[0].title, 'First')
})


import { broadcasts, discover, progress } from '../src/lib/discovery'
import { returnTo, saveView, readView } from '../src/lib/browseState'

test('profile activity promotes related channels while excluding seen titles', () => {
  const entries = file('Public', [
    '#EXTINF:-1 group-title="Science",Alpha', 'https://media.example/live/8.ts',
    '#EXTINF:-1 group-title="Culture",Beta', 'https://media.example/live/9.ts',
    '#EXTINF:-1 group-title="Science",Gamma', 'https://media.example/live/10.ts',
  ])
  const live = buildIndex('live', entries.live)
  const result = discover({ live }, [{ id: live.all.find(t => t.name === 'Alpha')!.id, kind:'live', count:3 }], [], [])
  assert.deepEqual(result.picks.map(v => v.title), ['Gamma'])
  assert.equal(result.top[0].title, 'Alpha')
  assert.deepEqual(discover({ live }, [], [], []).picks, [])
})

test('continue watching links to an episode and omits completed movies', () => {
  const cards = progress([
    { contentType:'MOVIE', contentId:'done', content:{title:'Done'}, positionSeconds:240, durationSeconds:240 },
    { contentType:'EPISODE', contentId:'ep7', content:{title:'Secret', seriesTitle:'Show', seriesId:'abc'}, positionSeconds:60, durationSeconds:600 },
  ], true)
  assert.equal(cards.length, 1)
  assert.equal(cards[0].percent, 10)
  assert.equal(cards[0].href, '/series/abc?from=home&episode=ep7')
  assert.equal(cards[0].detail, '9 min left')
})

test('schedule removes repeated episodes, ranks shows and keeps searches on site', () => {
  const show = { id: 1, url:'https://www.tvmaze.com/shows/1', name:'A & B', weight:98 }
  const items = broadcasts([{ show }, { show: { ...show, id:2, weight:10 } }, { show }])
  assert.equal(items.length, 2)
  assert.equal(items[0].href, '/search?title=A%20%26%20B')
})

test('browse state survives detail navigation within each profile and only permits internal return paths', () => {
  const saved = new Map<string,string>()
  let profile = 'one'
  const stub = { getItem: (k: string) => saved.get(k), setItem: (k: string, v: string) => saved.set(k,v) }
  const props = { localStorage: { getItem: () => profile }, sessionStorage: stub, location: { search: '?from=search' } }
  const old = Object.getOwnPropertyDescriptors(globalThis)
  try {
    for (const [name,value] of Object.entries(props)) Object.defineProperty(globalThis, name, { value, configurable:true })
    saveView('live', { query:'dw', categoryQuery:'news', category:'2', sort:'name-desc', limit:400 })
    saveView('live', { top:1450 })
    assert.equal(readView('live').query,'dw')
    assert.equal(readView('live').top,1450)
    assert.equal(readView('movies').query,'')
    profile = 'two'
    assert.equal(readView('live').query,'')
    assert.equal(returnTo('live'),'/search')
    props.location.search = '?from=https://example.com'
    assert.equal(returnTo('live'),'/live')
  } finally {
    for (const key of Object.keys(props)) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key])
      else Reflect.deleteProperty(globalThis, key)
    }
  }
})


import { filterSection, sortedSection, filterCategories } from '../src/lib/catalog'

test('All Items search filters on the first letter, prioritizes prefixes and ignores suffixes', () => {
  const entries = file('Public', [
    '#EXTINF:-1 group-title="News",Alpha HD (1080p)', 'https://media.example/live/8.ts',
    '#EXTINF:-1 group-title="Sports",+TV (576p) [Geo-blocked]', 'https://media.example/live/9.ts',
    '#EXTINF:-1 group-title="News",DW Español (1080p)', 'https://media.example/live/10.ts',
    '#EXTINF:-1 group-title="Sports",10 Bold', 'https://media.example/live/11.ts',
  ])
  const index = buildIndex('live', entries.live)
  const all = sortedSection(index, undefined, 'name-asc')
  assert.deepEqual(filterSection(all, 'd').map(t => t.name), ['DW Español (1080p)', '10 Bold'])
  assert.equal(filterSection(all, 'dw espanol').length, 1)
  assert.equal(filterSection(all, 'HD').length, 1)
  assert.equal(filterSection(all, '').length, 4)
  const news = index.categoryList.find(cat => cat.name === 'News')!
  assert.equal(filterSection(sortedSection(index, news.id, 'name-desc'), 'd').length, 1)
  assert.equal(filterSection(all, 'nothing here').length, 0)
})

test('exact categories appear before composite groups and the channel filter stays independent', () => {
  const names = ['Culture;News', 'News;Public', 'News', 'Music'].map(name => ({ name }))
  assert.deepEqual(filterCategories(names, ' news ').map(c => c.name), ['News', 'News;Public', 'Culture;News'])
  assert.deepEqual(filterCategories(names, ''), names)
})
