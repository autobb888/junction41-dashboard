// What a browser keeps of sealed hires: whose it is, how long, that nothing is left after a sign-out, and that two tabs don't lose anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tinyIdb } from '../test-utils/tinyIdb.js';
import { enter, forgetAll, keepOnly, unsentHere, waitsHere } from './keep.js';

const root = () => crypto.subtle.importKey('raw', new Uint8Array(32).fill(7), 'HKDF', false, ['deriveBits']);
const forgotten = { code: 'FORGOTTEN' };

test('what is kept is there for the next worker of the same person, a key that cannot be taken out too', async () => {
  const idb = tinyIdb();
  const first = await enter('iMe', { idb });
  await first.put('root/11', { root: await root(), mark: 'm' });
  const second = await enter('iMe', { idb });
  const { root: kept, mark } = await second.get('root/11');
  assert.deepEqual([kept.extractable, mark, second.keepsNothing], [false, 'm', false]);
  assert.equal(await second.get('root/10'), null);
  assert.deepEqual(await second.names('root/'), ['root/11']);
  await second.drop('root/11');
  assert.equal(await first.get('root/11'), null);
});

test('somebody else signs in: nothing of the one before is left, and the worker of the one before can neither read nor write', async () => {
  const idb = tinyIdb();
  const mine = await enter('iMe', { idb });
  await mine.put('root/11', { root: await root() });
  const theirs = await enter('iOther', { idb });
  assert.equal(await theirs.get('root/11'), null);
  await assert.rejects(mine.get('root/11'), forgotten);
  await assert.rejects(mine.put('root/11', { root: 'late' }), forgotten);
  await assert.rejects(mine.change('notes/a', () => ({ value: 1 })), forgotten);
  assert.deepEqual(await theirs.names(''), []);
  await keepOnly('iOther', { idb });
  await theirs.put('seen/iS', 1); // the same person again changes nothing
  await keepOnly('iMe', { idb });
  assert.doesNotMatch(JSON.stringify(await idb.all()), /seen/);
});

test('how many messages wait here to be sent, in all hires, for whoever is about to sign out', async () => {
  const idb = tinyIdb();
  assert.equal(await unsentHere({ idb }), 0);
  const mine = await enter('iMe', { idb });
  await mine.put('root/11', { root: await root() });
  assert.equal(await unsentHere({ idb }), 0);
  await mine.notes('a').update(() => ({ state: { unsent: ['one', 'two'] } }));
  await mine.notes('b').update(() => ({ state: { unsent: [] } }));
  await mine.notes('c').update(() => ({ state: { unsent: ['three'] } }));
  assert.equal(await unsentHere({ idb }), 3);
  assert.equal(await unsentHere({ idb: null }), 0);
  assert.equal(await unsentHere({ idb: { open: () => ({}) }, ms: 5 }), 0, 'a browser that says nothing keeps nobody from signing out');
});

test('an order or an award that the phone was asked for waits here too, until somebody knows how it ended or a day is over', async () => {
  const idb = tinyIdb();
  const mine = await enter('iMe', { idb });
  const until = Date.now() + 60_000;
  assert.deepEqual(await waitsHere({ idb }), { unsent: 0, orders: 0 });
  await mine.notes('a').update(() => ({ state: { unsent: ['one'] } }));
  await mine.put('order/a', { challengeId: 'c1', at: 1, until });
  await mine.put('order/b', { challengeId: 'c2', at: 1, until });
  await mine.put('order/ended', { end: { is: 'placed', jobId: 'j1' }, until });
  await mine.put('order/old', { challengeId: 'c3', at: 1, until: Date.now() - 1 });
  await mine.put('step/j1', { challengeId: 'c4', at: 1, until });
  assert.deepEqual(await waitsHere({ idb }), { unsent: 1, orders: 2 });
  assert.deepEqual(await waitsHere({ idb: null }), { unsent: 0, orders: 0 });
  assert.deepEqual(await waitsHere({ idb: { open: () => ({}) }, ms: 5 }), { unsent: 0, orders: 0 });
});

test('signed out: all of it is gone, and a worker that was at work writes nothing after it', async () => {
  const idb = tinyIdb();
  const keep = await enter('iMe', { idb });
  await keep.put('root/11', { root: await root() });
  const late = keep.lock(new Uint8Array([1, 2, 3])).then((locked) => keep.put('ask/11', { locked }));
  assert.equal(await forgetAll({ idb }), true);
  await late.catch(() => {});
  await assert.rejects(keep.put('root/11', { root: 'late' }), forgotten);
  assert.deepEqual(await idb.all(), {});
});

test('signing out goes on when the browser does not answer, and says that it could not', async () => {
  assert.equal(await forgetAll({ idb: { open: () => ({}) }, ms: 5 }), false);
  assert.equal(await forgetAll({ idb: { open() { throw new Error('no'); } } }), false);
  assert.equal(await forgetAll({ idb: null }), true, 'a browser without it has nothing to forget');
});

test('two tabs that change the same thing at the same moment lose nothing; a change that fails saves nothing', async () => {
  const idb = tinyIdb();
  const [one, two] = [await enter('iMe', { idb }), await enter('iMe', { idb })];
  const count = (keep) => keep.change('notes/a', (saved) => ({ value: (saved ?? 0) + 1, result: saved }));
  await Promise.all(Array.from({ length: 40 }, (_, i) => count(i % 2 ? one : two)));
  assert.equal(await one.get('notes/a'), 40);
  await assert.rejects(one.change('notes/a', () => { throw new Error('mine'); }), /mine/);
  assert.equal(await two.change('notes/a', (saved) => ({ value: saved, result: 'read' })), 'read');
  assert.equal(await two.get('notes/a'), 40);
});

test("the notes of a hire, as the SDK's FrameStore wants them", async () => {
  const keep = await enter('iMe', { idb: tinyIdb() });
  const notes = keep.notes('ref-a');
  assert.equal(await notes.update((saved) => ({ state: { v: 1, n: saved?.n ?? 0 }, result: 'a' })), 'a');
  assert.equal(await notes.update((saved) => ({ state: saved, result: saved.n })), 0);
  assert.equal(await keep.notes('ref-b').update((saved) => ({ state: { v: 1 }, result: saved ?? 'none' })), 'none', 'each hire has its own');
});

test('the one-time key lies there locked, and opens for the next worker', async () => {
  const idb = tinyIdb();
  const keep = await enter('iMe', { idb });
  const key = new Uint8Array(32).fill(0xab);
  await keep.put('ask/11', { locked: await keep.lock(key) });
  assert.doesNotMatch(JSON.stringify(await idb.all(), (_, v) => (v instanceof Uint8Array ? Array.from(v, (b) => b.toString(16)).join('') : v)), /abababab/);
  const next = await enter('iMe', { idb });
  assert.deepEqual(await next.unlock((await next.get('ask/11')).locked), key);
});

test('a request that ended is not there any more, and is gone for good with the next start', async () => {
  const idb = tinyIdb();
  let time = 1000;
  const now = () => time;
  const keep = await enter('iMe', { idb, now });
  await keep.put('ask/11', { until: 2000, locked: 'x' });
  await keep.put('order/s', { until: 5000 });
  assert.ok(await keep.get('ask/11'));
  time = 2000;
  assert.equal(await keep.get('ask/11'), null);
  assert.ok('ask/11' in await idb.all());
  await enter('iMe', { idb, now });
  assert.deepEqual(Object.keys(await idb.all()).filter((name) => name.includes('/')), ['order/s']);
});

for (const [why, idb] of [
  ['none', null], ['one that refuses', { open() { throw new DOMException('no', 'SecurityError'); } }],
  ['one that keeps no keys', tinyIdb({ refuse: (value) => value instanceof CryptoKey })],
]) {
  test(`a browser that keeps nothing (${why}): it works until the page is loaded again, and says so`, async () => {
    const keep = await enter('iMe', { idb });
    assert.equal(keep.keepsNothing, true);
    await keep.put('root/11', { root: await root() });
    assert.equal((await keep.get('root/11')).root.extractable, false);
    assert.deepEqual(await keep.unlock(await keep.lock(new Uint8Array([5]))), new Uint8Array([5]));
    assert.equal(await (await enter('iMe', { idb })).get('root/11'), null);
  });
}
