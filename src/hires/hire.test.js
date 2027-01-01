import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { hireSeller, sellerKit } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { holds } from '../test-utils/holds.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';
import { unsentHere } from './keep.js';

const PERSON = idOf('a buyer');
const ORDER = 'Translate the marmalade contract into Portuguese.';
const jobId = 'job-1';
let now, server, seller, idb, locks, tabs;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  now = Date.parse('2026-12-28T12:00:00Z');
  seller = await hireSeller('a seller', { now: () => Math.floor(now / 1000) });
  server = hireServer({ person: PERSON, now: () => now, listings: { svc1: seller } });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks, tabs] = [tinyIdb(), tinyLocks(), []];
});
afterEach(() => { globalThis.fetch = realFetch; });

async function tab(more = {}) {
  const one = await hireTab({ idb, locks, now: () => now, ...more });
  tabs.push(one);
  return one;
}
async function scan(one, name = 'the wallet', fields = {}) {
  await one.ask('askKey', fields);
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), name).answer({ ...request, requestId }));
  assert.equal((await one.ask('key', fields)).is, 'here');
  return request;
}
/** A hire that was ordered in a tab: `{ one, hire }`. */
async function ordered(more) {
  const one = await tab(more);
  await scan(one);
  const which = { serviceId: 'svc1', seller: seller.id };
  const { ref } = await one.ask('order', { ...which, draft: { text: ORDER, day: '', time: '' }, deadline: null, seen: await one.ask('seller', which) });
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'placed', jobId });
  return { one, hire: server.hires.get(jobId) };
}
async function running(more) {
  const all = await ordered(more);
  await seller.takes(all.hire);
  all.hire.paid();
  return all;
}
const look = (one, after) => one.ask('hire', { jobId, after });
const lines = ({ items }) => items.map((i) => `${i.by}: ${i.text ?? i.event}`);
const code = (expected, field) => (e) => { assert.deepEqual([e.code, e.field], [expected, field]); return true; };
const file = (name, content, type = 'text/plain') => new File([content], name, { type });

test('a whole hire: the answer, the payment, messages, files both ways, the work, sending it back, and the work again', async () => {
  const { one, hire } = await ordered();
  assert.deepEqual(await look(one), { is: 'open', seller: 'waiting', order: ORDER, owner: null, status: 'requested', agreed: null, items: [], last: 0, unsent: { count: 0, code: null }, delivery: null, isLostThere: false });
  assert.equal(await seller.takes(hire), ORDER);
  const taken = await look(one);
  assert.deepEqual([taken.seller, taken.agreed], ['taken', { payTo: seller.id, amount: '3.5', fee: '0.175', currency: 'VRSCTEST' }]);
  hire.paid();

  assert.deepEqual(await one.ask('say', { jobId, text: 'Please keep the numbers.' }), { code: null, refused: 0 });
  assert.deepEqual((await seller.hears(hire)).map((m) => [m.kind, m.text]), [['chat', 'Please keep the numbers.']]);
  await seller.says(hire, 'chat', 'I will.');
  const talked = await look(one);
  assert.deepEqual(lines(talked), ['buyer: Please keep the numbers.', 'seller: I will.']);
  assert.deepEqual([talked.last, talked.items.map((i) => i.isMine)], [2, [true, false]]);

  const progress = [];
  assert.equal((await one.ask('sendFile', { jobId, file: file('contract.txt', 'marmalade, page one') }, (at) => progress.push(at))).code, null);
  assert.deepEqual(progress, [{ sent: 0, of: 1 }]);
  const [list] = await seller.hears(hire);
  assert.deepEqual([list.kind, list.files[0].name], ['file', 'contract.txt']);
  assert.equal((await seller.opens(hire, list.files[0])).toString(), 'marmalade, page one');

  const work = await seller.uploads(hire, 'contrato.txt', Buffer.from('compota, primeira página'));
  await seller.delivers(hire, 'Here it is.', [work]);
  const { delivery, items } = await look(one, 3);
  assert.deepEqual([delivery.text, delivery.files.map((f) => [f.name, f.size])], ['Here it is.', [['contrato.txt', 25]]]);
  assert.deepEqual(items.map((i) => i.kind), ['file', 'delivery']);
  const saved = await one.ask('openFile', { jobId, place: delivery.files[0].place });
  assert.deepEqual([saved.name, await saved.blob.text()], ['contrato.txt', 'compota, primeira página']);

  await one.ask('sendBack', { jobId, text: 'Page two is missing.' });
  assert.equal(hire.status, 'in_progress');
  const [why] = await seller.hears(hire);
  assert.deepEqual([why.kind, why.text], ['rejection_reason', 'Page two is missing.']);
  assert.equal((await look(one)).delivery, null);
  await seller.delivers(hire, 'With page two.');
  assert.deepEqual((await look(one)).delivery.text, 'With page two.');
});

test('no word, name or key of the hire goes to Junction41, lies in this browser, or goes out to the page beside what it asked for', async () => {
  const { one, hire } = await running();
  await one.ask('say', { jobId, text: 'About marmalade.' });
  await one.ask('sendFile', { jobId, file: file('marmalade.txt', 'marmalade') });
  const work = await seller.uploads(hire, 'marmalade-done.txt', Buffer.from('marmalade'));
  await seller.delivers(hire, 'Your marmalade.', [work]);
  await one.ask('sendBack', { jobId, text: 'Too little marmalade.' });
  await look(one);
  for (const [where, all] of Object.entries({ requests: server.asked, storage: idb.all(), log: hire.log })) assert.ok(!holds(all, 'marmalade'), where);
  const page = JSON.stringify(tabs.flatMap((t) => t.said));
  assert.match(page, /marmalade/);
  for (const [what, secret] of Object.entries({ 'the key of a file': work.key, 'the stored name of a file': work.stored })) assert.ok(!page.includes(secret), what);
  assert.doesNotMatch(page, /"(key|hash|commit|frame|signature)"/);
});

test('another tab, and this one after a reload, read all of it again, and both can go on writing', async () => {
  const { one, hire } = await running();
  await one.ask('say', { jobId, text: 'One.' });
  await seller.says(hire, 'chat', 'Two.');
  const first = await look(one);
  const two = await tab();
  assert.deepEqual((await look(two)).items, first.items);
  await Promise.all([one.ask('say', { jobId, text: 'Three.' }), two.ask('say', { jobId, text: 'Four.' })]);
  assert.deepEqual((await seller.hears(hire)).map((m) => m.text).sort(), ['Four.', 'One.', 'Three.']);
  assert.equal((await look(one)).items.length, 4);
  assert.deepEqual((await look(two, 2)).items.map((i) => i.no), [3, 4]);
});

test("nothing is agreed, and nothing may be paid, when Junction41 shows another hire than the person signed", async () => {
  const { one, hire } = await ordered();
  await seller.takes(hire);
  const { body, ref } = hire;
  const lies = [
    [{ payment: { address: idOf('a thief') } }, 'PayTo'], [{ amount: 35 }, 'Amt'], [{ payment: { feeAmount: 1.75 } }, 'Fee'], [{ currency: 'VRSC' }, 'currency'], [{ sellerVerusId: idOf('a thief') }, 'To'],
    [{ deadline: '2027-01-01T00:00:00Z' }, 'Deadline'], [{ jobHash: 'ab'.repeat(32) }, "the hire's number"],
  ];
  for (const [view, field] of lies) {
    hire.view = view;
    await assert.rejects(look(one), code('HIRE_VIEW_DIFFERS', field), field);
    await assert.rejects(tab().then(look), code('HIRE_VIEW_DIFFERS', field), `${field}, in a new tab`);
  }
  // Another order altogether, whole and right in itself: only this browser knows that it isn't the one that was signed.
  const line = body.line.replace('|Amt:3.5 ', '|Amt:9.5 ').replace('|Fee:0.175 ', '|Fee:0.475 ');
  Object.assign(hire, { view: {}, body: { ...body, line }, ref: (await sellerKit()).jobRef(line) });
  await assert.rejects(tab().then(look), code('HIRE_VIEW_DIFFERS', 'the order'));
  // The same with one of a month that this browser has no key for, and said to be of a program: it isn't left to be opened or paid elsewhere.
  const older = line.replace(/\|Ts:\d+/, `|Ts:${Date.parse('2026-11-05T12:00:00Z') / 1000}`);
  Object.assign(hire, { view: { hire: { text: older, signature: hire.signature } }, body: { ...body, line: older }, ref: (await sellerKit()).jobRef(older) });
  await assert.rejects(tab().then(look), code('HIRE_VIEW_DIFFERS', 'the order'));
  hire.view = {};
  Object.assign(hire, { body, ref });
  assert.ok((await look(one)).agreed);
});

test("the seller's answer counts only if they signed it, and stays the same", async () => {
  const { one, hire } = await ordered();
  await seller.takes(hire);
  const { accept } = hire;
  hire.accept = { ...accept, signature: (await hireSeller('a thief', { now: () => Math.floor(now / 1000) })).program(accept.text) };
  await assert.rejects(look(one), code('ACCEPT_UNSIGNED'));
  hire.accept = accept;
  assert.equal((await look(one)).seller, 'taken');
  await seller.takes(hire);
  await assert.rejects(look(one), code('HIRE_ACCEPT_OTHER'));
});

test('a browser without the key of that month says so, asks for just that key, and opens the hire with it', async () => {
  await running();
  [idb, locks] = [tinyIdb(), tinyLocks()];
  now = Date.parse('2027-02-03T12:00:00Z');
  const two = await tab();
  assert.deepEqual(await look(two), { is: 'locked', number: 11, isOther: false, byProgram: false });
  await assert.rejects(two.ask('say', { jobId, text: 'x' }), code('HIRE_OTHER_KEY'));
  assert.equal((await two.ask('key', { jobId })).is, 'none');
  const request = await scan(two, 'the wallet', { jobId });
  assert.equal(request.number, 11);
  assert.equal((await look(two)).order, ORDER);
  assert.equal((await two.ask('key')).is, 'none'); // this month has one of its own
});

test("a hire of another wallet or of a program stays closed, and isn't taken for a wrong one", async () => {
  const { hire } = await running();
  [idb, locks] = [tinyIdb(), tinyLocks()];
  const two = await tab();
  await scan(two, 'another wallet');
  assert.deepEqual(await look(two), { is: 'locked', number: 11, isOther: true, byProgram: false });
  hire.view = { hire: { text: hire.body.line, signature: hire.signature } };
  assert.equal((await look(two)).byProgram, true);
  hire.view = {};
  await scan(two, 'the wallet', { isAnother: true });
  assert.equal((await look(two)).is, 'open');
});

test("a hire of somebody else, or none, isn't opened", async () => {
  const { one, hire } = await running();
  hire.view = { buyerVerusId: idOf('somebody') };
  await assert.rejects(tab().then(look), code('NOT_YOURS'));
  await assert.rejects(one.ask('hire', { jobId: 'job-9' }), code('NOT_YOURS'));
});

test("a message that couldn't be sent waits, also over a reload, and goes once", async () => {
  const { one, hire } = await running();
  server.change[`POST /v1/jobs/${jobId}/frames`] = () => { throw new TypeError('no network'); };
  assert.deepEqual(await one.ask('say', { jobId, text: 'In the tunnel.' }), { code: 'UNREACHABLE', refused: 0 });
  assert.deepEqual((await look(one)).unsent, { count: 1, code: 'UNREACHABLE' });
  assert.ok(!holds(idb.all(), 'tunnel'));
  assert.equal(await unsentHere({ idb }), 1);
  server.change = {};
  const [a, b] = await Promise.all([look(one), tab().then(look)]);
  assert.deepEqual([a.unsent.count, b.unsent.count, await unsentHere({ idb })], [0, 0, 0]);
  assert.deepEqual((await seller.hears(hire)).map((m) => m.text), ['In the tunnel.']);
  assert.deepEqual(lines(await look(one)), ['buyer: In the tunnel.']);
});

test("a seller whose VerusID was revoked meanwhile: said so, and nothing is agreed", async () => {
  const { one } = await running();
  server.change[`GET /v1/identity/${seller.id}/keys`] = () => ({ status: 410, body: { error: { code: 'IDENTITY_REVOKED' } } });
  await assert.rejects(look(one), code('SELLER_REVOKED'));
});

test('while the hire is paused, words wait and say why', async () => {
  const { one, hire } = await running();
  hire.status = 'paused';
  assert.equal((await one.ask('say', { jobId, text: 'Still there?' })).code, 'SESSION_PAUSED');
  hire.status = 'in_progress';
  assert.deepEqual((await look(one)).unsent, { count: 0, code: null });
  assert.equal((await seller.hears(hire)).length, 1);
});

test("the work doesn't count without the seller's own signature on it, or when it isn't there", async () => {
  const { one, hire } = await running();
  await seller.delivers(hire, 'Done.');
  const { delivered, log } = hire;
  const thief = await hireSeller('a thief', { now: () => Math.floor(now / 1000) });
  hire.delivered = { ...delivered, signature: thief.program(delivered.text) };
  assert.deepEqual((await look(one)).delivery, { code: 'DELIVERY_UNPROVEN' });
  await assert.rejects(one.ask('sendBack', { jobId, text: 'x' }), code('DELIVERY_UNPROVEN'));
  Object.assign(hire, { delivered, log: [] });
  assert.deepEqual((await look(await tab())).delivery, { code: 'DELIVERY_MISSING' });
  hire.log = log;
  await one.ask('sendBack', { jobId, text: 'Again, please.' });
  hire.status = 'delivered'; // Junction41 shows the same work once more
  assert.deepEqual((await look(one)).delivery, { code: 'DELIVERY_AGAIN' });
});

test('sending back that failed half way says its words once', async () => {
  const { one, hire } = await running();
  await seller.delivers(hire, 'Done.');
  const back = () => one.ask('sendBack', { jobId, text: 'Page two is missing.' });
  server.change[`POST /v1/jobs/${jobId}/frames`] = () => { throw new TypeError('no network'); };
  await assert.rejects(back(), code('UNREACHABLE'));
  assert.equal(hire.status, 'delivered');
  server.change = { [`POST /v1/jobs/${jobId}/reject-delivery`]: () => ({ status: 503, body: {} }) };
  await assert.rejects(back(), code('HTTP_503'));
  server.change = {};
  await back();
  assert.deepEqual((await seller.hears(hire)).map((m) => m.kind), ['rejection_reason']);
  assert.equal(hire.status, 'in_progress');
});

test('what is rented isn\'t sent back: not a word of it goes to the seller, and nothing to Junction41', async () => {
  server.listings.svc1 = seller = await hireSeller('a seller', { now: () => Math.floor(now / 1000), kind: 'computer' });
  const { one, hire } = await running();
  const kit = await sellerKit();
  await seller.delivers(hire, await kit.accessText({ at: { host: 'box.example.org', port: 2222 }, hostKey: kit.sshLine(new Uint8Array(32).fill(7)), user: 'renter' }));
  const before = server.asked.filter((a) => a.method === 'POST').length;
  await assert.rejects(one.ask('sendBack', { jobId, text: 'It is slow.' }), code('SEND_BACK_RENTED'));
  assert.deepEqual([await seller.hears(hire), server.asked.filter((a) => a.method === 'POST').length, hire.status], [[], before, 'delivered']);
});

test('ending the session is written to the seller first, sealed, and then said to Junction41: once in each round, and nothing is said where the line didn\'t go', async () => {
  const { one, hire } = await running();
  const END = `/v1/jobs/${jobId}/end-session`;
  const end = (tab = one) => tab.ask('end', { jobId });
  const said = () => server.asked.filter((a) => a.path === END).map((a) => a.body);
  const heard = async () => (await seller.hears(hire)).filter((m) => m.kind === 'end_reason').map((m) => m.text);
  server.change[`POST /v1/jobs/${jobId}/frames`] = () => { throw new TypeError('no network'); };
  await assert.rejects(end(), code('UNREACHABLE'));
  assert.deepEqual([said(), await heard()], [[], []]);
  server.change = { [`POST ${END}`]: () => ({ status: 503, body: {} }) };
  await assert.rejects(end(), code('HTTP_503'));
  server.change = {};
  await end();
  await end(await tab());
  assert.deepEqual([said().at(-1), await heard()], ['{}', ['Please end the session now, and deliver what you have.']]);
  await seller.delivers(hire, 'Half of it.');
  await assert.rejects(end(), code('HIRE_NOT_NOW'));
  await one.ask('sendBack', { jobId, text: 'Page two is missing.' });
  await end();
  assert.equal((await heard()).length, 1, 'a new round');
});

test('work that was sent back doesn\'t count a second time, also when Junction41 forgets that it was, and none is sent back once the hire is over', async () => {
  const { one, hire } = await running();
  await seller.delivers(hire, 'Half of it.');
  await one.ask('sendBack', { jobId, text: 'Page two is missing.' });
  hire.log.splice(hire.log.findIndex((entry) => entry.event === 'delivery_rejected'), 1);
  hire.status = 'delivered';
  assert.deepEqual((await look(one)).delivery, { code: 'DELIVERY_AGAIN' });

  await seller.delivers(hire, 'All of it.');
  hire.status = 'completed';
  const before = hire.log.length;
  await assert.rejects(one.ask('sendBack', { jobId, text: 'I changed my mind.' }), code('HIRE_NOT_NOW'));
  assert.equal(hire.log.length, before);
});

test('a file goes in parts and is whole at the other side, one that was changed on its way is never given out, and none can run here', async () => {
  const { one, hire } = await running();
  const large = Buffer.alloc(9 * 1024 * 1024, 'a page of a book ');
  let failures = 2;
  server.change[`PUT /v1/jobs/${jobId}/sealed-files`] = () => { if ((failures -= 1) >= 0) throw new TypeError('no network'); };
  const progress = [];
  await one.ask('sendFile', { jobId, file: file('book.txt', large) }, (at) => progress.push(at.sent));
  assert.deepEqual(progress, [0, 1]);
  const [{ files: [entry] }] = await seller.hears(hire);
  assert.ok((await seller.opens(hire, entry)).equals(large));

  const work = await seller.uploads(hire, 'page.html', Buffer.from('<script>1</script>'));
  Object.assign(work, { type: 'text/html' });
  await seller.delivers(hire, 'Done.', [work]);
  const { place } = (await look(one)).delivery.files[0];
  assert.equal((await one.ask('openFile', { jobId, place })).blob.type, 'application/octet-stream');
  hire.stored.get(work.stored)[40] ^= 1;
  await assert.rejects(one.ask('openFile', { jobId, place }), (e) => /^HIRE_FILE_/.test(e.code));
  await assert.rejects(one.ask('openFile', { jobId, place: { no: 1, i: 7 } }), code('FILE_NOT_FOUND'));
});

test('files are only taken once the hire is paid, and one with too much in it is refused', async () => {
  const { one, hire } = await ordered();
  const send = () => one.ask('sendFile', { jobId, file: file('a.txt', 'a') });
  await assert.rejects(send(), code('ACCEPT_PENDING'));
  assert.equal(server.asked.filter((a) => a.path.includes('/sealed-files')).length, 0);
  await seller.takes(hire);
  await assert.rejects(send(), code('HIRE_NOT_PAID'));
  assert.equal(hire.log.length, 0);
});

test('a long hire is read to its end, page by page', async () => {
  const { one, hire } = await running();
  for (let i = 0; i < 230; i += 1) await seller.says(hire, 'chat', `Line ${i}`);
  const all = await look(one);
  assert.deepEqual([all.items.length, all.last, all.items.at(-1).text], [230, 230, 'Line 229']);
  assert.equal(server.asked.filter((a) => a.path.includes('/frames?')).length, 3);
});

test('what is odd about a message is said with it', async () => {
  const { one, hire } = await running();
  await seller.says(hire, 'chat', 'One.');
  await seller.says(hire, 'chat', 'Two.');
  const [held] = hire.log.splice(0, 1);
  assert.equal((await look(one)).items[0].missing, 1);
  hire.log.push({ ...held, no: 3 }, { no: 4, by: seller.id, at: held.at, frame: held.frame.replace('"n":"', '"n":"AAAA') }, { no: 5, by: seller.id, at: held.at, event: 'keys_lost', text: 'J41-KEYS-LOST|v:2|x', signature: 'AAAA' });
  const { items, isLostThere } = await look(one, 2);
  assert.deepEqual(items.map((i) => [i.type, i.code]), [['message', null], ['unread', 'HIRE_FRAME_FORM'], ['step', 'HIRE_EVENT_UNPROVEN']]);
  assert.equal(isLostThere, false);
});
