import { PartyController } from './party.controller';

const req = { ip: '127.0.0.1', headers: {} };
let api: PartyController;
beforeEach(() => { jest.useFakeTimers(); api = new PartyController() });
afterEach(() => { api.onModuleDestroy(); jest.useRealTimers() });

function send(action: string, data: Record<string, string> = {}) {
  return api.match(req, { ...data, action });
}
function setup() {
  const owner = send('create') as { code: string; token: string };
  const { code } = owner;
  const guest = { ...send('join', { code, name: 'Mira' }) as { id: string; token: string }, code };
  return { owner, guest, approve: { ...owner, id: guest.id } };
}

test('six-character code admits only the intended guest and discards completed exchange', () => {
  const { owner, guest, approve } = setup();
  expect(owner.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  expect(send('wait',guest)).toEqual({});
  expect(send('poll',owner)).toEqual({waiting:[{ id:guest.id,name:'Mira',invited:false }]});
  expect(() => send('poll',guest)).toThrow();
  expect(() => send('close',guest)).toThrow();
  expect(() => send('admit',{...guest,packet:'ipg1.one'})).toThrow();
  send('admit',{...approve,packet:'ipg1.one'});
  expect(() => send('wait',{...guest,token:'wrong'})).toThrow();
  expect(send('wait',guest)).toEqual({offer:'ipg1.one'});
  send('reply',{...guest,packet:'ipg1.two'});
  expect(() => send('reply',{...guest,packet:'ipg1.changed'})).toThrow();
  expect(send('poll',owner)).toEqual({waiting:[{id:guest.id,name:'Mira',invited:true,reply:'ipg1.two'}]});
  send('done',approve);
  expect(send('poll',owner)).toEqual({waiting:[]});
  expect(() => send('wait',guest)).toThrow();
  send('close',owner);
  expect(() => send('poll',owner)).toThrow();
});

test('rejects expired or declined requests, stale codes and invalid signals', () => {
  const {owner,guest,approve} = setup();
  expect(() => send('admit',{...approve,packet:'x'})).toThrow();
  send('decline',approve);
  expect(send('wait',guest)).toEqual({declined:true});
  expect(() => send('admit',{...approve,packet:'ipg1.one'})).toThrow();
  jest.advanceTimersByTime(16000);
  expect(() => send('wait',guest)).toThrow();
  jest.advanceTimersByTime(120000);
  expect(() => send('poll',owner)).toThrow();
  expect(() => send('join',{code:owner.code,name:'Guest'})).toThrow();
});

test('limits repeated guessing attempts', () => {
  for(let i=0;i<30;i++) expect(() => send('join',{code:'------',name:'Guest'})).toThrow(/expired/)
  expect(() => send('join',{code:'------',name:'Guest'})).toThrow(/Too many/)
});

test('network retries return the same seat and keep fresh connection messages', () => {
  const owner = send('create') as { code: string; token: string };
  const join = { code: owner.code, name: 'Jess', requestId: 'a'.repeat(32) };
  const ticket = send('join', join) as { id: string; token: string };
  expect(send('join', join)).toEqual(ticket);
  const offer = { ...owner, id:ticket.id, packet:'ipg1.offer' };
  const answer = { ...ticket, code:owner.code, packet:'ipg1.answer' };
  send('admit',offer);
  expect(send('admit',offer)).toEqual({done:true});
  send('reply',answer);
  expect(send('reply',answer)).toEqual({done:true});
  expect(send('poll',owner)).toEqual({waiting:[{id:ticket.id,name:'Jess',invited:true,reply:answer.packet}]});
  send('done',{...owner,id:ticket.id});
  const resume = { code:owner.code, name:'Jess', resume:ticket.id };
  const retry = send('join',resume) as {id:string};
  expect(send('poll',owner)).toEqual({waiting:[{id:retry.id,name:'Jess',invited:false,resume:ticket.id}]});
});
