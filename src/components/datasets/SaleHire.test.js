// The hire window of a dataset after its price: a key from the phone's wallet, then the hire that the phone approves. Driven
// as a person does it. The server and the wallet are made up: a sale number is used once, and an approval counts once.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FOUR_KINDS, kindOfDataset } from '../../test-utils/datasetKinds.js';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { loadModule } from '../../test-utils/loadModule.js';
import { skillForSale } from '../../test-utils/skills.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { RUN_BY } from '../../test-utils/runBy.js';
import { datasetListing } from '../../utils/listing.js';
import { idHex, recallKey } from '../../utils/saleKey.js';

const { questionHash, saleAmount, saleTerms } = await loadModule('sovdata/shared/index.ts');
const sha256 = (b) => new Uint8Array(createHash('sha256').update(b).digest());
const GOLDENS = JSON.parse(readFileSync(new URL('../../test-fixtures/dataset-terms-goldens.json', import.meta.url), 'utf8'));

const nothing = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, requireAuth() {}, refreshUser() { globalThis.__asksWho += 1; } }; }',
  './Toast': 'export function useToast() { return (text) => globalThis.__toasts.push(text); }',
  '../Toast': 'export function useToast() { return (text) => globalThis.__toasts.push(text); }',
  './AuthenticityCard': nothing, './AuthenticityRulesLine': nothing, '../AuthenticityCard': nothing, '../AuthenticityRulesLine': nothing,
  'sovdata/saleWorker.js': 'export const browserProblem = () => globalThis.__lacks; export const startSaleWorker = () => globalThis.__worker;',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
};
const load = await loadForMount('components/HireModal.jsx', { stubs: STUBS });

const price = (amount, currency = 'VRSCTEST') => ({ currency, amount });
const orchard = (over = {}) => kindOfDataset('orchard-2026', {
  title: 'Orchard 2026', rows: 48000, pricing: price('0.001'), wholePrice: price('4'),
  fields: [{ name: 'color', type: 'enum', values: ['red', 'green'] }, { name: 'variety', type: 'string' }, { name: 'weight_g', type: 'number' }], ...over,
});
const fourth = (over) => orchard({ edition: { number: 4, date: '2026-12-16', sha256: 'ef'.repeat(32), rowsRoot: 'cd'.repeat(32) }, ...over });
const reply = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, clone() { return this; } });
const refuse = (status, code, message) => () => reply(status, { error: { code, message } });
const lost = () => { throw new TypeError('network'); };
const hangs = () => new Promise(() => {});

const IDS = ['i9LGrcmXCKe6YeyQNEZ3WqMLxBonfswMjV', 'i6QQkMsmUXyU9R8PxrczHXP18AQkzvDzDJ', 'iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq'];
const link = (what) => `i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/${what}`;
/** The address the wallet makes for a sale number: the same each time. */
const addressOf = (sale) => `${sale}`.padStart(86, 'a');

let sent; // what came to the server, but for reads of the dataset and polls: ['POST /v1/…', body]
let polls; // which requests were asked after
let server;
let open;
let timers;
let late; // the long timeouts
let visible;
const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
beforeEach(() => {
  sent = []; polls = []; open = []; late = new Set(); visible = new Set();
  Object.assign(globalThis, {
    __user: { verusId: 'iBuyer', identityName: 'mia' }, __lacks: null, __toasts: [], __asksWho: 0,
    sessionStorage: fakeStorage(), localStorage: fakeStorage(),
    document: {
      visibilityState: 'visible', body: { style: {} },
      addEventListener(type, fn) { if (type === 'visibilitychange') visible.add(fn); }, removeEventListener(type, fn) { visible.delete(fn); },
    },
    window: { location: { origin: 'http://x', href: 'http://x/sovagent/iSeller', pathname: '/sovagent/iSeller' }, history: { state: { key: 'k1' } }, addEventListener() {}, removeEventListener() {} },
    __worker: {
      load: async () => ({ loadMs: 1 }), stop() {}, newOneTimeKey: async () => ({ addressHex: 'ab'.repeat(43), ivkHex: 'one-time' }),
      openAnswer: async () => ({ addressHex: addressOf(server.asked.sale), ivkHex: `key of ${server.asked.sale}`, requestIdHex: idHex(server.asked.id), wrapped: true }),
    },
  });
  server = {
    sold: orchard(), priced: (data) => reply(200, { data }), sale: 1000, asked: null, keyAnswered: false, hires: 0,
    challenge: null, status: { status: 'pending' }, confirm: null, job: null,
  };
  globalThis.setTimeout = (fn, ms, ...rest) => {
    if (!(ms >= 1000)) return real.setTimeout(fn, ms, ...rest);
    const timer = { at: Date.now() + ms, fn };
    late.add(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => { if (!late.delete(timer)) real.clearTimeout(timer); };
  globalThis.fetch = async (url, init = {}) => {
    const { signal } = init;
    const answer = respond(String(url), init.method ?? 'GET', init.body && JSON.parse(init.body));
    return signal ? Promise.race([answer, new Promise((_, no) => { signal.addEventListener('abort', () => no(signal.reason)); })]) : answer;
  };
  timers = installFakeTimers(1_734_000_000_000);
});
afterEach(() => {
  open.forEach((m) => m.mounted && m.unmount());
  timers.restore();
  Object.assign(globalThis, real);
  for (const name of ['sessionStorage', 'localStorage']) delete globalThis[name];
});

const jobOf = (id, sale) => ({ id, status: 'requested', sale: { sale, stage: 'hired' } });
async function respond(url, method, body) {
  const is = (pattern) => new RegExp(`^${pattern}$`).exec(`${method} ${url}`);
  let at;
  if (is(`GET /v1/${server.sold.kind === 'package' ? 'skills' : 'datasets'}/iSeller/[\\w-]+`)) return typeof server.sold === 'object' ? reply(200, { data: server.sold }) : server.sold();
  if ((at = is('GET /v1/datasets/sales/iSeller/\\d+/keyreq/(\\w+)'))) {
    if (server.keyreq) return server.keyreq();
    return reply(200, { data: { status: server.keyAnswered ? 'answered' : 'pending', lastError: null, answer: server.keyAnswered ? { epk: 'e', objectdata: 'd' } : null } });
  }
  if ((at = is('GET /v1/jobs/consent/status/(.*)'))) { polls.push(at[1]); return typeof server.status === 'object' ? reply(200, { data: server.status }) : server.status(); }
  if ((at = is('GET /v1/jobs/(.*)'))) return server.job ? server.job(at[1]) : reply(200, { data: jobOf(at[1], server.sale) });
  if ((at = is('GET /v1/services/([\\w-]+)'))) return server.listing?.() ?? reply(200, { data: { id: at[1], serviceType: 'dataset', offer: null } });
  if (is('GET /v1/agents/iSeller')) return reply(200, { data: { id: 'iSeller', warning: null } });
  if (is('GET /v1/accounts/[\\w-]+')) return server.account?.() ?? reply(404, { error: { code: 'NOT_FOUND' } });
  if (is('GET /v1/version')) return reply(200, { version: '1', rules: '0', features: ['account-sovguard.v1'] });
  sent.push([`${method} ${url}`, body]);
  if ((at = is('POST /v1/datasets/iSeller/([\\w-]+)/price'))) {
    const { edition, ...question } = body;
    const whole = question.buy === 'whole';
    return server.priced({
      edition, editionSha256: 'ab'.repeat(32), buy: question.buy, rows: whole ? server.sold.rows ?? 48000 : 214, bytes: 62464, price: whole ? '4' : '0.001', amount: whole ? '4' : '0.214',
      fee: whole ? '0.2' : '0.0107', currency: 'VRSCTEST', questionHash: questionHash(at[1], edition, question, { sha256 }),
    });
  }
  if (is('POST /v1/datasets/sales') && server.numbered) return server.numbered();
  if (is('POST /v1/datasets/sales')) { server.sale += 1; return reply(200, { data: { seller: 'iSeller', sale: server.sale } }); }
  if ((at = is('POST /v1/datasets/sales/iSeller/(\\d+)/keyreq'))) {
    if (server.keyed) return server.keyed();
    server.asked = { sale: Number(at[1]), id: IDS[(server.keys = (server.keys ?? -1) + 1) % 3] };
    server.keyAnswered = false;
    return reply(200, { challengeId: server.asked.id, deeplink: link(`key-${at[1]}`), expectedSigner: globalThis.__user.verusId });
  }
  if (is('POST /v1/jobs/consent/challenge')) {
    if (server.challenge) return server.challenge();
    server.hires += 1;
    return reply(200, { data: { challengeId: `hire-${server.hires}`, deeplink: link(`hire-${server.hires}`), expiresAt: new Date(Date.now() + 600_000).toISOString() } });
  }
  if (is('POST /v1/jobs/consent/confirm/.*')) return server.confirm ? server.confirm() : reply(201, { data: jobOf('job-1', server.sale) });
  return assert.fail(`not asked for: ${method} ${url}`);
}

const newTab = () => { globalThis.sessionStorage = fakeStorage(); };
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => globalThis.setImmediate(r)); };
async function hireWindow(dataset = server.sold, props = {}, options) {
  server.sold = dataset;
  const done = [];
  const m = load({ service: datasetListing(dataset), agent: { name: 'grove', id: 'iSeller' }, onClose: () => { done.push('closed'); m.unmount(); }, onSuccess: (job) => done.push(job), ...props }, options);
  open.push(m);
  await settle();
  m.done = done;
  m.fill = (label, value) => m.change(m.byLabel(label), value);
  m.press = async (label) => { m.click(m.button(label)); await settle(); };
  m.pass = async (seconds) => {
    m.act(() => timers.advance(seconds * 1000));
    for (const timer of [...late]) if (timer.at <= Date.now()) { late.delete(timer); timer.fn(); }
    await settle();
  };
  m.says = () => m.text().replace(/\s+/g, ' ').replace(/ (?=[:,.])/g, '');
  m.offers = (text) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).includes(text));
  m.problems = () => m.hosts().filter((n) => n.props.role === 'alert').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim()).join(' | ');
  m.qr = () => m.find((n) => n.props['data-qr'])?.props['data-qr'] ?? null;
  m.pick = (label) => m.act(() => m.byLabel(label).props.onChange({ target: { checked: true, value: m.byLabel(label).props.value } }));
  return m;
}
/** The browser drops the tab while the wallet is in front, and loads it again. */
async function reload(m, props) { if (m.mounted) m.unmount(); return hireWindow(server.sold, props); }

const CHECK = 'Check the price';
const FIND = 'Text to find in the rows (optional)';
const KEY = 'Get your key';
const GO = 'Continue with your wallet';
const CONFIRM = 'Confirm the hire';
const READY = /Your key is ready\./;
// Each takes the window one step further.
const steps = {
  priced: (m) => m.press(CHECK),
  asked: (m) => m.press(KEY),
  keyed: (m) => { server.keyAnswered = true; return m.pass(2.5); },
  drawn: (m) => m.press(GO),
  approved: (m) => { server.status = { status: 'awaiting_confirm', verusId: 'iBuyer', identityName: 'mia' }; return m.pass(2.5); },
};
async function until(step, m) {
  m ??= await hireWindow();
  for (const [name, go] of Object.entries(steps)) {
    await go(m);
    if (name === step) return m;
  }
  return assert.fail(step);
}
const posted = (path) => sent.filter(([what]) => what === `POST ${path}`).map(([, body]) => body);
const challenges = () => posted('/v1/jobs/consent/challenge');
const confirms = () => sent.filter(([what]) => what.includes('/consent/confirm/')).map(([what]) => what.split('/').at(-1));
const numbers = () => posted('/v1/datasets/sales').length;
const keptNames = () => Object.keys(sessionStorage).filter((name) => name.startsWith('j41-sale-key:')).map((name) => name.slice(13)).sort();

// ── In order ────────────────────────────────────────────────────────────────
test('no key before a price, no hire before a key; then the phone, the confirmation, and the job', async () => {
  const m = await hireWindow();
  assert.deepEqual([m.offers(KEY), m.offers(GO)], [false, false]);
  await steps.priced(m);
  assert.deepEqual([m.offers(KEY), m.offers(GO), m.qr()], [true, false, null]);
  assert.match(m.says(), /Total: 0\.2247 VRSCTEST.*You pay once the seller has your data ready: first the fee, then the seller\. You open the data with the same phone wallet you buy it with\..*1\. Get your key/);
  await steps.asked(m);
  assert.equal(m.qr(), link('key-1001'));
  assert.equal(m.hosts().find((n) => n.type === 'a' && n.props.target !== '_blank').props.href, link('key-1001'), 'on the phone itself it is a link');
  assert.match(m.says(), /open the wallet profile that holds mia@, on testnet/);
  assert.match(m.says(), /Your wallet needs a Z seed\. A testnet profile imported with 24 words has one\./);
  assert.match(m.says(), /Enable experimental deeplinks/);
  assert.equal(m.offers(GO), false);
  await steps.keyed(m);
  assert.match(m.says(), /Your key is ready\..*Your wallet shows the order, and you approve it there\. Then you confirm it here\./);
  assert.equal(m.qr(), null);
  assert.deepEqual([m.offers(KEY), m.offers(GO)], [false, true]);
  assert.equal(challenges().length, 0, 'nothing is asked by itself');
  await steps.drawn(m);
  assert.equal(m.qr(), link('hire-1'));
  assert.ok(!('sovguardEnabled' in challenges()[0]), 'the account asks for nothing');
  assert.match(m.says(), /First open the wallet profile that holds mia@, on testnet\. Then choose mia@ under “Sign With”\./);
  assert.doesNotMatch(m.says(), /approve button stays off|Z seed/, 'that is so for the key, not for the hire');
  assert.match(m.says(), /Waiting for your phone\..*Amount: 0\.214 VRSCTEST Dataset: orchard-2026 Edition: 3 Rows: 214 Price: 0\.001 per row/);
  await steps.approved(m);
  assert.deepEqual([m.qr(), m.problems()], [null, '']);
  assert.deepEqual([m.offers(GO), m.offers(CONFIRM), confirms()], [false, true, []]);
  await m.press(CONFIRM);
  assert.deepEqual(confirms(), ['hire-1']);
  assert.deepEqual(m.done, [jobOf('job-1', 1001), 'closed']);
  assert.deepEqual(keptNames(), ['iBuyer/iSeller/1001'], 'only the key, which opens the data later');
  assert.equal(globalThis.__toasts.length, 1);
  assert.doesNotMatch(globalThis.__toasts[0], /already/);
});

test('a buyer whose own account asks for SovGuard gets it by phone too', async () => {
  server.account = () => reply(200, { data: { id: 'iBuyer', sovguard: 'unreadable' } });
  const m = await hireWindow();
  await steps.priced(m);
  await steps.asked(m);
  await steps.keyed(m);
  assert.match(m.says(), /can't be read, so this order has Junction41's/);
  await steps.drawn(m);
  assert.equal(challenges().at(-1).sovguardEnabled, true);
});

test('a skill is bought as a whole dataset is, and every word says that it is a skill', async () => {
  const m = await hireWindow(skillForSale({ wholePrice: price('4'), edition: { number: 2, date: '2026-12-01', sha256: 'ab'.repeat(32), rowsRoot: null } }));
  assert.match(m.says(), /^Buy a skill.*Tide tables Skill: tides .*tides\.zip, .*Edition 2/);
  await steps.priced(m);
  assert.match(m.says(), /Your wallet makes a key for this one purchase\. The skill opens with it\./);
  for (const step of ['asked', 'keyed', 'drawn']) {
    assert.doesNotMatch(m.says(), /\bdata(set)?\b/i, step);
    await steps[step](m);
  }
  assert.match(m.says(), /The skill, 61\.0 KB: 4 VRSCTEST, plus 0\.2 fee.*found the skill wrong\..*You pay once the seller has your skill ready.*You open the skill with the same phone wallet/);
  assert.match(m.says(), /Amount: 4 VRSCTEST Skill: tides Edition: 2 Buy: this edition Price: 4/);
  assert.doesNotMatch(m.says(), /\bdata(set)?\b|\brows?\b/i);
  assert.match(m.says(), /Junction41 can read this order, but not the skill/, 'and who can read it');
  const { datasetTerms, description } = challenges()[0];
  assert.deepEqual([datasetTerms.dataset, datasetTerms.buy, datasetTerms.edition], ['tides', 'whole', 2]);
  assert.equal(description, 'Deliver the skill named in this order.', 'which the phone shows');
  await steps.approved(m);
  await m.press(CONFIRM);
  assert.deepEqual(confirms(), ['hire-1'], 'it was read again as a skill before each press');
  assert.match(globalThis.__toasts[0], /once your skill is ready/);
});

test('from a sovagent that somebody runs for its owner, the window says that the rest goes to the owner', async () => {
  server.listing = () => reply(200, { data: { id: 's-data', serviceType: 'dataset', offer: null, runBy: RUN_BY } });
  const m = await hireWindow();
  await steps.priced(m);
  assert.match(m.says(), /The fee goes to Junction41, the rest to the owner mia@\..*first the fee, then the owner mia@\./);
  assert.doesNotMatch(m.says(), /the rest to the seller|then the seller/);
});

test('the window says nothing of a session or a deadline, and promises nothing of its own, at any step', async () => {
  const m = await hireWindow();
  for (const go of Object.values(steps)) {
    await go(m);
    const readers = m.textOf(m.find((n) => n.type === 'details' && n.props['data-readers'])).replace(/\s+/g, ' ').replace(/ (?=[:,.])/g, '').trim();
    assert.ok(m.says().includes(readers) && readers.length > 100);
    // Who can read it says "encrypted" once, and that Junction41 has the key. What the seller promises has words of its own.
    assert.doesNotMatch(m.says().replace(readers, '').replace(/What the seller promises.*nobody decides\. \(Junction41's rule\)/, ''), /Session length|Deadline|up to|Payment Breakdown|Job Description|encrypt|\bseal|\bsafe|private|\bagent\b/i);
  }
});

test('what the seller promises stands above the approval; one that changed meanwhile is read first, at both steps', async () => {
  const offer = (refundPercent) => {
    const text = JSON.stringify({ v: 1, id: 'orchard', name: 'Orchard', status: 'active', data: { catalog: 'ab'.repeat(32) }, terms: { refundPercent } });
    return () => reply(200, { data: { id: 's-data', serviceType: 'dataset', offer: { id: 'orchard', text, sha256: createHash('sha256').update(text).digest('hex'), block: 4 } } });
  };
  const nothingBack = /What the seller promises No money back, even if nothing is delivered\./;
  const other = /The seller has changed this listing\. What they promise now stands above\. Read it, then go on\./;
  server.listing = offer(100);
  const m = await until('keyed');
  assert.match(m.says(), /What the seller promises Money back: all of it/);
  server.listing = offer(0);
  await m.press(GO);
  assert.equal(challenges().length, 0);
  assert.match(m.says(), other);
  assert.match(m.says(), nothingBack);
  await m.press(GO);
  assert.equal(challenges().length, 1, 'whoever read it goes on');
  server.listing = offer(50);
  await steps.approved(m);
  await m.press('Confirm the hire');
  assert.deepEqual(confirms(), []);
  assert.match(m.says(), other);
  await m.press('Confirm the hire');
  assert.deepEqual(confirms(), ['hire-1']);
});

test('a browser that cannot open the data says so before the form, and no price can be asked', async () => {
  globalThis.__lacks = 'no-wasm';
  const m = await hireWindow();
  assert.match(m.says(), /This browser has WebAssembly switched off.*Use another browser\./);
  assert.deepEqual([m.offers(CHECK), m.offers('Add a condition')], [false, false]);
});

// ── What is sent ────────────────────────────────────────────────────────────
test('the terms have the shape of the shared vectors, with the digits of the price answer, for rows, everything and a file', async () => {
  for (const name of ['every operator and type, with q, sort and limit', 'every row', 'the whole dataset', 'a file', 'an amount that loses its point']) {
    const v = GOLDENS.v2.find((one) => one.name === name);
    const { sale, sealTo, rows, price: each, edition, editionSha256, ...asked } = v.input;
    const whole = asked.buy === 'whole';
    const dataset = { ...orchard(), ...GOLDENS.records[v.record], edition: { number: edition, date: '2026-12-01', sha256: editionSha256, rowsRoot: 'cd'.repeat(32) }, pricing: whole ? null : price(each, 'vrsctest'), wholePrice: whole ? price(each, 'vrsctest') : null };
    server.sale = sale - 1;
    server.priced = (data) => reply(200, { data: { ...data, editionSha256, rows: rows ?? 0, price: each, amount: v.amount, fee: '0.1' } });
    globalThis.__worker.openAnswer = async () => ({ addressHex: sealTo, ivkHex: 'key', requestIdHex: idHex(server.asked.id), wrapped: true });
    const m = await hireWindow(dataset);
    if (asked.where?.length) {
      for (const [i, { field, op, value }] of asked.where.entries()) {
        const of = (what) => `${what} condition ${i + 1}`;
        const { type } = dataset.fields.find((f) => f.name === field);
        await m.press('Add a condition');
        m.fill(of('Column for'), field);
        if (type !== 'boolean') m.fill(of('Comparison for'), op);
        if (type === 'enum' && op === 'in') for (const one of value) m.act(() => m.byLabel(`${one} for condition ${i + 1}`).props.onChange({ target: { checked: true } }));
        else m.fill(of('Value for'), Array.isArray(value) ? value.join('\n') : String(value));
      }
      m.fill(FIND, asked.q);
      m.fill('Order (optional)', asked.sort.field);
      m.fill('Direction', asked.sort.dir);
      m.fill('At most this many rows (optional)', String(asked.limit));
    }
    sent = [];
    await until('drawn', m);
    const [body] = challenges();
    const { datasetTerms, ...rest } = body;
    assert.deepEqual(datasetTerms, JSON.parse(v.canonical), name);
    assert.equal(saleTerms(datasetTerms, dataset, { sha256 }).hash, v.hash, name);
    assert.deepEqual(rest, { sellerVerusId: 'iSeller', serviceId: 's-data', description: rest.description, amount: saleAmount(datasetTerms), currency: 'VRSCTEST', protocol: 'genreq' });
    assert.equal(rest.amount, v.amount, 'the digits, as text');
    assert.doesNotMatch(rest.description, /orchard|rows?\b|file|red|150/i, 'true for each kind, and it tells nobody what was asked');
    assert.ok(rest.description.length > 10);
    m.unmount();
    newTab();
  }
});

// ── What a change takes away ────────────────────────────────────────────────
test('the question, the dataset, the price: each change takes the drawn hire away, and only another key is a new key', async () => {
  const other = orchard({ datasetId: 'pears', title: 'Pears' });
  const changes = {
    'the question': (m) => m.fill(FIND, 'ripe'),
    everything: (m) => m.pick('Everything'),
    'the dataset': (m) => { server.sold = other; m.fill('Dataset', 'pears'); },
  };
  for (const step of ['drawn', 'approved']) {
    for (const [what, change] of Object.entries(changes)) {
      newTab();
      server.status = { status: 'pending' };
      sent = [];
      const m = await hireWindow(orchard(), { datasets: [orchard(), other] });
      await until(step, m);
      change(m);
      await settle();
      assert.deepEqual([m.qr(), m.offers(GO), m.offers(CONFIRM), m.offers(KEY)], [null, false, false, false], `${step}: ${what}`);
      server.status = { status: 'awaiting_confirm' };
      await m.pass(10);
      assert.equal(m.offers(CONFIRM), false, 'an approval of what was there before is no approval of this');
      await steps.priced(m);
      assert.match(m.says(), READY, 'the key stays');
      assert.deepEqual([m.offers(GO), m.offers(CONFIRM), m.qr()], [true, false, null]);
      assert.equal(numbers(), 1);
      server.status = { status: 'pending' };
      await steps.drawn(m);
      assert.deepEqual([m.qr(), challenges().length], [link(`hire-${server.hires}`), 2]);
      m.unmount();
    }
  }
});

test('another identity signs in while a hire is drawn: no key and no hire of the one before', async () => {
  const m = await until('drawn');
  globalThis.__user = { verusId: 'iZoe', identityName: 'zoe' };
  m.rerender({ ...m.props });
  await settle();
  assert.deepEqual([m.qr(), m.offers(GO), m.offers(KEY)], [null, false, true]);
  await steps.asked(m);
  assert.equal(numbers(), 2);
});

test('the same order once more, while its request still counts, is the same request: nobody has to approve twice', async () => {
  const m = await until('approved');
  m.fill(FIND, 'ripe');
  m.fill(FIND, '');
  await steps.priced(m);
  assert.deepEqual([m.offers(CONFIRM), challenges().length], [true, 1]);
});

test('an answer that comes for what is not on the screen any more changes nothing', async () => {
  let answer;
  server.challenge = () => new Promise((r) => { answer = () => r(reply(200, { data: { challengeId: 'old', deeplink: link('old'), expiresAt: new Date(Date.now() + 600_000).toISOString() } })); });
  const m = await until('keyed');
  await m.press(GO);
  m.fill(FIND, 'ripe');
  answer();
  await settle();
  await steps.priced(m);
  assert.deepEqual([m.qr(), m.offers(GO)], [null, true]);
  await m.press(GO);
  m.fill(FIND, 'green');
  await steps.priced(m);
  answer();
  await settle();
  assert.deepEqual([m.qr(), m.offers(GO)], [null, true], 'also when there is another order already');

  server.challenge = () => new Promise((r) => { answer = () => r(refuse(409, 'DATASET_PRICE_CHANGED', 'The price changed.')()); });
  await m.press(GO);
  m.fill(FIND, 'red');
  await steps.priced(m);
  answer();
  await settle();
  assert.deepEqual([m.problems(), m.offers(GO)], ['', true], 'a refusal of the order before says nothing of this one');

  server.challenge = null;
  server.sold = () => new Promise((r) => { answer = () => r(reply(200, { data: orchard() })); });
  await m.press(GO);
  m.fill(FIND, 'gala');
  sent = [];
  answer();
  await settle();
  assert.deepEqual(challenges(), [], 'nothing is asked for an order that is gone');
});

test('a status that comes late, for the hire before, does not approve the one on the screen', async () => {
  const m = await until('drawn');
  const late = [];
  server.status = () => new Promise((r) => { late.push(r); });
  await m.pass(2.5);
  m.fill(FIND, 'ripe');
  await steps.priced(m);
  late.forEach((r) => r(reply(200, { data: { status: 'awaiting_confirm', verusId: 'iBuyer' } })));
  await settle();
  assert.deepEqual([m.offers(GO), m.offers(CONFIRM)], [true, false]);

  await m.press(GO);
  late.length = 0;
  await m.pass(2.5);
  await m.pass(2.5);
  m.fill(FIND, 'gala');
  await steps.priced(m);
  const before = [...late];
  await m.press(GO);
  before.forEach((r) => r(reply(500, {})));
  await settle();
  assert.equal(m.qr(), link('hire-3'));
  assert.equal(m.problems(), '', 'nor does it say that this one gets no answer');
});

test('signed out while the hire is on its way: its answer leaves nothing in the tab', async () => {
  for (const answered of [lost, refuse(409, 'DATASET_PRICE_CHANGED', 'x')]) {
    newTab();
    server.status = { status: 'pending' };
    globalThis.__user = { verusId: 'iBuyer', identityName: 'mia' };
    const m = await until('approved', await hireWindow(orchard()));
    let answer;
    server.confirm = () => new Promise((r, no) => { answer = () => { try { r(answered()); } catch (e) { no(e); } }; });
    await m.press(CONFIRM);
    globalThis.__user = null;
    newTab(); // signing out empties it
    m.rerender({ ...m.props });
    answer();
    await settle();
    assert.deepEqual(keptNames(), []);
    m.unmount();
  }
});

test('approved, and used up in another tab: the window does not wait for the phone for ever', async () => {
  const m = await until('drawn');
  server.status = { status: 'completed', jobId: null };
  await m.pass(2.5);
  assert.notEqual(m.qr(), null, 'perhaps it is about to be written');
  await m.pass(12);
  assert.match(m.problems(), /nothing is bought twice/);
  assert.equal(m.offers(GO), true);
});

test('two looks that both find the job go to it once, and after × its answer goes nowhere', async () => {
  const went = [];
  let m = await hireWindow(orchard(), { onSuccess: (job) => went.push(job), onClose() {} });
  await until('approved', m);
  server.confirm = lost;
  const late = [];
  server.status = () => new Promise((r) => { late.push(r); });
  await m.press(CONFIRM);
  await m.pass(2.5);
  assert.equal(late.length, 2);
  late.forEach((r) => r(reply(200, { data: { status: 'completed', jobId: 'job-7' } })));
  await settle();
  assert.equal(went.length, 1);

  newTab();
  server.status = { status: 'pending' };
  m = await until('approved', await hireWindow(orchard()));
  let answer;
  server.confirm = () => new Promise((r) => { answer = () => r(reply(201, { data: jobOf('job-8', server.sale) })); });
  await m.press(CONFIRM);
  m.click(m.byLabel('Close'));
  answer();
  await settle();
  assert.deepEqual(m.done, ['closed']);
});

test('while the order is on its way to the seller, Escape does not close the window, and the job is found', async () => {
  const keys = [];
  const { addEventListener } = globalThis.document;
  globalThis.document.addEventListener = (type, fn) => (type === 'keydown' ? keys.push(fn) : addEventListener(type, fn));
  const went = [];
  const m = await until('approved', await hireWindow(orchard(), { onSuccess: (job) => went.push(job.id) }));
  let answer;
  server.confirm = () => new Promise((r) => { answer = () => r(reply(201, { data: jobOf('job-8', server.sale) })); });
  await m.press(CONFIRM);
  globalThis.document.addEventListener = addEventListener;
  m.act(() => keys.at(-1)({ key: 'Escape' }));
  assert.deepEqual([m.mounted, m.done], [true, []]);
  answer();
  await settle();
  assert.deepEqual(went, ['job-8']);
});

test('while the phone has the order, or its yes waits for the one on this page, only × ends it: it is taken back, and the next one closes', async () => {
  for (const step of ['drawn', 'approved']) {
    newTab();
    server.status = { status: 'pending' };
    const keys = [];
    const { addEventListener } = globalThis.document;
    globalThis.document.addEventListener = (type, fn) => (type === 'keydown' ? keys.push(fn) : addEventListener(type, fn));
    const m = await until(step);
    const backdrop = m.hosts()[0];
    m.act(() => { backdrop.props.onMouseDown({ target: backdrop.props, currentTarget: backdrop.props }); backdrop.props.onClick({ target: backdrop.props, currentTarget: backdrop.props }); });
    m.act(() => keys.at(-1)({ key: 'Escape' }));
    assert.ok(m.mounted && (m.qr() || m.offers(CONFIRM)), step);
    m.click(m.byLabel('Close'));
    await settle();
    assert.deepEqual([m.mounted, m.qr(), m.offers(CONFIRM), m.offers(GO)], [true, null, false, true], step);
    assert.match(m.problems(), /The request to your phone is taken back, so nothing was ordered\./);
    await m.pass(10);
    m.click(m.byLabel('Close'));
    assert.equal(m.mounted, false);
    assert.equal((await hireWindow()).qr(), null, 'nor is it there again in a window that is opened anew');
    globalThis.document.addEventListener = addEventListener;
  }
  assert.deepEqual(confirms(), []);
});

// ── Read again before each press that counts ────────────────────────────────
for (const [step, button] of [['keyed', GO], ['approved', CONFIRM]]) {
  const count = () => challenges().length + confirms().length;
  test(`before "${button}" the dataset is read again: another edition or price, or not for sale, and nothing is sent`, async () => {
    for (const [now, words] of [
      [fourth(), /^This is Edition 4 \(Dec 16, 2026\) now\.$/],
      [fourth({ edition: { ...fourth().edition, sha256: orchard().edition.sha256 } }), /^This is Edition 4 \(Dec 16, 2026\) now\.$/],
      [orchard({ pricing: price('0.002') }), /^One row costs 0\.002 VRSCTEST now, not 0\.001 VRSCTEST\.$/],
      [orchard({ pricing: null }), /^It is not sold by the row any more\.$/],
      [orchard({ edition: { ...orchard().edition, sha256: '99'.repeat(32) } }), /changed.*price again/i],
      [orchard({ pricing: price('0.001', 'vETH') }), /priced in vETH\. Only VRSCTEST can be paid/],
      [() => reply(404, {}), /not for sale right now/],
    ]) {
      newTab();
      server.status = { status: 'pending' };
      const m = await hireWindow(orchard());
      m.fill(FIND, 'ripe');
      await until(step, m);
      const before = count();
      server.sold = now;
      await m.press(button);
      assert.equal(count(), before, String(words));
      assert.match(/vETH/.test(words) ? m.says() : m.problems(), words);
      assert.deepEqual([m.qr(), m.offers(GO), m.offers(CONFIRM), m.offers(KEY)], [null, false, false, false]);
      assert.equal(keptNames().some((name) => name.startsWith('iBuyer/order')), false);
      if (typeof now !== 'function' && now.pricing?.currency === 'VRSCTEST') {
        assert.equal(m.byLabel(FIND).props.value, 'ripe', 'the question stays');
        server.priced = (data) => reply(200, { data: { ...data, editionSha256: now.edition.sha256, price: now.pricing.amount } });
        await steps.priced(m);
        assert.match(m.says(), READY);
      }
      server.priced = (data) => reply(200, { data });
      m.unmount();
    }
  });
  test(`before "${button}" the dataset cannot be read: nothing is sent, and the same button tries again`, async () => {
    const m = await until(step);
    const before = count();
    server.sold = () => reply(500, {});
    await m.press(button);
    assert.equal(count(), before);
    assert.match(m.problems(), /could not check/i);
    server.sold = orchard();
    await m.press(button);
    assert.equal(count(), before + 1);
  });
}

test('the listing was written anew meanwhile: the dataset is taken as it is now, and the next hire goes to the new one', async () => {
  const m = await until('keyed');
  server.sold = { ...orchard(), serviceId: 's-new' };
  await m.press(GO);
  assert.equal(challenges().length, 0);
  assert.match(m.problems(), /^The seller has changed this dataset\. Check the price again\.$/);
  await steps.priced(m);
  await steps.drawn(m);
  assert.equal(challenges()[0].serviceId, 's-new');
});

test('the same price written another way is the same price', async () => {
  const m = await until('keyed');
  server.sold = orchard({ pricing: price('0.0010') });
  await m.press(GO);
  assert.equal(m.qr(), link('hire-1'));
});

test('only the price of what is bought counts: everything may cost more now while you buy rows', async () => {
  const m = await until('keyed');
  server.sold = orchard({ wholePrice: price('9') });
  await steps.drawn(m);
  assert.ok(m.qr());
});

test('a price in a currency that cannot be paid here is no price: no key, no hire, why, and a button that reads the dataset again', async () => {
  const m = await hireWindow();
  server.priced = (data) => reply(200, { data: { ...data, price: '0.0018', amount: '0.3852', currency: 'vETH' } });
  await m.press(CHECK);
  assert.deepEqual([m.offers(KEY), m.offers(GO)], [false, false]);
  assert.doesNotMatch(m.says(), /0\.3852|Total/);
  assert.match(m.problems(), /^This dataset is priced in another currency now, and only VRSCTEST can be paid on Junction41\. Load the new price; your question stays\.$/);
  server.sold = orchard({ pricing: price('0.002') });
  server.priced = (data) => reply(200, { data: { ...data, price: '0.002', amount: '0.428' } });
  await m.press('Load the new price');
  await m.press(CHECK);
  assert.match(m.says(), /214 rows, 61\.0 KB: 0\.428 VRSCTEST/);
  assert.equal(m.offers(KEY), true);
});

test('the price runs out of date while the key is made: nothing is signed at the old price', async () => {
  const m = await until('asked');
  server.sold = orchard({ pricing: price('0.002') });
  await steps.keyed(m);
  await m.press(GO);
  assert.equal(challenges().length, 0);
  assert.match(m.problems(), /One row costs 0\.002 VRSCTEST now/);
  server.priced = (data) => reply(200, { data: { ...data, price: '0.002', amount: '0.428', fee: '0.0214' } });
  await steps.priced(m);
  await steps.drawn(m);
  assert.deepEqual([challenges()[0].amount, challenges()[0].datasetTerms.price, challenges()[0].datasetTerms.sale, numbers()], ['0.428', '0.002', 1001, 1]);
});

// ── Refused ─────────────────────────────────────────────────────────────────
// code: [status, the server's words, where the window goes on, what it says]
const ASK_AGAIN = 'Ask for the price again; nothing was ordered.';
const REFUSALS = {
  VALIDATION_ERROR: [400, 'datasetTerms: color is not a field of this dataset.', 'price', /does not take your question any more/, 'Load the new edition'],
  TERMS_IN_DESCRIPTION: [400, 'The description is public.', 'price', /Ask for other rows/],
  DATASET_NOT_FOUND: [404, 'Dataset not found', 'price', /not for sale right now/],
  DATASET_NOT_PRICED: [409, 'This dataset has no price per row.', 'price', /has no price per row/, 'Load the new price'],
  DATASET_NOT_AVAILABLE: [409, 'Catalog not yet verified.', 'price', /not for sale at this moment/], // at "Confirm" the request stays: below
  DATASET_HIRE_TOO_LARGE: [409, 'One sale holds at most 100 MB, and this is more. Ask for fewer rows; nothing was ordered.', 'price', /at most 100 MB.*Ask for fewer rows/],
  DATASET_PRICE_CHANGED: [409, `The price changed. ${ASK_AGAIN}`, 'price', /The price changed\. Ask for the price again/, 'Load the new price'],
  DATASET_EDITION_CHANGED: [409, `The seller published a new edition. ${ASK_AGAIN}`, 'price', /published a new edition/, 'Load the new edition'],
  DATASET_PRICE_UNKNOWN: [409, 'The seller has not counted the rows for this question yet. Ask for the price first; nothing was ordered.', 'price', /has not counted the rows/],
  DATASET_COUNT_MISMATCH: [409, `Your order doesn't have the number of rows that the seller counted. ${ASK_AGAIN}`, 'price', /the number of rows that the seller counted/],
  DATASET_AMOUNT_MISMATCH: [400, 'This costs exactly 0.3 VRSCTEST. Hire it for that amount; nothing was ordered.', 'price', /This costs exactly 0\.3/],
  CURRENCY_NOT_ACCEPTED: [400, 'This dataset is priced in VETH.', 'price', /priced in another currency now/, 'Load the new price'],
  SALE_NUMBER_USED: [409, 'This sale number belongs to a hire you made before.', 'key', /Your key belongs to another hire you made\. Get a new one/],
  SALE_NUMBER_UNKNOWN: [400, 'You have no such sale number for this seller.', 'key', /Your key is too old for this hire\. Get a new one/],
  TOO_MANY_UNPAID_SALES: [409, 'You have 3 datasets ordered and not paid yet, so nothing was ordered now.', 'here', /You have 3 datasets ordered and not paid yet/],
  TOO_LONG_FOR_QR: [400, 'This question is too long for a QR code. Use fewer or shorter conditions.', 'here', /too long for a QR code/],
  WALLET_UPDATE_REQUIRED: [400, 'Update Verus Mobile to version 1.1 or later, then scan a new code.', 'here', /Update Verus Mobile to version 1\.1/],
  SIGNATURE_FORM_NOT_ACCEPTED: [400, 'The wallet signed in a form that no program can check.', 'here', /signed in a form/],
  ORDER_JUST_ENDED: [409, 'Your open order for this question ended just now. Hire again; nothing new was ordered.', 'here', /ended just now\. Hire again/],
  SELF_HIRE_BLOCKED: [400, 'You cannot hire yourself.', 'here', /This is your own dataset/],
  VALIDATION_ERROR_OF_THE_BODY: [400, 'Invalid job data', 'here', /^Invalid job data$/],
};
for (const [step, button] of [['keyed', GO], ['approved', CONFIRM]]) test(`each refusal after "${button}" goes back exactly as far as it has to`, async () => {
  for (const [name, [status, message, to, words, readAgain]] of Object.entries(REFUSALS)) {
    if (button === CONFIRM && name === 'DATASET_NOT_AVAILABLE') continue;
    newTab();
    Object.assign(server, { status: { status: 'pending' }, challenge: null, confirm: null });
    sent = [];
    const m = await hireWindow(orchard());
    m.fill(FIND, 'ripe');
    await until(step, m);
    const asks = challenges().length;
    server[step === 'keyed' ? 'challenge' : 'confirm'] = refuse(status, name.replace('_OF_THE_BODY', ''), message);
    await m.press(button);
    const at = `${button}: ${name}`;
    assert.match(m.problems(), words, at);
    assert.deepEqual([m.qr(), m.offers(CONFIRM)], [null, false], at);
    assert.equal(m.byLabel(FIND).props.value, 'ripe', at);
    assert.deepEqual([m.offers(CHECK), m.offers(KEY), m.offers(GO)], [to === 'price', to === 'key', to === 'here'], at);
    assert.equal(m.hosts().some((n) => n.type === 'a' && n.props.href === '/swam'), name === 'TOO_MANY_UNPAID_SALES', at);
    for (const label of ['Load the new edition', 'Load the new price']) assert.equal(m.offers(label), label === readAgain, at);

    // A reload brings nothing of it back, and from here the hire can be made.
    Object.assign(server, { status: { status: 'pending' }, challenge: null, confirm: null });
    if (to === 'price') await steps.priced(m);
    if (to === 'key') { await steps.asked(m); await steps.keyed(m); }
    assert.equal(numbers(), to === 'key' ? 2 : 1, at);
    assert.equal(m.offers(CONFIRM), false, `${at}: a used approval is never offered again`);
    await steps.drawn(m);
    assert.ok(m.qr(), at);
    assert.equal(challenges().at(-1).datasetTerms.sale, server.sale);
    assert.ok(challenges().length > asks);
    m.unmount();
  }
});

test('not for sale at this moment, said at "Confirm": the approval may still count, so the same button tries again', async () => {
  const m = await until('approved');
  server.confirm = refuse(409, 'DATASET_NOT_AVAILABLE', 'Junction41 has no record of this edition.');
  await m.press(CONFIRM);
  assert.match(m.problems(), /^This dataset is not for sale at this moment\..*try again in a few minutes\.$/);
  assert.deepEqual([m.offers(CONFIRM), m.offers(GO), m.offers(CHECK)], [true, false, false]);
  const again = await reload(m);
  assert.deepEqual([again.offers(CONFIRM), again.offers(GO)], [true, false], 'also when the page is loaded again');
  server.confirm = null;
  await again.press(CONFIRM);
  assert.deepEqual([again.done.at(-1), challenges().length, confirms()], ['closed', 1, ['hire-1', 'hire-1']]);

  newTab(); // the server had used it up
  server.status = { status: 'pending' };
  const n = await until('approved', await hireWindow(orchard()));
  server.confirm = refuse(409, 'DATASET_NOT_AVAILABLE', 'The dataset changed since this hire was signed.');
  await n.press(CONFIRM);
  server.confirm = refuse(400, 'NOT_READY', 'Challenge not awaiting confirmation');
  server.status = { status: 'completed', jobId: null };
  await n.press(CONFIRM);
  await n.pass(12);
  assert.match(n.problems(), /Approve it once more/);
  assert.deepEqual([n.offers(GO), n.offers(CONFIRM)], [true, false]);
});

test('a sale number that this buyer does not have: perhaps somebody else is signed in, so the page looks, and that one is not told of an old key', async () => {
  const m = await until('keyed');
  server.challenge = refuse(400, 'SALE_NUMBER_UNKNOWN', 'You have no such sale number for this seller.');
  await m.press(GO);
  assert.equal(globalThis.__asksWho, 1);
  assert.match(m.problems(), /Your key is too old/);
  globalThis.__user = { verusId: 'iZoe', identityName: 'zoe' };
  m.rerender({ ...m.props });
  await settle();
  assert.deepEqual([m.offers(KEY), m.problems()], [true, '']);
});

test('refused before the approval is used up: a new request, and why', async () => {
  for (const [status, code, message, words] of [
    [400, 'EXPIRED', 'Challenge expired', /approval.*10 minutes.*nothing was ordered/i],
    [403, 'CLAIM_MISMATCH', 'This hire can only be confirmed in the browser that started it.', /another tab/],
    [403, 'SIGNER_MISMATCH', 'The wallet that approved this is a different identity than you are logged in as.', /a different identity/],
    [401, 'INVALID_SIGNATURE', "The wallet's signature does not match this order. Start the hire again; nothing was ordered.", /does not match this order/],
  ]) {
    newTab();
    server.status = { status: 'pending' };
    const m = await until('approved', await hireWindow(orchard()));
    server.confirm = refuse(status, code, message);
    await m.press(CONFIRM);
    assert.match(m.problems(), words);
    assert.deepEqual([m.offers(GO), m.offers(CONFIRM)], [true, false], code);
    m.unmount();
  }
  assert.equal(globalThis.__asksWho, 0);
  newTab();
  server.status = { status: 'pending' };
  const m = await until('approved', await hireWindow(orchard()));
  server.confirm = refuse(403, 'BUYER_MISMATCH', 'You are not the buyer who started this hire.');
  await m.press(CONFIRM);
  assert.equal(globalThis.__asksWho, 1, 'somebody else signed in, perhaps in another tab');
});

// ── Nothing is lost when an answer is ───────────────────────────────────────
test('"Continue" without an answer, or while the server is not able: the same press tries again', async () => {
  for (const [challenge, words] of [
    [lost, /could not be reached/], [refuse(503, 'CHAIN_SYNCING', 'x'), /catching up with the chain/], [refuse(503, 'RPC_UNAVAILABLE', 'x'), /could not read the chain/],
    [refuse(500, 'INTERNAL_ERROR', 'Failed to create hire request'), /went wrong at Junction41\. Try again/], [() => reply(502, null), /Try again/], [refuse(429, 'RATE_LIMITED', 'x'), /Wait a minute/],
  ]) {
    newTab();
    Object.assign(server, { challenge: null });
    const m = await until('keyed', await hireWindow(orchard()));
    server.challenge = challenge;
    await m.press(GO);
    assert.match(m.problems(), words);
    assert.deepEqual([m.offers(GO), m.qr()], [true, null]);
    server.challenge = null;
    await steps.drawn(m);
    assert.ok(m.qr());
    assert.equal(m.problems(), '', 'and what was said goes');
    m.unmount();
  }
  newTab();
  const m = await until('keyed', await hireWindow(orchard()));
  server.challenge = hangs;
  await m.press(GO);
  assert.equal(m.button(GO).props['aria-disabled'], true);
  const asked = challenges().length;
  await m.press(GO);
  assert.equal(challenges().length, asked, 'one at a time');
  await m.pass(31);
  assert.match(m.problems(), /could not be reached/);
});

test('a link that is not for a wallet is not shown, and an answer without a request is never asked after', async () => {
  const m = await until('keyed');
  for (const data of [{ challengeId: 'x', deeplink: 'javascript:alert(1)', expiresAt: '2099-01-01T00:00:00Z' }, {}]) {
    server.challenge = () => reply(200, { data });
    await m.press(GO);
    assert.match(m.problems(), /not one for a Verus wallet/);
    assert.equal(m.qr(), null);
    await m.pass(10);
  }
  assert.deepEqual(polls, []);
});

test('no clear answer to "Confirm": the status says what became of it, and nobody approves twice without need', async () => {
  const unclear = { lost, 'the limit': hangs, 500: refuse(500, 'INTERNAL_ERROR', 'Confirm failed'), 502: () => reply(502, null), RPC_UNAVAILABLE: refuse(503, 'RPC_UNAVAILABLE', 'x'), ALREADY_USED: refuse(409, 'ALREADY_USED', 'Challenge already completed'), NOT_READY: refuse(400, 'NOT_READY', 'x'), RATE_LIMITED: refuse(429, 'RATE_LIMITED', 'x'), UNAUTHORIZED: refuse(401, 'UNAUTHORIZED', 'x') };
  for (const [name, confirm] of Object.entries(unclear)) {
    const opened = async () => {
      newTab();
      server.status = { status: 'pending' };
      server.confirm = null;
      const m = await until('approved', await hireWindow(orchard()));
      server.confirm = confirm;
      return m;
    };
    const wait = (m) => (name === 'the limit' ? m.pass(31) : settle());

    let m = await opened(); // it never came, or the server gave the approval back
    sent = [];
    await m.press(CONFIRM);
    await wait(m);
    assert.ok(m.offers(CONFIRM), `${name}: ${m.says()}`);
    assert.match(m.problems(), /Your approval still counts/, name);
    assert.equal(confirms().length, 1, 'not by itself');
    server.confirm = null;
    await m.press(CONFIRM);
    assert.deepEqual([m.done.at(-1), challenges().length], ['closed', 0], name);

    m = await opened(); // it came, and only the answer was lost
    server.status = { status: 'completed', jobId: 'job-7' };
    await m.press(CONFIRM);
    await wait(m);
    assert.deepEqual(m.done, [{ id: 'job-7' }, 'closed'], name);

    m = await opened(); // the approval is used up and there is no job
    server.status = { status: 'completed', jobId: null };
    sent = [];
    await m.press(CONFIRM);
    await wait(m);
    assert.deepEqual([m.offers(GO), m.offers(CONFIRM)], [false, false], 'it may be about to be written');
    assert.match(m.says(), /what became of your hire/);
    await m.pass(12);
    assert.deepEqual([m.offers(GO), m.offers(CONFIRM)], [true, false], name);
    assert.match(m.problems(), /nothing is bought twice/);
    server.status = { status: 'pending' };
    await steps.drawn(m);
    assert.deepEqual([challenges()[0].datasetTerms.sale, numbers()], [server.sale, 0], 'with the same number');
    m.unmount();
  }
});

test('the status does not answer either: the page goes on asking and says so; the number of the job is enough to go to it', async () => {
  const m = await until('approved');
  server.confirm = lost;
  server.status = lost;
  await m.press(CONFIRM);
  await m.pass(5);
  assert.match(m.says(), /can't be reached/);
  assert.deepEqual([m.offers(GO), m.offers(CONFIRM)], [false, false]);
  await m.pass(1200);
  assert.equal(m.offers(GO), false, 'the request has ended by now, but the hire may have been made');
  server.status = { status: 'completed', jobId: 'job-7' };
  server.job = () => reply(500, {}); // its page says so, and this seller's other datasets are free
  await m.pass(2.5);
  assert.deepEqual(m.done, [{ id: 'job-7' }, 'closed']);
});

test('a status that never comes counts as no answer after 15 seconds', async () => {
  const m = await until('approved');
  server.confirm = lost;
  server.status = hangs;
  await m.press(CONFIRM);
  await m.pass(2.5);
  assert.doesNotMatch(m.says(), /can't be reached/);
  await m.pass(15);
  assert.match(m.says(), /can't be reached/);
});

test('after an unclear answer: ended, unknown, or no longer this browser’s', async () => {
  for (const [status, words, seconds] of [
    [{ status: 'expired' }, /Your approval has run out/, 0], [() => reply(404, { error: { code: 'NOT_FOUND', message: 'x' } }), /Your approval has run out/, 0], [{ status: 'pending' }, /another tab/, 12],
  ]) {
    newTab();
    server.status = { status: 'pending' };
    server.confirm = null;
    const m = await until('approved', await hireWindow(orchard()));
    server.confirm = lost;
    server.status = status;
    await m.press(CONFIRM);
    if (seconds) await m.pass(seconds);
    assert.match(m.problems(), words);
    assert.deepEqual([m.offers(GO), m.offers(CONFIRM)], [true, false]);
    m.unmount();
  }
});

test('while the hire is on its way the question cannot be changed', async () => {
  const m = await until('approved');
  server.confirm = hangs;
  await m.press(CONFIRM);
  assert.equal(m.button(CONFIRM).props['aria-disabled'], true);
  await m.press(CONFIRM);
  assert.equal(confirms().length, 1);
  assert.ok(m.hosts().filter((n) => n.type === 'fieldset').every((n) => n.props.disabled));
  server.status = { status: 'completed', jobId: null };
  await m.pass(31);
  assert.ok(m.hosts().filter((n) => n.type === 'fieldset').every((n) => n.props.disabled), 'nor while it is not known what became of it');
});

// ── It is open already ──────────────────────────────────────────────────────
test('an open hire for the same thing, at either press: that one is shown, nothing is signed, and a key that was not used stays for the next', async () => {
  for (const [step, button] of [['keyed', GO], ['approved', CONFIRM]]) {
    for (const [sale, used] of [[900, false], [null, true]]) {
      newTab();
      Object.assign(server, { status: { status: 'pending' }, challenge: null, confirm: null });
      globalThis.__toasts.length = 0;
      const m = await until(step, await hireWindow(orchard()));
      const job = jobOf('job-old', sale ?? server.sale);
      server[step === 'keyed' ? 'challenge' : 'confirm'] = () => reply(200, { data: { existing: true, job } });
      polls = [];
      await m.press(button);
      assert.deepEqual(m.done, [job, 'closed']);
      assert.deepEqual(globalThis.__toasts, ['You already have this one open.']);
      assert.deepEqual(polls, []);
      Object.assign(server, { status: { status: 'pending' }, challenge: null, confirm: null });
      const next = await hireWindow(orchard());
      await steps.priced(next);
      assert.equal(next.offers(KEY), used, 'a key whose number is free is the key of the next purchase');
      next.unmount();
    }
  }
});

// ── One key, one purchase ───────────────────────────────────────────────────
test('two purchases from one seller: two numbers, and both keys are there afterwards; another seller has its own', async () => {
  for (const sale of [1001, 1002]) {
    server.status = { status: 'pending' };
    const m = await until('approved', await hireWindow(orchard()));
    await m.press(CONFIRM);
    assert.equal(m.done.at(-1), 'closed');
    assert.equal(challenges().at(-1).datasetTerms.sale, sale);
    assert.equal(challenges().at(-1).datasetTerms.sealTo, addressOf(sale));
  }
  assert.deepEqual([1001, 1002].map((sale) => recallKey(`iBuyer/iSeller/${sale}`).ivkHex), ['key of 1001', 'key of 1002']);
  const m = await hireWindow(orchard());
  await steps.priced(m);
  assert.ok(m.offers(KEY), 'the third purchase asks for a number of its own');
  assert.equal(m.byLabel(FIND).props.value, '', 'and starts with an empty question');
});

// ── The tab was dropped ─────────────────────────────────────────────────────
test('a reload brings the question, the price, the key request, the key and the hire back, at the same step', async () => {
  const at = {
    question: (m) => [m.offers(CHECK), m.offers(KEY)],
    priced: (m) => [m.offers(KEY), m.qr(), /Total: 0\.2247/.test(m.says())],
    asked: (m) => [m.qr(), m.offers(GO)],
    keyed: (m) => [READY.test(m.says()), m.offers(GO), m.qr()],
    drawn: (m) => [m.qr(), m.offers(GO), m.offers(CONFIRM)],
    approved: (m) => [m.qr(), m.offers(GO), m.offers(CONFIRM)],
  };
  let m = await hireWindow();
  m.fill(FIND, 'ripe');
  m.fill('At most this many rows (optional)', '250');
  for (const [step, look] of Object.entries(at)) {
    if (steps[step]) await steps[step](m);
    const before = look(m);
    const posts = sent.length;
    m = await reload(m);
    assert.deepEqual(look(m), before, step);
    assert.deepEqual([m.byLabel(FIND).props.value, m.byLabel('At most this many rows (optional)').props.value], ['ripe', '250'], step);
    assert.equal(sent.length, posts, `${step}: nothing is asked for again`);
  }
  await m.press(CONFIRM);
  assert.deepEqual([m.done.at(-1), confirms(), numbers(), challenges().length], ['closed', ['hire-1'], 1, 1]);
});

test('a reload while the confirmation is on its way asks what became of it', async () => {
  let m = await until('approved');
  server.confirm = hangs;
  await m.press(CONFIRM);
  server.status = { status: 'completed', jobId: 'job-7' };
  m = await reload(m);
  assert.deepEqual([m.done, confirms().length], [[{ id: 'job-7' }, 'closed'], 1]);
});

// The answer to "Confirm" was lost, and the page is loaded again before it is known what became of the hire.
async function unknown(status, { sold = server.sold, props } = {}) {
  newTab();
  Object.assign(server, { status: { status: 'pending' }, confirm: null });
  const m = await until('approved', await hireWindow(orchard()));
  server.confirm = lost;
  server.status = lost;
  await m.press(CONFIRM);
  m.unmount();
  Object.assign(server, { confirm: null, status });
  sent = [];
  return hireWindow(sold, props);
}
const EARLIER = { 'a new edition': fourth(), 'another dataset of the seller': orchard({ datasetId: 'pears', title: 'Pears' }) };

test('confirmed, and no answer: that hire is asked about first, whatever the question is now. If it was made, the window goes to it', async () => {
  for (const [what, sold] of Object.entries(EARLIER)) {
    const m = await unknown(lost, { sold, props: { datasets: [sold, orchard({ datasetId: 'plums' })] } });
    await m.pass(700);
    assert.match(m.says(), /Your hire of orchard-2026 ?There was no clear answer\. This page asks what became of your hire…/, what);
    assert.deepEqual([CHECK, KEY, GO, CONFIRM].map(m.offers), [false, false, false, false], `${what}: nothing new can be started`);
    assert.equal(m.hosts().some((n) => n.type === 'fieldset'), false, `${what}: there is no form yet`);
    assert.equal(m.byLabel('Dataset').props.disabled, true, what);
    assert.ok(m.says().indexOf('Your hire of orchard-2026') < m.says().indexOf('Every apple'), `${what}: at the top, where a phone shows it`);
    server.status = { status: 'completed', jobId: 'job-7' };
    await m.pass(2.5);
    assert.deepEqual(m.done, [{ id: 'job-7' }, 'closed'], what);
    assert.deepEqual(sent, [], what);
    assert.equal(keptNames().some((name) => /orchard-2026|new$/.test(name)), false, `${what}: that purchase is done, and its number is used`);
    newTab();
  }
});

test('confirmed, and no answer: if it was not made that is said, and the window starts anew', async () => {
  const not = /^Your hire of orchard-2026 from before did not get through, and nothing was ordered\.$/;
  for (const [status, seconds, words] of [
    [{ status: 'awaiting_confirm' }, 12, not], [{ status: 'expired' }, 0, not], [() => reply(404, { error: { code: 'NOT_FOUND', message: 'x' } }), 0, not], [{ status: 'pending' }, 12, not],
    [{ status: 'completed', jobId: null }, 12, /^Junction41 doesn't say whether your hire of orchard-2026 from before was made\. Look at your open jobs before you hire it again\.$/],
  ]) {
    for (const [what, sold] of Object.entries(EARLIER)) {
      const m = await unknown(status, { sold });
      if (seconds) await m.pass(seconds);
      const at = `${what}: ${JSON.stringify(status)}`;
      assert.match(m.problems().split(' | ')[0], words, `${at}: first of all`);
      assert.deepEqual([m.offers(CHECK), m.offers(CONFIRM)], [true, false], at);
      assert.ok(m.hosts().some((n) => n.type === 'fieldset' && !n.props.disabled), at);
      server.status = { status: 'pending' };
      server.priced = (data) => reply(200, { data: { ...data, editionSha256: sold.edition.sha256 } });
      await steps.priced(m);
      assert.equal(m.problems(), '', `${at}: what was said goes with the next press`);
      await steps.drawn(m);
      assert.deepEqual([challenges().length, challenges()[0].datasetTerms.dataset, challenges()[0].datasetTerms.edition], [1, sold.datasetId, sold.edition.number], at);
      server.priced = (data) => reply(200, { data });
      m.unmount();
    }
  }
});

test('closed while the confirmation is on its way, and another window opened at once: nothing is said to be lost before it can be', async () => {
  const pears = EARLIER['another dataset of the seller'];
  const m = await unknown({ status: 'awaiting_confirm' }, { sold: pears });
  await m.pass(8);
  assert.deepEqual([m.problems(), m.offers(CHECK)], ['', false], 'Junction41 is still at it');
  server.status = { status: 'completed', jobId: null };
  await m.pass(8);
  assert.deepEqual([m.problems(), m.offers(CHECK)], ['', false], 'the approval is used now, and the job is being written');
  server.status = { status: 'completed', jobId: 'job-7' };
  await m.pass(2.5);
  assert.deepEqual(m.done, [{ id: 'job-7' }, 'closed']);
});

test('confirmed, and no answer, with another question on the screen: an approval that still counts is kept for its own', async () => {
  const pears = EARLIER['another dataset of the seller'];
  let m = await unknown({ status: 'awaiting_confirm' }, { sold: pears });
  await m.pass(12);
  assert.match(m.problems(), /did not get through/);
  m.click(m.byLabel('Close'));
  m = await hireWindow(orchard());
  assert.deepEqual([m.offers(CONFIRM), m.offers(GO)], [true, false]);
  await m.press(CONFIRM);
  assert.deepEqual([m.done.at(-1), challenges().length], ['closed', 0]);
});

test('confirmed, and no answer, and loaded again with the same question: it is offered to confirm again, with the same key', async () => {
  const m = await unknown({ status: 'awaiting_confirm' });
  await m.pass(12);
  assert.match(m.says(), /Total: 0\.2247.*Your key is ready\./);
  assert.deepEqual([m.offers(CONFIRM), m.offers(GO), m.offers(KEY), m.offers(CHECK)], [true, false, false, false]);
  await m.press(CONFIRM);
  assert.deepEqual([m.done.at(-1), challenges().length], ['closed', 0]);
});

test('confirmed, and no answer, and now the dataset cannot be bought here: what became of that hire is said all the same', async () => {
  const none = orchard({ rows: 0, edition: fourth().edition });
  let m = await unknown(lost, { sold: none });
  assert.match(m.says(), /Your hire of orchard-2026 ?There was no clear answer/);
  server.status = { status: 'expired' };
  await m.pass(2.5);
  assert.match(m.problems(), /did not get through, and nothing was ordered\.$/);
  assert.match(m.says(), /has no rows right now/);
  m = await unknown({ status: 'completed', jobId: 'job-7' }, { sold: none });
  assert.equal(m.done.at(-1), 'closed');
});

test('confirmed, and no answer, while another dataset has a price and a key: its own step waits, and is its own afterwards', async () => {
  const pears = EARLIER['another dataset of the seller'];
  let m = await until('drawn', await hireWindow(pears)); // the phone was asked for this one first
  m.unmount(); // the page was loaded again: Close would take the request back
  server.sold = orchard();
  m = await hireWindow(orchard());
  await steps.priced(m);
  await steps.drawn(m);
  await steps.approved(m);
  server.confirm = lost;
  server.status = lost;
  await m.press(CONFIRM);
  m.unmount();
  server.status = { status: 'awaiting_confirm' };
  m = await hireWindow(pears, {}, { focus: true });
  assert.match(m.says(), /Your hire of orchard-2026 ?There was no clear answer/);
  assert.deepEqual([m.offers(GO), m.offers(CONFIRM), m.qr(), polls.at(-1)], [false, false, null, 'hire-2']);
  server.status = () => reply(200, { data: { status: polls.at(-1) === 'hire-2' ? 'awaiting_confirm' : 'pending' } });
  await m.pass(12);
  assert.equal(m.problems(), 'Your hire of orchard-2026 from before did not get through, and nothing was ordered.', 'once, and not at the step of this one');
  assert.deepEqual([m.qr(), m.offers(CONFIRM)], [link('hire-1'), false], 'the approval of the other one is none of this one');
  assert.match(m.textOf(m.focus.elements.get(m.focus.scrolled.at(-1)).host), /^Your hire of orchard-2026 from before/, 'what was said is in view, and not only the step further down');
});

test('a hire of one seller does not hold up a purchase from another', async () => {
  const m = await unknown(lost, { sold: { ...orchard(), seller: 'iOther' } });
  assert.doesNotMatch(m.says(), /what became of your hire/);
  assert.equal(m.offers(CHECK), true);
});

test('each dataset keeps its question and its approved hire while another one is hired', async () => {
  const pears = orchard({ datasetId: 'pears', title: 'Pears' });
  let m = await hireWindow(orchard());
  m.fill(FIND, 'ripe');
  await until('approved', m);
  m.unmount(); // the page was loaded again: Close would take the request back
  server.status = { status: 'pending' };
  m = await hireWindow(pears);
  assert.equal(m.byLabel(FIND).props.value, '');
  await steps.priced(m);
  await steps.drawn(m);
  assert.equal(m.qr(), link('hire-2'));
  m.unmount();

  m = await hireWindow(orchard());
  assert.deepEqual([m.byLabel(FIND).props.value, m.offers(CONFIRM), m.qr()], ['ripe', true, null]);
  server.confirm = refuse(403, 'CLAIM_MISMATCH', 'This hire can only be confirmed in the browser that started it.');
  await m.press(CONFIRM);
  assert.match(m.problems(), /^Another hire was started in this browser after this one/, 'and why it has to be approved again');
  assert.equal(m.offers(GO), true);
  m.unmount();

  m = await hireWindow(pears, { datasets: [pears, orchard()] });
  assert.equal(m.qr(), link('hire-2'), 'the other one still waits');
  server.sold = orchard();
  m.fill('Dataset', 'orchard-2026');
  assert.equal(m.byLabel(FIND).props.value, 'ripe', 'also when it is picked in the window');
  await steps.priced(m);
  assert.equal(m.offers(GO), true);
});

test('what is kept: the question and its price, nothing of the seller’s, and no key outside this tab', async () => {
  const m = await hireWindow();
  m.fill(FIND, 'ripe');
  await m.press('Add a condition');
  m.fill('Value for condition 1', 'red');
  await until('drawn', m);
  const [opened, kept] = ['iBuyer/hire', 'iBuyer/hire/iSeller/orchard-2026'].map((name) => JSON.parse(sessionStorage.getItem(`j41-sale-key:${name}`)).about);
  assert.deepEqual(opened, { at: '/sovagent/iSeller k1', seller: 'iSeller', datasetId: 'orchard-2026' });
  assert.deepEqual(Object.keys(kept).sort(), ['columns', 'edition', 'form', 'price']);
  assert.deepEqual(kept.columns, [{ name: 'color', type: 'enum' }], 'only of what was asked about');
  assert.doesNotMatch(JSON.stringify(kept), /Orchard 2026|Every apple|fields|values|green|weight_g/);
  assert.deepEqual(Object.keys(localStorage), []);
  assert.doesNotMatch(JSON.stringify(sent), /key of|one-time/);
  assert.doesNotMatch(m.says(), /key of 1|one-time/);
});

test('a dataset that is only looked at keeps nothing, and neither does a question that is taken back', async () => {
  const other = orchard({ datasetId: 'pears', title: 'Pears' });
  const m = await hireWindow(orchard(), { datasets: [orchard(), other] });
  m.fill('Dataset', 'pears');
  m.fill('Dataset', 'orchard-2026');
  await settle();
  assert.deepEqual(keptNames(), ['iBuyer/hire']);
  for (const [change, back] of [
    [() => m.fill(FIND, 'ripe'), () => m.fill(FIND, '')], [() => m.pick('Everything'), () => m.pick('Some rows')], [() => m.fill('At most this many rows (optional)', '5'), () => m.fill('At most this many rows (optional)', '')],
    [() => m.fill('Order (optional)', 'weight_g'), () => m.fill('Order (optional)', '')], [() => m.press('Add a condition'), () => m.click(m.byLabel('Remove condition 1'))],
  ]) {
    await change();
    await settle();
    assert.deepEqual(keptNames(), ['iBuyer/hire', 'iBuyer/hire/iSeller/orchard-2026'], `${change}`);
    await back();
    await settle();
    assert.deepEqual(keptNames(), ['iBuyer/hire'], `${change}`);
  }
  await m.press(CHECK);
  assert.deepEqual(keptNames(), ['iBuyer/hire', 'iBuyer/hire/iSeller/orchard-2026'], 'every row, with its price, is a question too');
});

test('kept for the same buyer, seller and dataset only; of another edition it says so, and the price has to be asked again', async () => {
  const m = await hireWindow();
  m.fill(FIND, 'ripe');
  await steps.priced(m);
  for (const other of [orchard({ datasetId: 'pears' }), { ...orchard(), seller: 'iOther' }]) {
    m.unmount();
    const before = { ...sessionStorage };
    const n = await hireWindow(other);
    assert.equal(n.byLabel(FIND).props.value, '');
    assert.equal(n.offers(KEY), false);
    assert.equal(n.problems(), '');
    n.unmount();
    for (const [name, text] of Object.entries(before)) sessionStorage.setItem(name, text);
  }
  const newer = await hireWindow(fourth());
  assert.equal(newer.byLabel(FIND).props.value, 'ripe');
  assert.deepEqual([newer.problems(), newer.offers(CHECK)], ['The seller has published a new edition since you were here. Check the price again.', true]);
  newer.unmount();
  const whole = { pricing: null, wholePrice: price('4') };
  await steps.priced(await hireWindow(orchard(whole)));
  open.at(-1).unmount();
  const everything = await hireWindow(fourth(whole));
  assert.deepEqual([everything.offers(CHECK), everything.offers(KEY)], [true, false], 'everything is the same question for each edition, at another price');
  everything.unmount();
  globalThis.__user = { verusId: 'iZoe' };
  const zoe = await hireWindow(orchard());
  assert.equal(zoe.byLabel(FIND).props.value, '');
});

test('loaded again, and the seller asks another price now, in the same edition: the old price is gone, and that is said', async () => {
  for (const [now, words] of [
    [{ pricing: price('0.002') }, /^The price has changed since you were here\. Check it again\.$/],
    [{ edition: { ...orchard().edition, sha256: '99'.repeat(32) } }, /^The price has changed since you were here/],
    [{ pricing: null }, /^The price has changed since you were here\. Check it again\. ?It is not sold by the row any more\.$/],
  ]) {
    newTab();
    let m = await hireWindow(orchard());
    m.fill(FIND, 'ripe');
    await until('keyed', m);
    server.sold = orchard(now);
    m = await reload(m);
    assert.match(m.problems(), words);
    assert.doesNotMatch(m.says(), /0\.214|0\.2247|Total/);
    assert.deepEqual([m.offers(CHECK), m.offers(GO)], [true, false], 'nothing goes on at the price from before');
    if (!now.pricing) continue;
    assert.equal(m.byLabel(FIND).props.value, 'ripe');
    server.priced = (data) => reply(200, { data: { ...data, price: '0.002', amount: '0.428', fee: '0.0214' } });
    await steps.priced(m);
    assert.match(m.says(), /0\.428 VRSCTEST/);
    assert.equal(m.problems(), '');
    await steps.drawn(m);
    assert.equal(challenges().at(-1).amount, '0.428');
    server.priced = (data) => reply(200, { data });
    m.unmount();
  }
  newTab();
  const m = await until('keyed', await hireWindow(orchard()));
  server.sold = orchard({ wholePrice: price('9'), pricing: price('0.0010') });
  const same = await reload(m);
  assert.deepEqual([same.problems(), same.offers(GO)], ['', true], 'the same price written another way, and another one for everything');
  same.unmount();
  const pears = orchard({ datasetId: 'pears', title: 'Pears' });
  const other = await hireWindow(pears, { datasets: [pears, orchard({ pricing: price('0.002') })] });
  other.fill('Dataset', 'orchard-2026');
  assert.match(other.problems(), /^The price has changed since you were here/, 'also when it is picked in the window');
});

test('loaded again with a new edition: what still fits of the question is there, and what went is named', async () => {
  let m = await hireWindow(orchard());
  m.fill(FIND, 'ripe');
  await m.press('Add a condition');
  m.fill('Comparison for condition 1', 'in');
  for (const color of ['red', 'green']) m.act(() => m.byLabel(`${color} for condition 1`).props.onChange({ target: { checked: true } }));
  await m.press('Add a condition');
  m.fill('Column for condition 2', 'weight_g');
  m.fill('Value for condition 2', '150');
  await steps.priced(m);
  const [color, variety] = orchard().fields;
  server.sold = fourth({ fields: [{ ...color, values: ['red'] }, variety, { name: 'weight_g', type: 'string' }] });
  m = await reload(m);
  assert.match(m.problems(), /^The seller has published a new edition since you were here\. Check the price again\. ?‘green’ was taken out of your question: color has no such value any more\.$/);
  assert.deepEqual([m.byLabel(FIND).props.value, m.byLabel('red for condition 1').props.checked, m.byLabel('Value for condition 2').props.value], ['ripe', true, '']);
  await m.press(CHECK);
  assert.equal(posted('/v1/datasets/iSeller/orchard-2026/price').length, 1, '150 as a text is another question than 150 as a number');
});

test('an order that this page cannot make: that is said, and a button leads back to the price', async () => {
  server.priced = (data) => reply(200, { data: { ...data, editionSha256: 'not a hash' } });
  const m = await until('keyed');
  assert.match(m.problems(), /^This page could not make an order of this question, so nothing was ordered\.$/);
  assert.equal(m.offers(GO), false);
  server.priced = (data) => reply(200, { data });
  await m.press('Back to the price');
  assert.deepEqual([m.offers(CHECK), m.problems()], [true, '']);
  await steps.priced(m);
  assert.equal(m.offers(GO), true);
});

test('a button that is pressed the moment it is drawn does its work', async () => {
  const m = await hireWindow();
  const pressAtOnce = (...todo) => {
    m.onDrawn = () => {
      const button = m.find((n) => n.type === 'button' && m.textOf(n).trim() === todo[0] && !n.props['aria-disabled']);
      if (!button) return;
      todo.shift();
      m.click(button);
    };
    return todo;
  };
  await steps.priced(m);
  // What ends the work for the one before must not end this: another identity for the key, another question for the price.
  const forZoe = pressAtOnce(KEY);
  globalThis.__user = { verusId: 'iZoe', identityName: 'zoe' };
  m.rerender(m.props);
  await settle();
  assert.deepEqual([forZoe, m.qr() !== null], [[], true], m.says().slice(-300));
  const todo = pressAtOnce(CHECK, GO, CONFIRM);
  m.fill(FIND, 'ripe');
  await settle();
  await steps.keyed(m);
  await steps.approved(m);
  assert.deepEqual([todo, m.done.at(-1)], [[], 'closed'], m.says().slice(-300));
});

test('closing with × keeps the question for the next time, and the pages do not open the window by themselves', async () => {
  const kept = () => JSON.parse(sessionStorage.getItem('j41-sale-key:iBuyer/hire')).about;
  const m = await hireWindow();
  m.fill(FIND, 'ripe');
  await steps.priced(m);
  assert.equal(kept().at, '/sovagent/iSeller k1');
  m.click(m.byLabel('Close'));
  assert.equal(kept().at, null);
  const again = await hireWindow();
  assert.deepEqual([again.byLabel(FIND).props.value, again.offers(KEY)], ['ripe', true]);
  assert.equal(kept().at, '/sovagent/iSeller k1', 'open again');
});

// ── The request ends ────────────────────────────────────────────────────────
test('an ended request: the plain reason first, and another hire in this browser only as a possible one', async () => {
  const m = await until('drawn');
  server.status = { status: 'expired' }; // approved while the tab slept, and nobody confirmed it
  timers.restore(); // no timer runs meanwhile
  timers = installFakeTimers(1_734_000_000_000 + 610_000);
  visible.forEach((fn) => fn());
  await settle();
  assert.match(m.problems(), /^This request has ended: it lasts 10 minutes, and nothing was ordered\. If you did approve it, the approval came too late, or another hire was started in this browser after it\. Continue with your wallet again\.$/);
});

const HERE = /Your phone's answer is here\. Junction41 is still checking it\. Leave this page open: nothing is sent before that\./;
test('Junction41 still checks the approval: the window says so beside the code, and the time of the request doesn\'t run out meanwhile', async () => {
  const m = await until('drawn');
  server.status = { status: 'pending', phoneAnswered: true };
  await m.pass(2.5);
  assert.match(m.says(), HERE);
  assert.doesNotMatch(m.says(), /Waiting for your phone/);
  assert.deepEqual([Boolean(m.qr()), m.offers(CONFIRM), confirms()], [true, false, []], 'not checked is not approved, and the code stays');
  await m.pass(700);
  assert.match(m.says(), HERE);
  await steps.approved(m);
  assert.deepEqual([HERE.test(m.says()), m.problems()], [false, '']);
  await m.pass(60);
  await m.press(CONFIRM);
  assert.equal(confirms().length, 1);
});

test('an answer that waited didn\'t count: the window says why, beside the code, and also when the request has ended by then', async () => {
  const m = await until('drawn');
  server.status = { status: 'pending', answerRefused: 'INVALID_SIGNATURE' };
  await m.pass(2.5);
  assert.match(m.says(), /An answer that came for this code didn't count, because its signature isn't valid\./);
  assert.deepEqual([Boolean(m.qr()), m.offers(CONFIRM)], [true, false]);
  server.status = { status: 'expired', answerRefused: 'INVALID_SIGNATURE' };
  await m.pass(2.5);
  assert.match(m.problems(), /^An answer that came for this code didn't count, because its signature isn't valid\. This request has ended: it lasts 10 minutes, and nothing was ordered\./);
});

test('the answer waited while the tab slept, longer than the ten minutes: what Junction41 says counts', async () => {
  const m = await until('drawn');
  server.status = { status: 'awaiting_confirm', verusId: 'iBuyer' }; // Junction41 gave the request the time again that its node had cost
  timers.restore();
  timers = installFakeTimers(1_734_000_000_000 + 900_000);
  visible.forEach((fn) => fn());
  await settle();
  assert.equal(m.problems(), '');
  await m.press(CONFIRM);
  assert.equal(confirms().length, 1);
});

test('the key: Junction41 still checks the wallet\'s answer, also longer than the 30 minutes of a request', async () => {
  const m = await until('asked');
  server.keyreq = () => reply(200, { data: { status: 'pending', lastError: null, answer: null, phoneAnswered: true } });
  await m.pass(2.5);
  await m.pass(1900);
  assert.match(m.says(), HERE);
  assert.deepEqual([Boolean(m.qr()), m.problems()], [true, '']);
  assert.doesNotMatch(m.says(), /Waiting for your phone|No usable answer yet/);
  server.keyreq = null;
  await steps.keyed(m);
  assert.match(m.says(), READY);
});

test('after the ten minutes nobody is told of another hire in this browser: the approval has run out', async () => {
  let m = await until('approved');
  server.confirm = lost;
  server.status = lost;
  await m.press(CONFIRM);
  await m.pass(700);
  server.status = { status: 'pending' }; // this browser's mark for the request is gone by now
  await m.pass(2.5);
  await m.pass(12);
  assert.match(m.problems(), /^Your approval has run out: it counts for 10 minutes, and nothing was ordered\./);

  server.confirm = null;
  await steps.drawn(m);
  await steps.approved(m);
  let answer;
  server.confirm = () => new Promise((r) => { answer = () => r(refuse(403, 'CLAIM_MISMATCH', 'This hire can only be confirmed in the browser that started it.')()); });
  timers.advance(580_000);
  await settle();
  await m.press(CONFIRM);
  timers.advance(25_000);
  answer();
  await settle();
  assert.match(m.problems(), /^Your approval has run out/);
});

test("ten minutes are ten minutes of this computer, however wrong its clock is against the server's", async () => {
  const m = await until('keyed');
  server.challenge = () => reply(200, { data: { challengeId: 'c', deeplink: link('c'), expiresAt: new Date(Date.now() + 13_000).toISOString() } }); // its clock is 9.8 minutes ahead
  await steps.drawn(m);
  await m.pass(590);
  assert.ok(m.qr(), 'the phone has its full time');
  await m.pass(15);
  assert.equal(m.qr(), null);
});

test('the request ends by itself, and the sentence names another hire of this browser as a reason', async () => {
  const m = await until('drawn');
  await m.pass(595);
  assert.ok(m.qr(), 'ten minutes are ten minutes');
  await m.pass(10);
  assert.equal(m.qr(), null);
  assert.match(m.problems(), /10 minutes.*nothing was ordered.*another hire was started in this browser/i);
  assert.ok(m.offers(GO));
  const asked = polls.length;
  await m.pass(30);
  assert.equal(polls.length, asked, 'nothing is asked after it ended');
  await steps.drawn(m);
  assert.equal(m.problems(), '');
  server.status = { status: 'expired' };
  await m.pass(2.5);
  assert.match(m.problems(), /This request has ended: it lasts 10 minutes/, 'the server says so first');
});

test('an approval that nobody confirms ends too, also after a reload and with a clock that is wrong', async () => {
  let m = await until('approved');
  m = await reload(m);
  await m.pass(601);
  assert.deepEqual([m.offers(CONFIRM), m.offers(GO)], [false, true]);
  assert.match(m.problems(), /approval.*10 minutes/i);
  for (const expiresAt of ['2001-01-01T00:00:00Z', '2099-01-01T00:00:00Z', undefined]) {
    server.status = { status: 'pending' };
    server.challenge = () => reply(200, { data: { challengeId: 'c', deeplink: link('c'), expiresAt } });
    await steps.drawn(m);
    await m.pass(590);
    assert.ok(m.qr(), expiresAt);
    await m.pass(15);
    assert.equal(m.qr(), null, expiresAt);
  }
});

test('the poll: at once when the page is in front again, and an outage is said after the second time', async () => {
  const m = await until('drawn');
  await settle();
  const asked = polls.length;
  visible.forEach((fn) => fn());
  await settle();
  assert.equal(polls.length, asked + 1);
  server.status = lost;
  await m.pass(2.5);
  assert.doesNotMatch(m.says(), /can't be reached/);
  await m.pass(2.5);
  assert.match(m.problems(), /Junction41 can't be reached\. Your request still stands/);
  server.status = { status: 'pending' };
  await m.pass(2.5);
  assert.equal(m.problems(), '');
  server.status = lost;
  await m.pass(2.5);
  assert.equal(m.problems(), '', 'the first one again');
  server.status = hangs;
  await m.pass(2.5);
  await m.pass(16);
  await m.pass(16);
  assert.match(m.problems(), /can't be reached/, 'one that hangs counts as none');
  m.unmount();
  const last = polls.length;
  timers.advance(60_000);
  await settle();
  assert.equal(polls.length, last, 'closed: nothing is asked any more');
});

// ── The key step ────────────────────────────────────────────────────────────
test('the key step says what went wrong and offers the way on', async () => {
  const m = await until('priced');
  globalThis.__worker.openAnswer = async () => { throw Object.assign(new Error(), { code: 'LIB_DOWNLOAD' }); };
  await steps.asked(m);
  await steps.keyed(m);
  assert.match(m.problems(), /could not be downloaded\. Check your connection\. Open the answer again\./);
  globalThis.__worker.openAnswer = async () => { throw Object.assign(new Error(), { code: 'SEAL_KEY' }); };
  await m.press('Open the answer again');
  assert.match(m.problems(), /doesn't fit its address/);
  assert.equal(m.offers(GO), false);
  await m.press('Ask again');
  assert.ok(m.qr());
  assert.equal(m.problems(), '');
});

test('a key request that gets no answer ends after 30 seconds, and can be asked again', async () => {
  for (const stalls of ['numbered', 'keyed']) {
    newTab();
    const m = await until('priced', await hireWindow(orchard()));
    server[stalls] = hangs;
    await m.press(KEY);
    await m.pass(29);
    assert.equal(m.problems(), '', stalls);
    await m.pass(2);
    assert.match(m.problems(), /could not be reached/, stalls);
    server[stalls] = null;
    await m.press('Ask again');
    assert.ok(m.qr(), stalls);
    m.unmount();
  }
});

test('a tab with no room left: the window works on, and only a new key cannot be made, for the right reason', async () => {
  let full = true;
  globalThis.sessionStorage = fakeStorage(() => full);
  let m = await hireWindow();
  m.fill(FIND, 'ripe');
  await steps.priced(m);
  await steps.asked(m);
  assert.match(m.problems(), /^This tab has no room left to keep your key\. Open Junction41 in a new tab and go on there\.$/);
  assert.equal(m.qr(), null);
  m.click(m.byLabel('Close'));
  full = false;
  m = await until('keyed', await hireWindow());
  full = true;
  await steps.drawn(m);
  await steps.approved(m);
  await m.press(CONFIRM);
  assert.equal(m.done.at(-1), 'closed', 'with a key the hire goes through');
});

test('while the key is asked for: one press is one number; what to look at in the wallet is said once, and an outage goes first', async () => {
  const m = await until('priced');
  let made;
  globalThis.__worker.newOneTimeKey = () => new Promise((r) => { made = () => r({ addressHex: 'ab'.repeat(43), ivkHex: 'one-time' }); });
  await m.press(KEY);
  const first = made;
  await m.press(KEY);
  first();
  made();
  await settle();
  assert.deepEqual([numbers(), m.qr()], [1, link('key-1001')]);
  assert.match(m.says(), /First open the wallet profile that holds mia@/);
  await m.pass(61);
  assert.match(m.problems(), /No usable answer yet.*mia@ is in the wallet profile that is open/);
  assert.doesNotMatch(m.says(), /First open the wallet profile/, 'the note says it');
  server.keyreq = () => reply(500, {});
  await m.pass(2.5);
  await m.pass(2.5);
  assert.match(m.problems(), /^Junction41 answers with an error \(HTTP_500\)\. Your request still stands/);
});

test('while the key is made the question may be changed: the request on the phone goes on', async () => {
  const m = await until('asked');
  m.fill(FIND, 'ripe');
  assert.equal(m.qr(), null, 'no key step without a price');
  server.keyAnswered = true;
  await m.pass(10);
  await steps.priced(m);
  assert.match(m.says(), READY);
  assert.equal(numbers(), 1);
});

// ── With the keyboard, on a phone, and for who cannot see it ────────────────
/** The window with a focus. `step(text)` is the part of it with that heading, `at()` what has the focus. */
async function focused(m) {
  m ??= await hireWindow(orchard(), {}, { focus: true });
  m.step = (title) => m.hosts().find((n) => n.type === 'section' && m.textOf(n).includes(title));
  m.at = () => { const at = m.focused(); return at && (at.type === 'section' ? m.textOf(at).trim().slice(0, 20).trim() : (m.textOf(at).trim() || at.props['aria-label'])); };
  m.enter = async (label) => { m.focusOn(m.button(label)); await m.press(label); };
  m.scrolls = async (what) => { m.focus.scrolled.length = 0; await what(); return m.focus.scrolled.map((at) => m.textOf(m.focus.elements.get(at)?.host).trim().slice(0, 2)); };
  return m;
}
test('the focus stays in the step that was pressed while its buttons come and go, and is never lost', async () => {
  const m = await focused();
  await m.enter(CHECK);
  assert.match(m.at(), /^214 rows/, 'the price first');
  await m.enter(KEY);
  assert.match(m.at(), /^1\. Get your key/, 'the button went with the press');
  m.focusOn(m.hosts().find((n) => n.type === 'a' && n.props.target !== '_blank')); // "Open in Verus Mobile", and back again
  await steps.keyed(m);
  assert.match(m.at(), /^1\. Get your key/);
  let answer;
  server.challenge = () => new Promise((r) => { answer = () => r(refuse(503, 'RPC_UNAVAILABLE', 'x')()); });
  await m.enter(GO);
  assert.equal(m.at(), GO, 'it waits on the button');
  answer();
  await settle();
  assert.equal(m.at(), GO);
  server.challenge = null;
  await m.enter(GO);
  assert.match(m.at(), /^2\. Approve the hire/);
  m.focusOn(m.byLabel(FIND)); // whoever goes on to the form is left there
  await steps.approved(m);
  assert.equal(m.focused(), m.byLabel(FIND));
  server.confirm = refuse(409, 'DATASET_PRICE_CHANGED', `The price changed. ${ASK_AGAIN}`);
  await m.enter(CONFIRM);
  assert.match(m.at(), /^The price changed/, 'the step is gone: what came for it has the focus');
});

test('a step that changes comes into view, also when the page is loaded again; nobody is taken away from the form', async () => {
  let m = await focused();
  await m.press(CHECK);
  assert.ok((await m.scrolls(() => m.press(KEY))).includes('1.'));
  m.focusOn(m.byLabel(FIND));
  assert.deepEqual(await m.scrolls(() => steps.keyed(m)), []);
  m.unmount();
  m = await focused();
  assert.equal(m.focus.scrolled.map((at) => m.textOf(m.focus.elements.get(at).host).trim().slice(0, 2)).at(-1), '2.', 'loaded again');
  assert.ok((await m.scrolls(() => m.enter(GO))).includes('2.'));
  assert.ok((await m.scrolls(() => steps.approved(m))).includes('2.'));
});

test('loaded again with a condition in the question: the step is in view, and the focus is in the window and not on the condition', async () => {
  let m = await focused();
  await m.press('Add a condition');
  m.fill('Value for condition 1', 'red');
  await m.press(CHECK);
  await m.press(KEY);
  m.unmount();
  const opener = { focus() { globalThis.document.activeElement = opener; } };
  globalThis.document.activeElement = opener;
  m = await focused();
  assert.equal(m.focused().props['aria-label'], 'Hire a dataset');
  assert.equal(m.focus.scrolled.map((at) => m.textOf(m.focus.elements.get(at).host).trim().slice(0, 2)).at(-1), '1.');
  m.unmount();
  assert.equal(globalThis.document.activeElement, opener, 'and it goes back where it was');
});

test('what happens is announced in a place that is there before it, and each step has its heading as a name', async () => {
  const m = await until('priced');
  const said = (title) => { const step = m.hosts().find((n) => n.type === 'section' && m.textOf(n).includes(title)); return m.hosts(step).filter((n) => n.props.role === 'status').map((n) => m.textOf(n).trim()); };
  assert.deepEqual(said('1. Get'), ['']);
  for (const step of m.hosts().filter((n) => n.type === 'section')) assert.match(m.textOf(m.find((n) => n.props.id === step.props['aria-labelledby'])), /^\d\. /);
  await steps.asked(m);
  assert.deepEqual(said('1. Get'), ['Waiting for your phone.']);
  await steps.keyed(m);
  assert.deepEqual([said('1. Get'), said('2. App')], [['Your key is ready.'], ['']]);
  await steps.drawn(m);
  await steps.approved(m);
  assert.match(said('2. App')[0], /^Your phone approved the hire\./);
  server.confirm = hangs;
  await m.press(CONFIRM);
  assert.deepEqual(said('2. App'), ['Sending the hire…']);
});

// ── Signing out in another tab ──────────────────────────────────────────────
test('signed out in another tab: the keys, the question and the hire are gone here too', async () => {
  const { 'context/AuthContext': _, ...stubs } = STUBS;
  const mount = await loadForMount(null, { stubs, source: `
    import { createElement } from 'react';
    import { AuthProvider, useAuth } from './context/AuthContext';
    import HireModal from './components/HireModal';
    function Page(p) { return useAuth().loading ? null : createElement(HireModal, p); }
    export default function Probe(p) { return createElement(AuthProvider, null, createElement(Page, p)); }` });
  const heard = new Set();
  Object.assign(globalThis.window, { addEventListener(type, fn) { if (type === 'storage') heard.add(fn); }, removeEventListener(type, fn) { heard.delete(fn); } });
  const serve = globalThis.fetch;
  globalThis.fetch = async (url, init) => (/\/auth\/session|admin-stats/.test(url) ? reply(200, { data: { authenticated: true, verusId: 'iBuyer', identityName: 'mia' } }) : serve(url, init));
  const m = mount({ service: datasetListing(orchard()), onClose() {}, onSuccess() {} });
  open.push(m);
  await settle();
  Object.assign(m, { press: async (label) => { m.click(m.button(label)); await settle(); }, pass: async (seconds) => { m.act(() => timers.advance(seconds * 1000)); await settle(); } });
  await until('drawn', m);
  assert.deepEqual(keptNames(), ['iBuyer/hire', 'iBuyer/hire/iSeller/orchard-2026', 'iBuyer/iSeller/1001', 'iBuyer/iSeller/new', 'iBuyer/order/iSeller/orchard-2026']);
  m.act(() => heard.forEach((fn) => fn({ key: 'j41-signed-out' })));
  await settle();
  assert.deepEqual(keptNames(), []);
  assert.match(m.text(), /Sign in to see the price/);
  assert.equal(m.hosts().some((n) => n.type === 'section'), false);
});
