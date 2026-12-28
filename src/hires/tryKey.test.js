import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const NOW = Date.parse('2026-12-28T12:00:00Z');
let server, idb, locks;
const realFetch = globalThis.fetch;
beforeEach(() => {
  server = hireServer({ person: PERSON, now: () => NOW });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks] = [tinyIdb(), tinyLocks()];
});
afterEach(() => { globalThis.fetch = realFetch; });

const tab = () => hireTab({ idb, locks, now: () => NOW });
async function scan(one, how = 'tryAsk', look = 'tryKey', name = 'the wallet') {
  assert.equal((await one.ask(how, {})).is, 'asked');
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), name).answer({ ...request, requestId }));
  return one.ask(look, {});
}

test('the same wallet twice: the same mark, and what the first key sealed opens with the second', async () => {
  const one = await tab();
  assert.deepEqual(await one.ask('tryKey', {}), { is: 'none', number: 11, marks: [], opens: null });
  const first = await scan(one);
  assert.deepEqual([first.is, first.marks.length, first.opens], ['here', 1, null]);
  const { marks: [a, b], opens } = await scan(one);
  assert.match(a, /^[0-9a-f]{8,32}$/);
  assert.deepEqual([b, opens], [a, true]);
  assert.equal((await scan(one)).marks.length, 3);
});

test('another key the second time is told, and the order stays shut', async () => {
  const one = await tab();
  await scan(one);
  const { marks: [a, b], opens } = await scan(one, 'tryAsk', 'tryKey', 'another wallet');
  assert.notEqual(a, b);
  assert.equal(opens, false);
});

test('it is the key of a hire of this month: asked for with the same fields, and with the same mark', async () => {
  const one = await tab();
  const { marks: [mark] } = await scan(one);
  await scan(one, 'askKey', 'key');
  const asked = server.asked.filter((a) => a.method === 'POST' && a.path === '/v1/me/hire-key').map((a) => JSON.parse(a.body));
  assert.equal(asked.length, 2);
  for (const body of asked) assert.deepEqual([Object.keys(body), body.number], [['encryptToAddressHex', 'number'], 11]);
  assert.ok(JSON.stringify(idb.all(), (_, v) => (v instanceof Map ? [...v] : v)).includes(mark));
});

test('nothing of it is kept, nothing is ordered, and the page gets no key', async () => {
  const one = await tab();
  await scan(one);
  await scan(one);
  assert.equal((await one.ask('key', {})).is, 'none', 'the key of the hires is another matter');
  assert.doesNotMatch(JSON.stringify(idb.all(), (_, v) => (v instanceof Map ? [...v] : v)), /root\/|ask\/|notes\//);
  assert.deepEqual([...new Set(server.asked.map((a) => a.path.replace(/\/i\w{33}$/, '/…')))], ['/auth/session', '/v1/me/hire-key', '/v1/me/hire-key/…']);
  assert.equal(server.requests.size, 0, 'the server deletes the answers');
  assert.deepEqual([...new Set(one.said.flatMap((a) => Object.keys(a)))].sort(), ['deeplink', 'error', 'is', 'marks', 'number', 'opens', 'until']);
});
