// The hire window with a command: the new order where both sides read it, the older one everywhere else, and what happens in between.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { answer, BUYER, ENTRY, NO_ROUTE, OFFER, onChain, orderFacts, SELLER, texts } from '../test-utils/orders.js';

const nothing = 'export default function Stub() { return null; }';
const stubs = {
  'context/AuthContext': `export function useAuth() { return { user: globalThis.testUser }; }`,
  './Toast': 'export function useToast() { return () => {}; }', './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing, 'react-qr-code': nothing,
  'sovdata/saleWorker.js': 'export const browserProblem = () => null; export const startSaleWorker = () => {};',
};
const waitAll = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
const mount = await loadForMount('components/HireModal.jsx', { stubs });

let order, take, asked, posts, open, hired;
beforeEach(() => {
  asked = []; posts = []; open = []; hired = [];
  order = () => answer(orderFacts());
  take = (body) => answer({ id: 'j1', jobHash: body.line ? texts.hireRef(body.line) : 'aa' });
  globalThis.testUser = { identityName: 'buyer', verusId: BUYER };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, history: { state: null } };
  globalThis.fetch = async (url, init) => {
    asked.push(`${init?.method ?? 'GET'} ${url}`);
    if (String(url).endsWith('/order')) { assert.equal(init?.headers?.['X-J41-Reads'], undefined); return order(); }
    if (init?.method === 'POST' && url === '/v1/jobs') { const body = JSON.parse(init.body); posts.push({ body, headers: init.headers }); return take(body); }
    return answer({ challengeId: 'c1', deeplink: 'x', expiresAt: '2099-01-01T00:00:00Z' });
  };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));

const listing = (more = {}) => ({ id: 's1', verusId: SELLER, ...ENTRY, ...more });
async function byCommand({ service = listing(), words = 'A haiku about rain' } = {}) {
  const m = mount({ service, agent: { name: 'grove', id: SELLER }, onClose: () => m.unmount(), onSuccess: (job) => hired.push(job) });
  open.push(m);
  m.fill = (label, value) => m.change(m.byLabel(label), value);
  m.fill('hire-description', words);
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
});

test('before it is signed the page says it in plain words, and the text itself can be opened', async () => {
  const m = await byCommand();
  const text = m.text();
  assert.match(text, new RegExp(`This is what you sign: You hire grove@ \\(${SELLER}\\) for “Haikus”`));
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

test('SovGuard is said for each side: the seller\'s is what the listing says, the buyer\'s is off until it is switched on', async () => {
  for (const toSeller of [null, 'j41']) {
    order = () => answer(orderFacts(ENTRY, { sovguardToSeller: toSeller }));
    const m = await byCommand({ service: listing({ sovguard: toSeller === 'j41' }) });
    const sides = () => { const { sovguardToBuyer, sovguardToSeller } = texts.readHireV1(m.line()); return [sovguardToBuyer, sovguardToSeller]; };
    assert.deepEqual(sides(), [null, toSeller]);
    assert.equal(m.byLabel('SovGuard for what you get').props.disabled, undefined);
    m.byLabel('SovGuard for what you get').props.onChange({ target: { checked: true } });
    assert.deepEqual(sides(), ['j41', toSeller]);
    assert.match(m.text(), toSeller ? /It checks what you send to the sovagent as well/ : /It doesn't check what you send to the sovagent/);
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
  assert.deepEqual(asked, []);
  m.change(m.byLabel('hire-description'), 'A haiku');
  m.click(m.button('Continue with Verus Wallet'));
  await waitAll();
  assert.deepEqual(asked, ['POST /v1/jobs/consent/challenge']);
});

test('while it is asked, and when nobody can say it, there is nothing to sign', async () => {
  let reply;
  order = () => new Promise((r) => { reply = r; });
  const m = await byCommand();
  assert.equal(m.command(), null);
  assert.match(m.text(), /Asking Junction41 what this listing is now/);
  assert.equal(m.button('Submit Job Request').props.disabled, true);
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
  assert.match(m.text(), /Service Price 6 VRSCTEST.*Platform Fee \(5%\) 0\.3 VRSCTEST.*Total 6\.3 VRSCTEST/);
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
