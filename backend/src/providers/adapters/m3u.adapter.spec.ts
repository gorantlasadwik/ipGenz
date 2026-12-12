import axios from 'axios';
import { M3UAdapter } from './m3u.adapter';

jest.mock('../provider-http', () => ({
  ...jest.requireActual('../provider-http'), providerHttp: jest.fn(async () => ({})),
}));

afterEach(() => { jest.restoreAllMocks(); });

it('keeps distinct IPTV-org feeds and commas, skips non-web addresses and treats groups as live', async () => {
  jest.spyOn(axios, 'get').mockResolvedValue({ data: [
    '#EXTM3U',
    '#EXTINF:-1 tvg-id="A.in@HD" http-user-agent="one, two" group-title="Movies",News, HD',
    'https://media.example/live/one.mp4',
    '#EXTINF:-1 tvg-id="B.in@HD" group-title="General",News, HD',
    'https://media.example/series/channel.m3u8',
    '#EXTINF:-1 tvg-id="C.in@SD",Not browser media',
    'rtmp://media.example/live',
    '#EXTINF:-1 tvg-id="D.in@SD",Private',
    'http://127.0.0.1/stream.ts',
  ].join('\n') });
  const adapter = new M3UAdapter('https://iptv-org.github.io/iptv/index.m3u');
  const channels = await adapter.getLiveChannels();
  expect(channels.map(c => c.name)).toEqual(['News, HD', 'News, HD']);
  expect(channels.map(c => c.providerStreamId)).toEqual(['iptv-org:A.in@HD', 'iptv-org:B.in@HD']);
  expect(await adapter.getMovies()).toEqual([]);
  expect(await adapter.getSeries()).toEqual([]);
});

it('retains movie detection for ordinary M3U playlists', async () => {
  jest.spyOn(axios, 'get').mockResolvedValue({ data: '#EXTM3U\n#EXTINF:-1,Film\nhttps://media.example/movie/file.mp4' });
  const adapter = new M3UAdapter('https://media.example/catalog.m3u');
  expect(await adapter.getMovies()).toHaveLength(1);
});
