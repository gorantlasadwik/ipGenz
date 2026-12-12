import { BadRequestException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { Agent } from 'node:https';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';

function publicAddress(ip: string) {
  return ipaddr.isValid(ip) && ipaddr.process(ip).range() === 'unicast';
}

export function providerUrl(raw: string, base = false) {
  let url: URL;
  try { url = new URL(raw); }
  catch { throw new BadRequestException('Enter a valid provider URL.'); }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
      host === 'localhost' || (isIP(host) && !publicAddress(host)) ||
      (base && (url.search || /\.php$/i.test(url.pathname)))) {
    throw new BadRequestException('Use a public HTTPS provider URL. For Xtream enter the server base URL only.');
  }
  return base ? url.href.replace(/\/+$/, '') : url.href;
}

// Validate the address used by the socket, including when DNS changes.
export async function providerHttp(url: string) {
  const host = new URL(providerUrl(url)).hostname.replace(/^\[|\]$/g, '');
  const answers = await lookup(host, { all: true });
  if (!answers.length || !answers.every(a => publicAddress(a.address))) throw new Error('Invalid provider host');
  const httpsAgent = new Agent({
    lookup: (_host, options, cb) => {
      if (options.all) cb(null, answers);
      else cb(null, answers[0].address, answers[0].family);
    },
  });
  return { httpsAgent, maxRedirects: 0, proxy: false as const, maxContentLength: 96 * 1024 * 1024 };
}
