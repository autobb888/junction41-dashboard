// A rented computer at its buyer's: the order that holds the key for it, and the way in, which only the seller's sealed messages say.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { hireSeller, sellerKit } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { holds } from '../test-utils/holds.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const NOTE = 'I want to train a marmalade model.';
const jobId = 'job-1';
let now, kit, server, seller, idb, locks, tabs;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  now = Date.parse('2026-12-31T12:00:00Z');
  kit = await sellerKit();
  await sells('computer');
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks, tabs] = [tinyIdb(), tinyLocks(), []];
});
afterEach(() => { globalThis.fetch = realFetch; });

async function sells(kind, more) {
  seller = await hireSeller('a seller', { now: () => Math.floor(now / 1000), kind, ...more });
  server = hireServer({ person: PERSON, now: () => now, listings: { svc1: seller } });
}
async function tab() {
  const one = await hireTab({ idb, locks, now: () => now });
  tabs.push(one);
  return one;
}
async function withKey() {
  const one = await tab();
  await one.ask('askKey');
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  assert.equal((await one.ask('key')).is, 'here');
  return one;
}
const which = () => ({ serviceId: 'svc1', seller: seller.id });
const order = async (one) => one.ask('order', { ...which(), draft: { text: NOTE, day: '', time: '' }, deadline: null, seen: await one.ask('seller', which()) });
async function rented(kind = 'computer') {
  const one = await withKey();
  const asked = await order(one);
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref: asked.ref }), { is: 'placed', jobId });
  const hire = server.hires.get(jobId);
  const says = kit.readOrderText(kind, await seller.takes(hire));
  hire.paid();
  return { one, hire, says, asked };
}
/** The computer's own key, another one for each name. */
const hostKey = (name) => kit.sshLine(new TextEncoder().encode(name.padEnd(32, '.')));
const access = (more) => kit.accessText({ at: { host: 'box.example.org', port: 2222 }, hostKey: hostKey('one'), user: 'renter', ...more });
const look = (one, after) => one.ask('hire', { jobId, after });
const code = (expected, field) => (e) => { assert.deepEqual([e.code, e.field], [expected, field]); return true; };
const page = () => JSON.stringify(tabs.flatMap((t) => t.said));

test('the order: the phone says that a computer is rented, the key for it goes along sealed, and the page never hears of it', async () => {
  const { says, asked, one } = await rented();
  assert.match(asked.lines[0], /^You rent a computer from: a seller\.VRSCTEST@ /);
  assert.ok(asked.lines.includes('Listing: small-box') && asked.lines.includes('Price: 2 VRSCTEST, plus 0.1 VRSCTEST fee'), asked.lines.join('\n'));
  assert.equal(says.note, NOTE);
  assert.ok(kit.sshKeyBytes(says.ssh), 'the public half of a key');
  assert.equal((await look(one)).order, NOTE);
  for (const [where, all] of Object.entries({ requests: server.asked, storage: idb.all() })) {
    assert.ok(!holds(all, 'marmalade'), where);
    assert.ok(!holds(all, says.ssh.split(' ')[1]), where);
  }
  assert.doesNotMatch(page(), /ssh-ed25519/);
});

test('what is hired is said by the listing that the seller signed, and not by Junction41', async () => {
  const one = await withKey();
  server.about = { kind: 'work' };
  await assert.rejects(order(one), code('SIGN_REQUEST_WRONG', 'lines'));
  server.about = {};
  assert.equal((await order(one)).is, 'asked');
});

test('a computer whose seller has a program that is too old for it is never ordered readable', async () => {
  await sells('computer', { reads: ['hire-1', 'steps-1'] });
  const one = await withKey();
  await assert.rejects(one.ask('seller', which()), code('SELLER_NOT_YET', 'computer-1'));
  assert.ok(!server.asked.some((a) => a.method === 'POST' && a.path.startsWith('/v1/jobs')));
});

test('a model is used by a program, so none is hired from a page', async () => {
  await sells('model');
  const one = await withKey();
  await assert.rejects(one.ask('seller', which()), code('MODEL_NEEDS_PROGRAM'));
});

test('the way in: nothing before the seller sent it, then the command and what a phone is typed with, and the files on a click', async () => {
  const { one, hire, says } = await rented();
  await look(one);
  assert.deepEqual(await one.ask('access', { jobId }), { is: 'none' });
  await assert.rejects(one.ask('accessFile', { jobId, which: 'key' }), code('DELIVERY_NONE'));

  await seller.delivers(hire, access());
  const { delivery, items } = await look(one);
  assert.deepEqual([delivery.text, delivery.files, delivery.isAccess], ['', [], true]);
  assert.deepEqual(items.map((i) => [i.kind, i.text, i.isAccess]), [['delivery', '', true]]);
  assert.doesNotMatch(page(), /ssh-ed25519|"at":\{/, 'no JSON for a person');

  const is = await one.ask('access', { jobId });
  const name = `j41-${hire.ref.slice(0, 8)}`;
  const hosts = is.files.host;
  assert.match(hosts, new RegExp(`^${name}-[0-9a-f]{8}\\.known_hosts$`));
  assert.ok(is.command.includes(`UserKnownHostsFile=${hosts} `), is.command);
  assert.deepEqual([is.is, is.host, is.port, is.user, is.changedAt], ['there', 'box.example.org', 2222, 'renter', null]);
  assert.match(is.fingerprint, /^SHA256:[A-Za-z0-9+/]{43}$/);
  assert.equal(is.protect, `chmod 600 ${name}.key`);
  assert.match(is.command, new RegExp(`^ssh -F none -o IdentityFile=${name}\\.key -o IdentitiesOnly=yes .*StrictHostKeyChecking=yes.* -p 2222 renter@box\\.example\\.org$`));
  assert.equal(is.files.key, `${name}.key`);
  assert.deepEqual(Object.keys(is).sort(), ['changedAt', 'command', 'files', 'fingerprint', 'host', 'is', 'port', 'protect', 'user']);
  assert.doesNotMatch(page(), /PRIVATE KEY|ssh-ed25519 [A-Za-z0-9+/]/, 'neither of the files');

  const [key, host] = await Promise.all(['key', 'host'].map((file) => one.ask('accessFile', { jobId, which: file })));
  assert.deepEqual([key.name, host.name], [is.files.key, is.files.host]);
  assert.equal(await host.blob.text(), `${name} ${hostKey('one')}\n`);
  const text = await key.blob.text();
  assert.match(text, /^-----BEGIN OPENSSH PRIVATE KEY-----\n/);
  // The public half stands in the file in the clear: it is the one that the seller let in.
  const body = Buffer.from(text.split('\n').slice(1, -2).join(''), 'base64');
  assert.ok(body.includes(Buffer.from(says.ssh.split(' ')[1], 'base64')));
  await assert.rejects(one.ask('accessFile', { jobId, which: 'jobSecret' }), code('FILE_NOT_FOUND'));
  for (const [where, all] of Object.entries({ requests: server.asked, storage: idb.all() })) assert.ok(!holds(all, 'PRIVATE KEY') && !holds(all, 'box.example.org'), where);
});

test('the last way in counts, the page says when it changed, and where the last one is no good none is shown', async () => {
  const { one, hire } = await rented();
  await seller.delivers(hire, access());
  await look(one);
  const before = await one.ask('access', { jobId });
  now += 3_600_000;
  await seller.says(hire, 'delivery', access({ at: { host: '192.0.2.7', port: 22 }, hostKey: hostKey('two') }), { manifest: null });
  await look(one);
  const is = await one.ask('access', { jobId });
  assert.deepEqual([is.host, is.port, is.changedAt], ['192.0.2.7', 22, new Date(now).toISOString()]);
  assert.equal(is.files.key, before.files.key);
  assert.notEqual(is.files.host, before.files.host, 'a file of before is never written over, so the command must not read it');
  assert.ok(is.command.includes(is.files.host) && !is.command.includes(before.files.host));
  await seller.says(hire, 'delivery', 'ssh renter@192.0.2.7 -o ProxyCommand=evil', { manifest: null });
  const { items } = await look(one, 2);
  assert.deepEqual([items[0].text, items[0].isAccess], ['', true], 'words that are no way in are not shown either');
  await assert.rejects(one.ask('access', { jobId }), code('HIRE_ACCESS_FORM'));
  await assert.rejects(one.ask('accessFile', { jobId, which: 'key' }), code('HIRE_ACCESS_FORM'));
});

test("through Junction41's relay its port of now counts, and what opens the relay stays in the worker", async () => {
  const { one, hire } = await rented();
  await seller.delivers(hire, access({ at: 'relay' }));
  await look(one);
  await assert.rejects(one.ask('access', { jobId }), code('COMPUTE_EDGE_NOT_OPEN'));
  hire.relay = { token: 'ab'.repeat(32) };
  await assert.rejects(one.ask('access', { jobId }), code('COMPUTE_EDGE_NOT_OPEN'), 'no port yet');
  hire.relay = { token: 'ab'.repeat(32), host: 'relay.example.org', port: 40001, dial: 'tcp://relay.example.org:40001' };
  assert.deepEqual((({ host, port }) => [host, port])(await one.ask('access', { jobId })), ['relay.example.org', 40001]);
  const asked = () => server.asked.filter((a) => a.path.endsWith('/compute-edge/attach'));
  const before = asked().length;
  assert.equal((await one.ask('accessFile', { jobId, which: 'key' })).name, `j41-${hire.ref.slice(0, 8)}.key`);
  assert.equal(asked().length, before, 'the files are the same for every port');
  hire.relay.port = 40002;
  assert.equal((await one.ask('access', { jobId })).port, 40002);
  assert.ok(asked().every((a) => a.body === null), 'the buyer sends nothing');
  await one.ask('access', { jobId, isPressed: true });
  assert.deepEqual(asked().slice(-2).map((a) => a.isQuiet), [true, false], 'only a press may ask somebody who was away for another scan');
  assert.ok(!page().includes('ab'.repeat(32)));
});

test('a step says what is accepted: not work, but what they got', async () => {
  const { one, hire } = await rented();
  await seller.delivers(hire, access());
  await look(one);
  const asked = await one.ask('step', { jobId, action: 'complete' });
  assert.ok(asked.lines.includes('You accept what you got.'), asked.lines.join('\n'));
  assert.ok(!asked.lines.some((line) => /\bwork\b/.test(line)));
});

test("a sovagent's work that Junction41 calls a computer stays shut: the order that was signed holds no key for one", async () => {
  await sells('work');
  const one = await withKey();
  const { ref } = await order(one);
  await server.phoneSigns('a buyer');
  await one.ask('orderAt', { ref });
  assert.equal((await look(one)).order, NOTE);
  await assert.rejects(one.ask('access', { jobId }), code('ACCEPT_PENDING'));
  await seller.takes(server.hires.get(jobId));
  await look(one);
  await assert.rejects(one.ask('access', { jobId }), code('HIRE_VALUE', 'kind'));
  server.hires.get(jobId).view = { serviceType: 'gpu-rental' };
  await assert.rejects(tab().then(look), code('HIRE_VIEW_DIFFERS', 'the kind'));
});

test('a rented computer can get more time for as long as it runs; work that is delivered can not', async () => {
  const { one, hire } = await rented();
  await seller.delivers(hire, access());
  await look(one);
  assert.equal((await one.ask('steps', { jobId })).can.time, true);
  const asked = await one.ask('step', { jobId, action: 'more', text: 'One more day.', amount: '2' });
  assert.deepEqual([asked.is, asked.action], ['asked', 'more']);
  hire.status = 'completed';
  assert.equal((await one.ask('steps', { jobId })).can.time, false);
  await assert.rejects(one.ask('step', { jobId, action: 'more', text: 'And another.', amount: '2' }), code('HIRE_NOT_NOW'));

  await sells('work');
  [idb, locks] = [tinyIdb(), tinyLocks()];
  const work = await rented('work');
  await seller.delivers(work.hire, 'Here it is.');
  await look(work.one);
  assert.equal((await work.one.ask('steps', { jobId })).can.time, false);
});
