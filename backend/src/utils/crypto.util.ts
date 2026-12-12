import * as crypto from 'node:crypto';

function encryptionKey() {
  const key = Buffer.from(process.env.ENCRYPTION_KEY || '');
  if (key.length !== 32) throw new Error('Provider encryption is not configured');
  return key;
}

export function encryptString(text: string): string {
  if (!text) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const value = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return ['v2', iv.toString('hex'), cipher.getAuthTag().toString('hex'), value.toString('hex')].join(':');
}

export function decryptString(text: string): string {
  if (!text) return text;
  const fields = text.split(':');
  if (fields[0] === 'v2' && fields.length === 4) {
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(fields[1], 'hex'));
    decipher.setAuthTag(Buffer.from(fields[2], 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(fields[3], 'hex')), decipher.final()]).toString('utf8');
  }
  // Read previously saved CBC credentials without writing any new ones.
  if (fields.length === 2 && /^[a-f0-9]{32}$/i.test(fields[0])) {
    const decipher = crypto.createDecipheriv('aes-256-cbc', encryptionKey(), Buffer.from(fields[0], 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(fields[1], 'hex')), decipher.final()]).toString('utf8');
  }
  throw new Error('Invalid saved provider credentials');
}
