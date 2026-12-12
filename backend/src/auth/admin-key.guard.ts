import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';

@Injectable()
export class AdminKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const key = context.switchToHttp().getRequest().headers['x-admin-key'];
    return validAdminKey(key);
  }
}

export function validAdminKey(key: unknown): boolean {
  const expected = process.env.ADMIN_KEY_SHA256;
  if (!expected || !/^[a-f0-9]{64}$/i.test(expected) || typeof key !== 'string' || !key) return false;
  return timingSafeEqual(createHash('sha256').update(key).digest(), Buffer.from(expected, 'hex'));
}
