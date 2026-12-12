import { SyncService } from './sync.service';
import { SyncController } from './sync.controller';
import { randomBytes } from 'node:crypto';
import { encryptString, decryptString } from '../utils/crypto.util';
import { mediaAddress } from '../providers/media-address';
import { providerUrl } from '../providers/provider-http';

describe('private provider sync', () => {
  it('preserves the library on an empty catalog and never fills it with test content', async () => {
    const provider = { update: jest.fn(), updateMany: jest.fn() };
    const service = new SyncService({ provider } as any, {} as any);
    const empty = async () => [];
    await service.syncProvider('one', {
      getLiveCategories: empty, getLiveChannels: empty, getMovies: empty,
      getMovieCategories: empty, getSeriesCategories: empty, getSeries: empty, getEpisodes: empty,
    });
    expect(provider.updateMany).toHaveBeenCalledWith({ where: { id: 'one' }, data: { status: 'ERROR' } });
    expect(service.getProgress('one')).toBeUndefined();
  });

  it('requires ownership for progress, stop and refresh', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const controller = new SyncController({} as any, { provider: { findFirst } } as any);
    const req = { user: { userId: 'viewer' } };
    for (const method of ['triggerSync', 'stopSync', 'getSyncProgress'] as const) {
      await expect(controller[method](req, 'one')).rejects.toThrow('Provider not found');
      expect(findFirst.mock.lastCall[0].where.OR).toEqual([expect.objectContaining({ userId: 'viewer' })]);
    }
  });

  it('accepts public HTTP and HTTPS while rejecting private and malformed endpoints', () => {
    expect(providerUrl('https://provider.example/', true)).toBe('https://provider.example');
    expect(providerUrl('HTTP://provider.example:8080/', true)).toBe('http://provider.example:8080');
    expect(providerUrl('http://provider.example/feed.m3u?format=full')).toBe('http://provider.example/feed.m3u?format=full');
    for (const url of ['ftp://provider.example', 'http://127.0.0.1', 'http://[::1]', 'http://10.0.0.1',
      'https://localhost', 'https://127.0.0.1', 'https://[::1]', 'https://provider.example/get.php?x=y']) {
      expect(() => providerUrl(url, true)).toThrow();
    }
  });

  it('resolves compact references only at playback and rejects tampered passwords', () => {
    const saved = process.env.ENCRYPTION_KEY;
    try {
      process.env.ENCRYPTION_KEY = randomBytes(16).toString('hex');
      const encryptedPassword = encryptString('a/b');
      const resolve = mediaAddress({ providerType: 'XTREAM', serverUrl: 'https://provider.example',
        username: 'viewer', encryptedPassword } as any);
      expect(resolve('xtream:movie/123.mp4')).toBe('https://provider.example/movie/viewer/a%2Fb/123.mp4');
      expect(() => decryptString(encryptedPassword + '01')).toThrow();
    } finally {
      if (saved === undefined) delete process.env.ENCRYPTION_KEY;
      else process.env.ENCRYPTION_KEY = saved;
    }
  });
});
