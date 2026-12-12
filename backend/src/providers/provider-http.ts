import { BadRequestException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { Agent as HttpAgent } from 'node:http';
import { Agent as HttpsAgent } from 'node:https';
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
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.href.includes('#') ||
      host === 'localhost' || (isIP(host) && !publicAddress(host))) {
    throw new BadRequestException('Use a public HTTP or HTTPS provider URL.');
  }
  if (base && (url.href.includes('?') || /\.php\/*$/i.test(url.pathname))) {
    throw new BadRequestException('Enter the Xtream server base URL without a playlist path or query.');
  }
  return base ? url.href.replace(/\/+$/, '') : url.href;
}

// Validate the address used by the socket, including when DNS changes.
export async function providerHttp(url: string) {
  const endpoint = new URL(providerUrl(url));
  const host = endpoint.hostname.replace(/^\[|\]$/g, '');
  const answers = await lookup(host, { all: true });
  if (!answers.length || !answers.every(a => publicAddress(a.address))) throw new Error('Invalid provider host');
  const Agent = endpoint.protocol === 'http:' ? HttpAgent : HttpsAgent;
  const agent = new Agent({
    lookup: (_host, options, cb) => {
      if (options.all) cb(null, answers);
      else cb(null, answers[0].address, answers[0].family);
    },
  });
  const transport = endpoint.protocol === 'http:' ? { httpAgent: agent } : { httpsAgent: agent };
  return { ...transport, maxRedirects: 0, proxy: false as const, maxContentLength: 96 * 1024 * 1024 };
}
