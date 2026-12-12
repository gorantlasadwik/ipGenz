import {
  BadRequestException, Body, Controller, Header, HttpCode, HttpException, NotFoundException,
  OnModuleDestroy, Post, Req, UnauthorizedException,
} from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const secret = () => randomBytes(24).toString('base64url');
const makeCode = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
const limit = () => new HttpException('Too many requests. Try again shortly.', 429);
const missing = () => new NotFoundException('Room or request expired. Check the code and try again.');

type Ticket = {
  id: string;
  token: string;
  name: string;
  expires: number;
  offer?: string;
  reply?: string;
  declined?: boolean;
  resume?: string;
  requestId?: string;
  hostRoutes?: ReturnType<typeof routes>;
  guestRoutes?: ReturnType<typeof routes>;
};
type Lobby = { owner: string; expires: number; tickets: Map<string, Ticket> };
type Input = { action: string; routes?: string; requestId?: string; code?: string; token?: string; id?: string; name?: string; resume?: string; packet?: string };
type Address = { ip: string; headers: { 'x-forwarded-for'?: string } };

function packet(value?: string) {
  if (typeof value !== 'string' || !/^ipg1\.[A-Za-z0-9_-]{1,27500}$/.test(value))
    throw new BadRequestException('Invalid connection message.');
  return value;
}

// Each side can exchange late ICE candidates only for an admitted, answered
// ticket. Route polling never extends its lifetime or sends call media.
function routes(input?: string) {
  if (typeof input !== 'string' || input.length > 16000) throw new BadRequestException();
  let batch: unknown;
  try { batch = JSON.parse(input); } catch { throw new BadRequestException(); }
  if (!Array.isArray(batch) || batch.length > 32) throw new BadRequestException();
  return batch.map(route => {
    if (!Number.isInteger(route?.sdpMLineIndex) || route.sdpMLineIndex < 0 || route.sdpMLineIndex > 4 ||
      typeof route.candidate !== 'string' || route.candidate.length > 480 ||
      !/^candidate:[\x20-\x7e]+ typ (host|srflx|prflx)( [\x20-\x7e]*)?$/.test(route.candidate))
      throw new BadRequestException();
    return { candidate: route.candidate as string, sdpMLineIndex: route.sdpMLineIndex as number };
  });
}

// One ephemeral mailbox per invitation. Signaling only. No user credentials,
// media, participant history or database writes. Secrets stay out of URLs.
@Controller('party')
export class PartyController implements OnModuleDestroy {
  private readonly rooms = new Map<string, Lobby>();
  private readonly attempts = new Map<string, { count: number; expires: number }>();
  private readonly timer = setInterval(() => this.prune(), 15000).unref();

  onModuleDestroy() { clearInterval(this.timer); }

  private prune() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (room.expires <= now) this.rooms.delete(code);
      else for (const [id, ticket] of room.tickets) if (ticket.expires <= now) room.tickets.delete(id);
    }
    for (const [key, bucket] of this.attempts) if (bucket.expires <= now) this.attempts.delete(key);
  }

  private throttle(req: Address, action: string) {
    const forwarded = req.headers?.['x-forwarded-for'];
    const address = typeof forwarded === 'string' ? forwarded.split(',').at(-1)?.trim() : req.ip;
    const key = action + ':' + address;
    const entry = this.attempts.get(key);
    if (entry && entry.expires > Date.now()) {
      if (++entry.count > (action === 'create' ? 12 : 30)) throw limit();
    } else {
      if (this.attempts.size >= 10000) throw limit();
      this.attempts.set(key, { count: 1, expires: Date.now() + 60000 });
    }
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  match(@Req() req: Address, @Body() body: Input) {
    const now = Date.now();
    if (!body || typeof body.action !== 'string') throw new BadRequestException();
    const { action, token, id } = body;
    if (action === 'create' || action === 'join') this.throttle(req, action);
    if (action === 'create') {
      if (this.rooms.size >= 300) throw limit();
      let code = makeCode();
      while (this.rooms.has(code)) code = makeCode();
      const owner = secret();
      this.rooms.set(code, { owner, expires: now + 120000, tickets: new Map() });
      return { code, token: owner };
    }

    const code = typeof body.code === 'string' ? body.code.toUpperCase() : '';
    const room = this.rooms.get(code);
    if (!room || room.expires <= now) throw missing();
    if (action === 'join') {
      // A lost response during a network switch must not create two waiting guests.
      const requestId = typeof body.requestId === 'string' && /^[a-f0-9]{32}$/.test(body.requestId) ? body.requestId : undefined;
      if (requestId) {
        for (const ticket of room.tickets.values()) {
          if (ticket.requestId === requestId && ticket.expires > now) return { id: ticket.id, token: ticket.token };
        }
      }
      if (room.tickets.size >= 6) throw limit();
      if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 36) throw new BadRequestException();
      const resume = typeof body.resume === 'string' && /^[A-Za-z0-9_-]{32}$/.test(body.resume) ? body.resume : undefined;
      const ticket = { requestId, resume, id: secret(), name: body.name.trim(), token: secret(), expires: now + 90000 };
      room.tickets.set(ticket.id, ticket);
      return { id: ticket.id, token: ticket.token };
    }

    const ticket = id && room.tickets.get(id);
    if (action === 'paths') {
      if (!ticket || ticket.expires <= now || ticket.declined || !ticket.reply) throw missing();
      if (token === room.owner) {
        ticket.hostRoutes = routes(body.routes);
        return { routes: ticket.guestRoutes || [] };
      }
      if (token !== ticket.token) throw missing();
      ticket.guestRoutes = routes(body.routes);
      return { routes: ticket.hostRoutes || [] };
    }
    if (action === 'wait' || action === 'reply' || action === 'cancel') {
      if (!ticket || ticket.expires <= now || ticket.token !== token) throw missing();
      if (action === 'cancel') {
        room.tickets.delete(ticket.id);
        return { done: true };
      }
      if (ticket.declined) return { declined: true };
      if (action === 'wait') return { offer: ticket.offer };
      if (ticket.reply && ticket.reply === body.packet) return { done: true };
      if (!ticket.offer || ticket.reply) throw new BadRequestException();
      ticket.reply = packet(body.packet);
      ticket.offer = undefined;
      ticket.expires = now + 45000;
      return { done: true };
    }

    if (token !== room.owner) throw new UnauthorizedException();
    if (action === 'close') {
      this.rooms.delete(code);
      return { done: true };
    }
    room.expires = now + 120000;
    if (action === 'poll') return {
      waiting: Array.from(room.tickets.values())
        .filter(t => t.expires > now && !t.declined)
        .map(t => ({ id: t.id, name: t.name, resume: t.resume, invited: !!t.offer || !!t.reply, reply: t.reply })),
    };
    if (!ticket || ticket.expires <= now) throw missing();
    if (action === 'done') room.tickets.delete(ticket.id);
    else if (action === 'decline') {
      ticket.declined = true;
      ticket.offer = ticket.reply = undefined;
      ticket.expires = now + 12000;
    } else if (action === 'admit' && !ticket.declined && (ticket.reply || (ticket.offer && ticket.offer === body.packet))) {
      return { done: true };
    } else if (action === 'admit' && !ticket.declined && !ticket.offer && !ticket.reply) {
      ticket.offer = packet(body.packet);
      ticket.expires = now + 45000;
    } else throw new BadRequestException();
    return { done: true };
  }
}
