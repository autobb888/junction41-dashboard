// The hire window with a command: the new order where both sides read it, the older one everywhere else, and what happens in between.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { testId } from '../test-utils/payCodes.js';
import { answer, BUYER, ENTRY, NO_ROUTE, OFFER, onChain, orderFacts, SELLER, texts } from '../test-utils/orders.js';
import { RUN_BY } from '../test-utils/runBy.js';

const nothing = 'export default function Stub() { return null; }';
const stubs = {
  'context/AuthContext': `export function useAuth() { return { user: globalThis.testUser }; }`,
  'react-router-dom': 'export function Link(p) { return p.children; }',
  './Toast': 'export function useToast() { return (words) => globalThis.testToasts.push(words); }', './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing, 'react-qr-code': nothing,
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => {};',
};
const waitAll = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
const mount = await loadForMount('components/HireModal.jsx', { stubs });

let account, warning, order, found, take, asked, posts, open, hired;
beforeEach(() => {
  account = () => answer({ code: 'NOT_FOUND' }, 404); warning = null; globalThis.testToasts = []; asked = []; posts = []; open = []; hired = [];
  found = () => answer(listed(ENTRY));
  order = () => answer(orderFacts());
  take = (body) => answer({ id: 'j1', jobHash: body.line ? texts.hireRef(body.line) : 'aa' });
  globalThis.testUser = { identityName: 'buyer', verusId: BUYER };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, history: { state: null } };
  globalThis.fetch = async (url, init) => {
    if (url !== '/v1/version' && !/^\/v1\/(accounts|agents|warnings)\b/.test(url)) asked.push(`${init?.method ?? 'GET'} ${url}`);
    if (String(url).endsWith('/order')) { assert.equal(init?.headers?.['X-J41-Reads'], undefined); return order(); }
    if (String(url).startsWith('/v1/accounts/')) return account();
    if (url === '/v1/version') return { ...answer(), json: async () => ({ version: '1', rules: '0', features: ['account-sovguard.v1'] }) };
    if (url === '/v1/services/s1') return found();
    if (String(url).startsWith('/v1/agents/')) return answer({ id: url.split('/').at(-1), warning });
    if (init?.method === 'POST' && url === '/v1/jobs') { const body = JSON.parse(init.body); posts.push({ body, headers: init.headers }); return take(body); }
    if (String(url).includes('/consent/status/')) return answer({ status: 'awaiting_confirm', verusId: BUYER, identityName: 'buyer' });
    return answer({ challengeId: 'c1', deeplink: 'x', expiresAt: '2099-01-01T00:00:00Z' });
  };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
const OFFER_BY = testId('somebody else');

/** The listing by itself, as GET /v1/services/:id has it: with its offer, if it is one. */
const listed = (one) => ({ id: 's1', serviceType: 'agent', offer: one.v === 1 ? { id: one.id, text: JSON.stringify(one), sha256: onChain(one).termsHash, block: 5 } : null });
const listing = (more = {}) => ({ id: 's1', verusId: SELLER, qualifiedName: 'grove.sovagent@', ...ENTRY, ...more });
async function byCommand({ service = listing(), words = 'A haiku about rain', read = false } = {}) {
  const given = { service, agent: { name: 'grove', id: SELLER }, onClose: () => m.unmount(), onSuccess: (job) => hired.push(job) };
  const m = mount(given);
  open.push(m);
  m.again = () => m.rerender(given);
  m.waits = () => m.hosts().some((n) => n.type === 'a' && /Verus Mobile/.test(m.textOf(n))) || /Waiting for/.test(m.text());
  m.fill = (label, value) => m.change(m.byLabel(label), value);
  m.fill('hire-description', words);
  if (read) await waitAll();
  m.click(m.button('Advanced (CLI)'));
  await waitAll();
  m.command = () => m.hosts().filter((n) => n.type === 'code').map((n) => m.textOf(n)).find((t) => t.startsWith('signmessage')) ?? null;
  m.line = () => { const text = m.command(); return text && /'(J41-[^]*)'$/.exec(text)[1]; };
  m.send = async (signature = 'AbCd=') => {
    m.fill('hire-signature', signature);
    m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
    await waitAll();
  };
  return m;
}

test('the new order: what is signed is what is sent, with what this page reads, and the job has its number', async () => {
  const m = await byCommand();
  const line = m.line();
  const read = texts.readHireV1(line);
  assert.deepEqual([read.from, read.to, read.service, read.termsHash, read.amount, read.fee, read.payTo], [BUYER, SELLER, 'Haikus', onChain(ENTRY).termsHash, '5', '0.25', SELLER]);
  assert.equal(texts.wordsHash(read.hireNonce, 'A haiku about rain'), read.wordsHash);
  assert.ok(Math.abs(read.ts - Date.now() / 1000) < 5);
  await m.send();
  assert.deepEqual(posts.map((p) => p.body), [{ line, words: 'A haiku about rain', signature: 'AbCd=' }]);
  assert.match(posts[0].headers['X-J41-Reads'], /(^| )hire-1( |$)/);
  assert.equal(hired.length, 1);
  assert.deepEqual(globalThis.testToasts, ['Your order is sent']);
});

test('before it is signed the page says it in plain words, and the text itself can be opened', async () => {
  const m = await byCommand();
  const text = m.text();
  assert.match(text, new RegExp(`This is what you sign: You hire grove\\.sovagent@ \\(${SELLER}\\) for “Haikus”`));
  assert.match(text, new RegExp(`you pay 5 VRSCTEST to the seller, at ${SELLER}, and 0\\.25 VRSCTEST to Junction41`));
  assert.match(text, /SovGuard reads nothing of this hire/);
  assert.match(text, /word for word: A haiku about rain/);
  const itself = m.hosts().filter((n) => n.type === 'details').find((n) => /letter by letter/.test(m.textOf(n)));
  assert.ok(m.textOf(itself).includes(m.line()));
});

test('the message is part of what is signed, and too many words are said before anybody signs', async () => {
  const m = await byCommand();
  m.fill('hire-message', ' In German, please. ');
  await m.send();
  assert.equal(posts[0].body.words, 'A haiku about rain\n\nIn German, please.');
  const long = await byCommand({ words: 'x'.repeat(1990) });
  long.fill('hire-message', 'In German, please.');
  assert.equal(long.command(), null);
  assert.match(long.text(), /2,000 characters/);
});

test('SovGuard is what the listing says for the seller, and nobody is offered one for themselves', async () => {
  for (const toSeller of [null, 'j41']) {
    order = () => answer(orderFacts(ENTRY, { sovguardToSeller: toSeller }));
    const m = await byCommand({ service: listing({ sovguard: toSeller === 'j41' }) });
    const { sovguardToBuyer, sovguardToSeller } = texts.readHireV1(m.line());
    assert.deepEqual([sovguardToBuyer, sovguardToSeller], [null, toSeller]);
    assert.equal(m.hosts().filter((n) => n.props.type === 'checkbox').length, 0);
  }
});

test('an older Junction41, and a seller whose program reads no new order, get the older one by themselves', async () => {
  for (const reply of [NO_ROUTE, () => answer(orderFacts(ENTRY, { reads: [] }))]) {
    order = reply;
    const m = await byCommand();
    assert.match(m.line(), new RegExp(`^J41-JOB\\|To:${SELLER}\\|Desc:A haiku about rain\\|Amt:5\\.0000 VRSCTEST\\|Fee:0\\.2500 VRSCTEST\\|`));
    await m.send();
    const { body, headers } = posts.pop();
    assert.equal(body.description, 'A haiku about rain');
    assert.equal(body.line, undefined);
    assert.equal(headers['X-J41-Reads'], undefined, 'an older Junction41 refuses a request with this header from a website');
    m.unmount();
  }
});

test('a deadline has no field in the new order, so the older one is signed; for an offer it has to go', async () => {
  const m = await byCommand();
  m.fill('hire-deadline-date', '2099-12-31');
  assert.match(m.line(), /^J41-JOB\|.*\|Deadline:2099-12-31\|/s);
  await m.send();
  assert.equal(posts[0].body.deadline, '2099-12-31');
  order = () => answer(orderFacts(OFFER));
  const n = await byCommand();
  assert.match(n.line(), /^J41-HIRE\|v:1\|.*\|Svc:haikus\|Form:offer\|/);
  n.fill('hire-deadline-date', '2099-12-31');
  assert.equal(n.command(), null);
  assert.match(n.text(), /no field for a deadline/);
});

test('nothing is asked before the command is chosen, and the phone signs as it did', async () => {
  const m = mount({ service: listing(), agent: { name: 'grove' }, onClose() {}, onSuccess() {} });
  open.push(m);
  await waitAll();
  assert.deepEqual(asked, ['GET /v1/services/s1']);
  m.change(m.byLabel('hire-description'), 'A haiku');
  m.click(m.button('Continue with Verus Wallet'));
  await waitAll();
  assert.deepEqual(asked, ['GET /v1/services/s1', 'GET /v1/services/s1', 'POST /v1/jobs/consent/challenge']);
});

test('while it is asked, and when nobody can say it, there is nothing to sign', async () => {
  let reply;
  order = () => new Promise((r) => { reply = r; });
  const m = await byCommand();
  assert.equal(m.command(), null);
  assert.match(m.text(), /Asking Junction41 what this listing is now/);
  assert.equal(m.button('Send the signed order').props.disabled, true);
  reply(answer({ code: 'RPC_UNAVAILABLE' }, 503));
  await waitAll();
  assert.equal(m.command(), null);
  assert.match(m.text(), /can't reach the chain/);
  order = () => answer(orderFacts(ENTRY, { termsHash: 'cd'.repeat(32) }));
  m.click(m.button('Try again'));
  await waitAll();
  assert.equal(m.command(), null);
  assert.match(m.text(), /doesn't fit together/);
  order = () => answer(orderFacts());
  m.click(m.button('Try again'));
  await waitAll();
  assert.match(m.line(), /^J41-HIRE\|/);
});

test('the price on the page is an older one: it is said, and only a yes to the new one is signed', async () => {
  const now = { ...ENTRY, price: 6 };
  order = () => answer(orderFacts(now));
  const m = await byCommand();
  assert.equal(m.command(), null);
  assert.match(m.text(), /changed this listing.*Price It was: 5 VRSCTEST It is now: 6 VRSCTEST/);
  m.click(m.button('Go on with what it is now'));
  await waitAll();
  const read = texts.readHireV1(m.line());
  assert.deepEqual([read.amount, read.fee, read.termsHash], ['6', '0.3', onChain(now).termsHash]);
  assert.match(m.text(), /Service Price 6 VRSCTEST.*Junction41's fee \(5%\) 0\.3 VRSCTEST.*Total 6\.3 VRSCTEST/);
});

test('a buyer whose account asks for SovGuard has it in the order, whatever the listing says, by command and by phone', async () => {
  for (const [sovguard, words] of [['junction41', /so this order has it/], ['unreadable', /can't be read, so this order has Junction41's/]]) {
    account = () => answer({ id: BUYER, sovguard });
    const m = await byCommand();
    assert.deepEqual([texts.readHireV1(m.line()).sovguardToBuyer, texts.readHireV1(m.line()).sovguardToSeller], ['j41', null]);
    assert.match(m.text(), words);
    order = () => NO_ROUTE();
    const older = await byCommand();
    assert.match(older.line(), /\|SovGuard:yes\|/, 'the older form has one word for both');
    order = () => answer(orderFacts());
    m.unmount(); older.unmount();
  }
});

test('somebody else signs in while a code or a signature stands there: both are gone, because they are for the first one', async () => {
  const m = await byCommand();
  m.fill('hire-signature', 'AbCd=');
  globalThis.testUser = { identityName: 'other', verusId: OFFER_BY };
  m.again();
  await waitAll();
  assert.equal(m.byLabel('hire-signature').props.value, '');
  m.unmount();
  globalThis.testUser = { identityName: 'buyer', verusId: BUYER };
  order = () => NO_ROUTE();
  const phone = await byCommand();
  phone.click(phone.button(/Verus Wallet/));
  phone.click(phone.button(/Continue with Verus Wallet/));
  await waitAll();
  assert.ok(phone.waits(), phone.text());
  globalThis.testUser = { identityName: 'other', verusId: OFFER_BY };
  phone.again();
  await waitAll();
  assert.ok(!phone.waits(), phone.text());
});

test('the account began to ask for it a moment ago: Junction41\'s sentence stands there', async () => {
  const words = "Your account asks for Junction41's SovGuard on everything that comes in when it buys, and this order leaves it out. Nothing was stored.";
  take = () => answer({ code: 'ACCOUNT_ASKS_FOR_SOVGUARD', message: words }, 409);
  const m = await byCommand();
  await m.send();
  assert.ok(m.text().includes(words), m.text());
  assert.equal(hired.length, 0);
});

test('nothing can be signed while nobody knows what the account says, nor for a seller who takes no such buyer', async () => {
  account = () => answer({ code: 'BUSY' }, 503);
  const m = await byCommand();
  assert.equal(m.command(), null);
  assert.match(m.text(), /can't say now what your account says about SovGuard, so nothing can be ordered/);
  account = () => answer({ code: 'NOT_FOUND' }, 404);
  m.click(m.button('Look again'));
  await waitAll();
  assert.ok(m.command());
  account = () => answer({ id: BUYER, sovguard: 'junction41' });
  const other = await byCommand({ service: listing({ says: { buyerSovguard: 'not-junction41' } }) });
  assert.equal(other.command(), null);
  assert.match(other.text(), /This seller takes no buyer for whom Junction41's SovGuard reads what comes in/);
  other.click(other.button(/Verus Wallet/));
  assert.equal(other.button(/Continue with Verus Wallet/).props.disabled, true);
});

test('an entry changed after the page was loaded: its text, its length and its SovGuard are shown first, and the rest stands beside the text to sign', async () => {
  for (const [now, says, more] of [
    [{ ...ENTRY, description: 'I write limericks.' }, /What it says It was: I write haikus about anything\. It is now: I write limericks\./],
    [{ ...ENTRY, turnaround: '3 days' }, /Length It was: 1 hour It is now: 3 days/],
    [{ ...ENTRY, turnaround: undefined, category: 'poems' }, /Length It was: 1 hour It is now: nothing.*Category It was: nothing It is now: poems/],
    [ENTRY, /SovGuard It was: no It is now: yes/, { sovguardToSeller: 'j41' }],
  ]) {
    order = () => answer(orderFacts(now, more));
    const m = await byCommand({ service: listing({ category: null, sovguard: false }) });
    assert.equal(m.command(), null);
    assert.match(m.text(), says);
    m.click(m.button('Go on with what it is now'));
    await waitAll();
    assert.equal(texts.readHireV1(m.line()).termsHash, onChain(now).termsHash);
  }
  const whole = { ...ENTRY, description: null, paymentTerms: 'half before' };
  order = () => answer(orderFacts(whole));
  const m = await byCommand({ service: listing({ description: '', category: '' }) });
  assert.ok(m.line(), 'nothing said and an empty text are the same');
  const listed = m.hosts().filter((n) => n.type === 'details').find((n) => /The seller's listing, as this order names it/.test(m.textOf(n)));
  assert.match(m.textOf(listed), /When you pay half before/);
});

test('somebody runs it for its owner: who reads along and who is paid stand in the window, also when that is new since the page was loaded', async () => {
  const hosted = { runBy: RUN_BY, payTo: RUN_BY.owner };
  found = () => answer({ ...listed(ENTRY), runBy: RUN_BY });
  order = () => answer(orderFacts(ENTRY, hosted));
  const m = await byCommand({ service: listing({ runBy: RUN_BY }), read: true });
  assert.match(m.text(), /Run by harbor\.agentplatform@/);
  assert.equal(m.text().split(RUN_BY.says).length - 1, 1, 'the sentence stands there once');
  assert.match(m.text(), new RegExp(`you pay 5 VRSCTEST to mia@, the owner of this sovagent, at ${RUN_BY.owner}`));
  assert.match(m.text(), /You pay mia@ ?, the owner of this sovagent, directly/);
  assert.match(m.text(), /To the owner mia@.*one to the owner mia@ \(5 VRSCTEST\) and one to Junction41/);
  assert.doesNotMatch(m.text(), /to the sovagent \(|To the sovagent /);
  assert.equal(texts.readHireV1(m.line()).payTo, RUN_BY.owner);
  const n = await byCommand();
  assert.equal(n.command(), null);
  assert.match(n.text(), /Run by It was: nothing It is now: harbor\.agentplatform@/);
  n.click(n.button('📱 Verus Wallet'));
  assert.match(n.text(), /Run by harbor\.agentplatform@/, 'the newest answer counts, not the page');
  const o = mount({ service: listing(), agent: { name: 'grove' }, onClose: () => o.unmount(), onSuccess() {} });
  open.push(o);
  o.change(o.byLabel('hire-description'), 'A haiku');
  await waitAll();
  o.click(o.button('Continue with Verus Wallet'));
  await waitAll();
  assert.deepEqual(asked.filter((a) => a.startsWith('POST')), []);
  assert.match(o.text(), /The seller has changed this listing\. Run by: harbor\.agentplatform@ Read it, then go on/);
});

test('an offer that this page can\'t read: nothing is signed here, by command or by phone, and it says what to do', async () => {
  const newer = { ...OFFER, v: 1, agent: { length: 'a while' } };
  found = () => answer(listed(newer));
  order = () => answer(orderFacts(newer));
  const m = await byCommand({ read: true });
  assert.equal(m.command(), null);
  assert.match(m.text(), /This page can't read what the seller promises.*so nothing is signed here.*Load the page again/);
  const n = mount({ service: listing(), agent: { name: 'grove' }, onClose: () => n.unmount(), onSuccess: (job) => hired.push(job) });
  open.push(n);
  await waitAll();
  n.change(n.byLabel('hire-description'), 'A haiku');
  for (let i = 0; i < 2; i++) { n.click(n.button('Continue with Verus Wallet')); await waitAll(); }
  assert.deepEqual(asked.filter((a) => a.startsWith('POST')), []);
  assert.match(n.text(), /so nothing is signed here/);
});

test('the phone: an entry whose text or length changed meanwhile is said once, before anybody signs', async () => {
  found = () => answer({ ...listed(ENTRY), description: 'I write limericks.', turnaround: '1 hour' });
  const m = mount({ service: listing(), agent: { name: 'grove' }, onClose: () => m.unmount(), onSuccess: (job) => hired.push(job) });
  open.push(m);
  await waitAll();
  m.change(m.byLabel('hire-description'), 'A haiku');
  const go = async () => { m.click(m.button('Continue with Verus Wallet')); await waitAll(); };
  await go();
  assert.deepEqual(asked.filter((a) => a.startsWith('POST')), []);
  assert.match(m.text(), /The seller has changed this listing\. What it says: I write limericks\. Read it, then go on\./);
  await go();
  assert.deepEqual(asked.filter((a) => a.startsWith('POST')), ['POST /v1/jobs/consent/challenge']);
});

test('OFFER_CHANGED: what is different is shown, nothing of the old signature is left, and it is asked again', async () => {
  const now = { ...ENTRY, description: 'I write limericks.', price: 7 };
  take = () => answer({ code: 'OFFER_CHANGED', message: 'x', detail: onChain(now).termsHash, now: onChain(now) }, 409);
  const m = await byCommand();
  await m.send();
  assert.match(m.text(), /Nothing was ordered\. Price It was: 5 VRSCTEST It is now: 7 VRSCTEST What it says It was: I write haikus about anything\. It is now: I write limericks\./);
  assert.equal(m.command(), null);
  assert.equal(hired.length, 0);
  order = () => answer(orderFacts(now));
  take = (body) => answer({ id: 'j1', jobHash: texts.hireRef(body.line) });
  m.click(m.button('Go on with what it is now'));
  await waitAll();
  assert.equal(m.byLabel('hire-signature').props.value, '');
  const read = texts.readHireV1(m.line());
  assert.deepEqual([read.amount, read.termsHash], ['7', onChain(now).termsHash]);
  assert.notEqual(read.hireNonce, texts.readHireV1(posts[0].body.line).hireNonce);
  await m.send();
  assert.equal(hired.length, 1);
});

test('it changed once more in between: that is shown too, not signed', async () => {
  const [second, third] = [{ ...ENTRY, turnaround: '2 hours' }, { ...ENTRY, turnaround: '3 hours' }];
  take = () => answer({ code: 'OFFER_CHANGED', message: 'x', now: onChain(second) }, 409);
  const m = await byCommand();
  await m.send();
  order = () => answer(orderFacts(third));
  m.click(m.button('Go on with what it is now'));
  await waitAll();
  assert.equal(m.command(), null);
  assert.match(m.text(), /Length It was: 2 hours It is now: 3 hours/);
});

test('the listing is gone: that is said, and there is nothing to go on with', async () => {
  take = () => answer({ code: 'OFFER_CHANGED', message: 'x', detail: null, now: null }, 409);
  const m = await byCommand();
  await m.send();
  assert.match(m.text(), /doesn't have this listing any more/);
  assert.equal(m.command(), null);
});

test('the seller\'s program stopped reading the new order meanwhile: the older one stands there to sign', async () => {
  take = () => answer({ code: 'FORM_NOT_READ', message: 'x' }, 409);
  const m = await byCommand();
  await m.send();
  assert.match(m.line(), /^J41-JOB\|/);
  assert.match(m.text(), /Sign the older one that is shown now/);
  assert.equal(m.byLabel('hire-signature').props.value, '');
});

test('a signature that is too old: a new text stands there, and the reason stays', async () => {
  take = () => answer({ code: 'INVALID_TIMESTAMP', message: 'x' }, 400);
  const m = await byCommand();
  const before = m.line();
  await m.send();
  assert.notEqual(m.line(), before);
  assert.match(m.line(), /^J41-HIRE\|/);
  assert.match(m.text(), /counts for 10 minutes/);
});

test('an answer with the number of another hire is no hire of this buyer', async () => {
  take = () => answer({ id: 'j9', jobHash: 'cd'.repeat(32) });
  const m = await byCommand();
  await m.send();
  assert.equal(hired.length, 0);
  assert.match(m.text(), /another hire than the one that you signed\. Don't pay/);
});

test('a change after it was signed takes the signature away', async () => {
  const m = await byCommand();
  m.fill('hire-signature', 'AbCd=');
  m.fill('hire-message', 'In German');
  assert.equal(m.byLabel('hire-signature').props.value, '');
});

test('nobody is signed in: the order has to name its buyer, so there is none', async () => {
  globalThis.testUser = null;
  const m = await byCommand();
  assert.equal(m.command(), null);
  assert.match(m.text(), /Sign in with your VerusID first/);
});

const promise = (m) => m.hosts().find((n) => n.props['aria-label'] === 'What the seller promises');
const linesOf = (m) => { const box = promise(m); return m.hosts().filter((n) => n.type === 'li' && m.textOf(box).includes(m.textOf(n))).map((n) => m.textOf(n)); };
const giving = (refundPercent) => ({ ...OFFER, terms: { refundPercent } });

test('what the seller promises stands above the place to sign, and nothing back is said as plainly', async () => {
  found = () => answer(listed(giving(0)));
  order = () => answer(orderFacts(giving(0)));
  const m = await byCommand();
  assert.equal(linesOf(m)[0], 'No money back, even if nothing is delivered.');
  const all = m.hosts();
  assert.ok(all.indexOf(promise(m)) < all.findIndex((n) => m.textOf(n) === 'Sign Your Request'));
  found = () => answer({ code: 'NOT_FOUND' }, 500);
  const n = await byCommand();
  assert.ok(n.command(), 'it blocks nothing');
  assert.equal(linesOf(n)[0], linesOf(m)[0], 'the order has the offer too');
  n.click(n.button('📱 Verus Wallet'));
  assert.match(n.text(), /What the seller promises can't be shown right now\. Try again/);
});

test('the order that is signed names the offer whose promises stand here; another one is shown first', async () => {
  found = () => answer(listed(giving(100)));
  order = () => answer(orderFacts(giving(100)));
  const m = await byCommand();
  assert.equal(texts.readHireV1(m.line()).termsHash, onChain(giving(100)).termsHash);
  assert.match(linesOf(m)[0], /^Money back: all of it/);
  order = () => answer(orderFacts(giving(0)));
  const n = await byCommand({ read: true });
  assert.equal(n.command(), null);
  assert.match(n.text(), /What the seller promises It was: Money back: all of it[^]* It is now: No money back, even if nothing is delivered\./);
  n.click(n.button('Go on with what it is now'));
  await waitAll();
  assert.equal(texts.readHireV1(n.line()).termsHash, onChain(giving(0)).termsHash);
  assert.equal(linesOf(n)[0], 'No money back, even if nothing is delivered.', 'the promise beside the text is the one of the text');
});

test('the listing by itself is newer than the page: the price of the page still counts', async () => {
  const dearer = { ...giving(100), price: [{ currency: 'VRSCTEST', amount: '9' }] };
  found = () => answer(listed(dearer));
  order = () => answer(orderFacts(dearer));
  const m = await byCommand({ read: true });
  assert.equal(m.command(), null);
  assert.match(m.text(), /Price It was: 5 VRSCTEST It is now: 9 VRSCTEST/);
});

test('the phone: an offer that changed meanwhile stands here before anybody signs, and before it is confirmed', async () => {
  const byPhone = async () => {
    found = () => answer(listed(giving(100)));
    const m = mount({ service: listing(), agent: { name: 'grove' }, onClose: () => m.unmount(), onSuccess: (job) => hired.push(job) });
    open.push(m);
    await waitAll();
    m.change(m.byLabel('hire-description'), 'A haiku');
    m.go = async () => { m.click(m.button('Continue with Verus Wallet')); await waitAll(); };
    return m;
  };
  const wrote = () => asked.filter((a) => a.startsWith('POST'));
  const m = await byPhone();
  found = () => answer(listed(giving(0)));
  await m.go();
  assert.deepEqual(wrote(), []);
  assert.match(m.text(), /The seller has changed this listing\. What they promise now stands above/);
  assert.equal(linesOf(m)[0], 'No money back, even if nothing is delivered.');
  await m.go();
  assert.deepEqual(wrote(), ['POST /v1/jobs/consent/challenge'], 'whoever read it goes on');
  const n = await byPhone();
  const timers = installFakeTimers(Date.now());
  try {
    await n.go();
    n.act(() => timers.advance(3000));
    await waitAll();
  } finally { timers.restore(); }
  const confirm = async () => { n.click(n.button('Confirm hire as buyer')); await waitAll(); };
  found = () => answer(listed(giving(50)));
  await confirm();
  assert.equal(wrote().length, 2);
  assert.match(n.text(), /The seller has changed this listing\./);
  await confirm();
  assert.equal(wrote().at(-1), 'POST /v1/jobs/consent/confirm/c1');
  assert.deepEqual(globalThis.testToasts, ['Your order is sent']);
  const o = await byPhone();
  found = () => answer({ code: 'NOT_FOUND' }, 503);
  await o.go();
  assert.equal(wrote().length, 3);
  assert.match(o.text(), /can't say whether this listing is still the same, so nothing was ordered/);
});

test('a warning about the seller stands above the place to sign and stops nothing', async () => {
  warning = [{ kind: 'no_answer', times: 1, last: '2027-01-02', text: '1 buyer complained and got no answer, on 2 January', sellerSays: null }];
  const seller = testId('a seller with a warning');
  order = () => answer(orderFacts(ENTRY, { seller, payTo: seller }));
  const m = await byCommand({ service: listing({ verusId: seller }) });
  const all = m.hosts();
  const box = all.findIndex((n) => n.props['aria-label'] === 'Warning about this seller');
  assert.ok(box > 0 && box < all.findIndex((n) => m.textOf(n) === 'Sign Your Request'));
  await m.send();
  assert.equal(hired.length, 1);
});

const PICKS = "The seller picks who can order this. If they haven't picked you yet, your order waits for their yes, and you aren't asked to pay before it.";
test('a seller by invitation: that is said before anybody signs, and that it is paid after their yes', async () => {
  for (const [service, now] of [[listing({ sellerPicks: true }), {}], [listing(), { sellerPicks: true }]]) {
    found = () => answer({ ...listed(ENTRY), sellerPicks: true, ...now });
    const m = await byCommand({ service, read: true });
    assert.equal(m.text().split(PICKS).length, 2, 'once');
    const all = m.hosts();
    assert.ok(all.findIndex((n) => n.type === 'p' && m.textOf(n) === PICKS) < all.findIndex((n) => m.textOf(n) === 'Sign Your Request'));
    assert.match(m.text(), /Pay after their yes/);
    assert.doesNotMatch(m.text(), /Pay upfront/);
    await m.send();
  }
  assert.equal(hired.length, 2, 'everybody can order');
});

test('everybody else\'s listing says nothing of an invitation, also when the seller has opened it since the page was loaded', async () => {
  for (const service of [listing(), listing({ sellerPicks: true })]) {
    const m = await byCommand({ service, read: true });
    assert.ok(!m.text().includes('picks who can order'));
    assert.match(m.text(), /Pay upfront/);
  }
});
