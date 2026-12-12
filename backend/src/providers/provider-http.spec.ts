import { lookup } from 'node:dns/promises';
import { Agent as HttpAgent } from 'node:http';
import { Agent as HttpsAgent } from 'node:https';
import { providerHttp } from './provider-http';
import { ProvidersController } from './providers.controller';

jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));

describe('provider transports', () => {
  it.each(['http', 'https'])('pins the DNS result and disables redirects for %s', async scheme => {
    const answers = [{ address: '8.8.8.8', family: 4 }];
    (lookup as jest.Mock).mockResolvedValueOnce(answers);
    const config = await providerHttp(scheme + '://media.example:8080/catalog');
    expect(config.maxRedirects).toBe(0);
    expect(config.proxy).toBe(false);
    const agent = scheme === 'http' ? config.httpAgent : config.httpsAgent;
    expect(agent).toBeInstanceOf(scheme === 'http' ? HttpAgent : HttpsAgent);
    const callback = jest.fn();
    agent!.options.lookup('media.example', { all: true }, callback);
    expect(callback).toHaveBeenCalledWith(null, answers);
    agent!.destroy();
  });

  it.each(['http', 'https'])('rejects mixed public/private DNS answers for %s', async scheme => {
    (lookup as jest.Mock).mockResolvedValueOnce([
      { address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 },
    ]);
    await expect(providerHttp(scheme + '://media.example/')).rejects.toThrow('Invalid provider host');
  });

  it('requires explicit HTTP opt-in for a new connection', async () => {
    const provider = { findFirst: jest.fn(), create: jest.fn() };
    const controller = new ProvidersController({ provider } as any);
    const req = { user: { userId: 'owner', email: 'owner@example.invalid' } };
    const input = { providerName: 'Test', providerType: 'M3U' as const, playlistUrl: 'http://media.example/list.m3u' };
    await expect(controller.createProvider(req, input)).rejects.toThrow('Confirm');
    await expect(controller.createProvider(req, {
      providerType: 'XTREAM', providerName: 'Test', serverUrl: 'http://media.example:8080',
    })).rejects.toThrow('Confirm');
    expect(provider.create).not.toHaveBeenCalled();
    await controller.createProvider(req, { ...input, allowHttp: true });
    await controller.createProvider(req, { ...input, playlistUrl: 'https://media.example/list.m3u' });
    expect(provider.create).toHaveBeenCalledTimes(2);
  });
});
