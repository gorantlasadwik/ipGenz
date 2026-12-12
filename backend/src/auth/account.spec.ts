import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RoomsController } from '../library/rooms.controller';
import { randomUUID } from 'crypto';

test('register and log in through the controllers using an isolated user store', async () => {
  const users = new Map<string, unknown>();
  const service = new AuthService({
    findOne: async (email: string) => users.get(email),
    create: async (data: { email: string }) => {
      const user = { ...data, id: randomUUID() };
      users.set(data.email, user);
      return user;
    },
  } as never, new JwtService({ secret: randomUUID() }), {} as never, {} as never);
  const controller = new AuthController(service);
  const account = { email: '  Viewer@EXAMPLE.org ', password: randomUUID() };
  const user = await controller.register(account);
  expect(user.email).toBe('viewer@example.org');
  expect(Object.keys(user).sort()).toEqual(['email', 'id']);
  await expect(controller.register(account)).rejects.toThrow(ConflictException);
  await expect(controller.register({ ...account, password: '' })).rejects.toThrow(BadRequestException);
  const req = { headers: {}, connection: {} };
  const login = await controller.login(req, account);
  expect(login.user.id).toBe(user.id);
  expect(login.access_token).toBeTruthy();
  await expect(controller.login(req, { ...account, password: randomUUID() })).rejects.toThrow(UnauthorizedException);
});

test('public room counts expire, coalesce heartbeats and return only aggregate values', () => {
  jest.useFakeTimers();
  try {
    const rooms = new RoomsController();
    const one = { user: { userId: 'one' } };
    const two = { user: { userId: 'two' } };
    rooms.update(one, 'world', { reaction: 'heart' });
    rooms.update(one, 'world', {});
    rooms.update(two, 'world', { reaction: 'unrecognized' });
    expect(rooms.list()[0]).toEqual({ room: 'world', count: 2, reactions: ['heart'] });
    rooms.update(two, 'world', { leave: true });
    expect(rooms.list()[0].count).toBe(1);
    jest.advanceTimersByTime(46000);
    expect(rooms.list()[0].count).toBe(0);
  } finally { jest.useRealTimers() }
});
