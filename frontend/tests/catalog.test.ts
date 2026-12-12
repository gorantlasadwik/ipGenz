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
