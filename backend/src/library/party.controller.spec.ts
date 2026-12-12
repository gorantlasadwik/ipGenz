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
  expect(() => send('reply',{...guest,packet:'ipg1.two'})).toThrow();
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
