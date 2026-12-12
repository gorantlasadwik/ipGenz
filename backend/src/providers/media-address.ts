import type { Provider } from '@prisma/client';
import { decryptString } from '../utils/crypto.util';

// Store one credential per connection, never a copy in every title.
export function mediaAddress(provider: Provider) {
  if (provider.providerType !== 'XTREAM') return (address: string) => address;
  const server = provider.serverUrl?.replace(/\/+$/, '');
  const account = encodeURIComponent(provider.username || '');
  const secret = encodeURIComponent(decryptString(provider.encryptedPassword || ''));
  return (address: string) => {
    const match = /^xtream:(live|movie|series)\/([\w-]+\.[\w-]+)$/.exec(address);
    if (!match) return address; // Existing full URLs
    return server + '/' + match[1] + '/' + account + '/' + secret + '/' + match[2];
  };
}
