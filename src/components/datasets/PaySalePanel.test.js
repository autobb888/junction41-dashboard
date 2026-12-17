// Paying an order for a dataset: first the platform fee, then the seller, then their confirmations. Mounted as the swam
// manager does it: the order is read from Junction41 again and again, and the steps follow what it says. The shop below
// refuses an invoice by the rules of the backend (src/jobs/dataset-sale.ts).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { at, BOUGHT_WHOLE, FEE_TX, NOW, OTHER_TX, PAID, saleJob, seen } from '../../test-utils/saleJobs.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children }) { return createElement('a', { href: to }, children); }",
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  './CopyButton': none, './DeliveryPanel': none, './ExtensionPayGate': none, './SignCopyButtons': none, '/DisputeModal': none, '/CompletePhoneSign': none, './PaymentQR': none,
};
const SWAM = `
  import { createElement, Fragment } from 'react';
  import { PausedContext } from './context/PausedContext';
  import { useJobSession } from './hooks/useJobSession';
  import JobActions from './components/JobActions';
  import SaleCard from './components/datasets/SaleCard';
  export default function Swam({ active = true }) {
    const s = useJobSession('j-sale', { user: globalThis.__viewer, active });
    if (!s.job) return 'loading';
    return createElement(PausedContext.Provider, { value: !active }, createElement(Fragment, null,
      createElement(SaleCard, { job: s.job, onUpdate: s.refresh, away: s.away }),
      createElement(JobActions, { job: s.job, onUpdate: s.refresh, away: s.away, autoOpenPayment: s.autoOpenPayment, onAutoOpenConsumed: s.paymentOpened })));
  }`;
const TIERS = [{ maxAmountExclusive: 2, confirmations: 1 }, { minAmountInclusive: 2, maxAmountInclusive: 10, confirmations: 1 }, { minAmountExclusive: 10, confirmations: 6 }];
const ADDRESS = { fee: 'RPlatform', agent: 'iSeller' };
const code = (type) => `verus://x-callback-url/pay-${type}`;
const PLATFORM = /1 of 2: the platform fee, 0\.00107 VRSCTEST/;
const SELLER = /2 of 2: the seller, 0\.0214 VRSCTEST/;

let shop, mounted, clock, limits, hears;
const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
beforeEach(() => {
  mounted = []; limits = new Map(); hears = [];
  globalThis.__viewer = { verusId: 'iMe', identityName: 'me' };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener: (name, fn) => { if (name === 'visibilitychange') hears.push(fn); },
    removeEventListener: (name, fn) => { hears = hears.filter((f) => f !== fn); },
  };
  globalThis.sessionStorage = fakeStorage();
  clock = installFakeTimers(NOW);
  // A limit on a request runs on the fake clock too.
  globalThis.setTimeout = (fn, ms, ...rest) => {
    if (!(ms >= 1000)) return real.setTimeout(fn, ms, ...rest);
    const id = globalThis.setInterval(() => { globalThis.clearInterval(id); limits.delete(id); fn(); }, ms);
    limits.set(id, ms);
    return id;
  };
  globalThis.clearTimeout = (id) => { if (limits.delete(id)) globalThis.clearInterval(id); else real.clearTimeout(id); };
  shop = open(saleJob('sealed'));
  globalThis.fetch = (url, init) => shop.reply(String(url).replace(/^.*(?=\/v1)/, ''), init);
});
afterEach(() => {
  for (const m of mounted) if (m.mounted) m.unmount();
  Object.assign(globalThis, real);
  clock.restore();
});

/** Junction41, with one order. `asked` is every request for an invoice and what came of it, `silent` says which get no answer. */
function open(order) {
  const refuse = (error) => [409, { error: { message: `Words of ${error.code}.`, ...error } }];
  const self = {
    order, asked: [], silent: () => false, instead: null, posts: [],
    set(stage, over) { self.order = saleJob(stage, over); },
    /** What the buyer reads of the order may lag behind what Junction41 refuses by. */
    read: () => ({ ...self.order, sale: { ...self.order.sale, payUntil: self.payUntil() } }),
    /** An order ends a day after its hour. A payment needs 5 minutes to be confirmed, so the last invoice is given before. */
    end: ({ stage, payBy, partsExpireAt } = self.order.sale) => (stage === 'sealed' ? Date.parse(payBy) + 24 * 3_600_000 : stage === 'expired' ? Date.parse(partsExpireAt) : 0),
    payUntil() { const last = self.end() - 5 * 60_000; return last >= Date.now() ? new Date(last).toISOString() : null; },
    invoice(type) {
      const { sale, payment, paymentsSeen } = self.order;
      const is = { fee: paymentsSeen.find((p) => p.side === 'fee'), agent: paymentsSeen.find((p) => p.side === 'labour') };
      const paid = { fee: payment.platformFeeTxid, agent: payment.txid };
      const end = self.end();
      if (end <= Date.now()) return refuse({ code: 'SALE_NOT_SEALED' });
      if (is[type] && !paid[type]) return refuse({ code: 'LEG_SEEN', confirmations: 0, required: 1 });
      if (paid[type]) return refuse({ code: 'LEG_ALREADY_RECORDED' });
      if (!self.payUntil()) return refuse({ code: 'SALE_NOT_SEALED' });
      if (type === 'agent' && !paid.fee && !is.fee) return refuse({ code: 'FEE_FIRST' });
      const late = sale.stage === 'expired' || Date.parse(sale.payBy) <= Date.now();
      const amount = type === 'fee' ? payment.feeAmount : self.order.amount;
      return [200, { data: { type, address: ADDRESS[type], amount, currency: 'VRSCTEST', deeplink: code(type), genericRequestDeeplink: code(`v4-${type}`), ...(late && { late: { completeBy: new Date(end).toISOString(), message: 'The hour to pay is over, but you can still complete this order.' } }) } }];
    },
    async reply(path, { method = 'GET', body, signal } = {}) {
      const type = /\/payment-qr\?type=(\w+)$/.exec(path)?.[1];
      const entry = type && [type, '…'];
      if (entry) self.asked.push(entry);
      if (method === 'POST') self.posts.push([path, JSON.parse(body)]);
      const answer = async () => {
        if (self.silent(path)) return new Promise(() => {});
        const [status, said] = await self.instead?.(path) ?? (type ? self.invoice(type)
          : path === '/v1/jobs/j-sale' ? [200, { data: self.read() }]
            : path === '/v1/pricing/confirmation-tiers' ? [200, { data: { datasetSales: { tiers: TIERS } } }] : [404, {}]);
        if (entry) entry[1] = said.error?.code ?? status;
        return { ok: status < 400, status, headers: { get: () => null }, json: async () => structuredClone(said), clone() { return this; } };
      };
      return signal ? Promise.race([answer(), new Promise((_, no) => { signal.addEventListener('abort', () => no(signal.reason)); })]) : answer();
    },
    /** The parts that an invoice was asked for, in order. */
    get types() { return self.asked.map(([type]) => type); },
  };
  return self;
}

const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => real.setTimeout(r, 0)); };
async function page(props = {}, mount) {
  const m = (mount ?? await loadForMount(null, { source: SWAM, stubs: STUBS }))(props, { focus: true });
  mounted.push(m);
  await flush();
  return m;
}
/** So many seconds pass, in which answers arrive. */
async function later(seconds) {
  for (let s = 0; s < seconds; s += 5) { clock.advance(5_000); await flush(); }
}
const panel = (m) => m.find((n) => n.props['aria-label'] === 'Payment');
const says = (m) => m.textOf(panel(m)).replace(/\s+/g, ' ').trim();
/** The codes on the screen, and where the button to the wallet goes. */
const codes = (m) => m.hosts().filter((n) => n.props['data-qr']).map((n) => n.props['data-qr']);
const wallet = (m) => m.find((n) => n.type === 'a' && m.textOf(n) === 'Open in Verus Mobile')?.props.href;
function shows(m, type, why) {
  assert.deepEqual([codes(m), wallet(m)], type ? [[code(type)], code(type)] : [[], undefined], why);
  if (type) assert.doesNotMatch(says(m), /Getting the code/, why);
}
const alert = (m) => { const n = m.find((h) => h.props.role === 'alert'); return n && m.textOf(n); };

// ── The order of things ─────────────────────────────────────────────────────
test('first the fee, then the seller, then they are confirmed, and the data closes the panel: each code is asked for once', async () => {
  const m = await page();
  assert.match(says(m), PLATFORM);
  assert.doesNotMatch(says(m), /is here/, 'nothing is');
  shows(m, 'fee');
  await later(60);
  assert.deepEqual(shop.types, ['fee'], 'a minute of reading the order is no new code');

  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.match(says(m), SELLER);
  assert.match(says(m), /The platform fee is here\./);
  shows(m, 'agent');
  shop.set('sealed', { paymentsSeen: [seen('fee', 1, 1)] });
  await later(5);
  shop.set('sealed', { payment: { platformFeeTxid: FEE_TX } });
  await later(30);
  shows(m, 'agent', 'the fee goes on record while the seller is paid: the code that is being scanned stays');
  assert.deepEqual(shop.types, ['fee', 'agent']);

  shop.set('sealed', { payment: { platformFeeTxid: FEE_TX }, paymentsSeen: [seen('labour')] });
  await later(5);
  assert.match(says(m), /Both payments are here Waiting for one confirmation, about a minute\./);
  shows(m, null);
  shop.set('released');
  await later(5);
  assert.equal(panel(m), undefined);
  assert.deepEqual(shop.asked, [['fee', 200], ['agent', 200]], 'and never was one refused');
});

test('between two steps no code of the one before is on the screen', async () => {
  const m = await page();
  shows(m, 'fee');
  let fails = () => new Promise(() => {});
  shop.instead = (path) => (path.includes('type=agent') ? fails() : null);
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.match(says(m), SELLER);
  assert.match(says(m), /Getting the code…/);
  shows(m, null);
  fails = () => [503, {}];
  await later(45);
  assert.match(says(m), /HTTP_503/);
  shows(m, null, 'nor when there is none for this one');
});

test('an answer that comes when its part is paid changes nothing', async () => {
  let slow;
  shop.instead = (path) => (path.includes('type=fee') ? new Promise((yes) => { slow = () => yes([409, { error: { code: 'LEG_SEEN', message: 'Seen.' } }]); }) : null);
  const m = await page();
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  shows(m, 'agent');
  slow();
  await flush();
  shows(m, 'agent', 'the code of the seller stays');
});

test('the seller paid first: the fee is still asked for, and nothing is asked twice', async () => {
  shop.set('sealed', { paymentsSeen: [seen('labour')] });
  const m = await page();
  assert.match(says(m), PLATFORM);
  assert.match(says(m), /The payment to the seller is here\./);
  shop.set('sealed', { paymentsSeen: [seen('labour'), seen('fee')] });
  await later(5);
  assert.match(says(m), /Waiting for one confirmation/);
  assert.deepEqual(shop.types, ['fee']);
});

test('after a reload it is at the step that Junction41 knows of', async () => {
  const one = { paymentsSeen: [seen('fee')] };
  const both = { paymentsSeen: [seen('fee'), seen('labour')] };
  for (const [stage, over, step, asks] of [
    ['sealed', {}, PLATFORM, ['fee']], ['sealed', one, SELLER, ['agent']], ['sealed', { payment: { platformFeeTxid: FEE_TX } }, SELLER, ['agent']],
    ['sealed', both, /Both payments are here/, []], ['sealed', { payment: { ...PAID, verified: false } }, /Both payments are here/, []],
    ['expired', one, SELLER, ['agent']], ['expired', both, /Both payments are here/, []],
  ]) {
    shop = open(saleJob(stage, over));
    const m = await page();
    assert.match(says(m), step, `${stage} ${JSON.stringify(over)}`);
    assert.deepEqual(shop.types, asks, stage);
    m.unmount();
  }
  // Its time is over and nothing is paid: that isn't pushed on anybody. One press, and it is at its step.
  shop = open(saleJob('expired'));
  const m = await page();
  assert.equal(panel(m), undefined);
  m.click(m.button('Pay'));
  await flush();
  assert.match(says(m), PLATFORM);
});

test('two tabs: what is paid in one goes from the other, and neither asks for a part that is here', async () => {
  const [here, there] = [await page(), await page()];
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  for (const m of [here, there]) shows(m, 'agent');
  shop.set('sealed', { paymentsSeen: [seen('fee'), seen('labour')] });
  await later(5);
  for (const m of [here, there]) { shows(m, null); assert.match(says(m), /Both payments are here/); }
  shop.set('released');
  await later(5);
  for (const m of [here, there]) assert.equal(panel(m), undefined);
  assert.deepEqual(shop.asked.map(([, status]) => status), [200, 200, 200, 200]);
});

// ── Time ────────────────────────────────────────────────────────────────────
test('the time that is left goes down on the panel, also while Junction41 is silent', async () => {
  const m = await page();
  assert.match(says(m), /You have 40 minutes left to pay both parts\./);
  shop.silent = () => true;
  await later(90);
  assert.match(says(m), /You have 38 minutes left/);
});

test('the hour ends between the two parts: the words of Junction41 come, and paying goes on', async () => {
  shop.set('sealed', { paymentsSeen: [seen('fee')], sale: { payBy: at(2) } });
  const m = await page();
  shows(m, 'agent');
  await later(115);
  assert.match(says(m), /You have less than a minute left to pay both parts\./);
  await later(10);
  assert.doesNotMatch(says(m), / left/);
  shows(m, 'agent', 'the stage follows a moment later');
  assert.deepEqual(shop.types, ['agent']);
  shop.set('expired', { paymentsSeen: [seen('fee')], sale: { partsExpireAt: at(24 * 60 + 2) } });
  await later(5);
  assert.match(says(m), /The hour to pay is over, but you can still complete this order\. 23 hours left\./);
  assert.doesNotMatch(says(m), /to pay both parts/);
  shows(m, 'agent');
  await later(300);
  assert.deepEqual(shop.types, ['agent', 'agent'], 'once more for those words, and no more');
  shop.set('expired', { paymentsSeen: [seen('fee'), seen('labour')] });
  await later(5);
  assert.match(says(m), /Both payments are here/);
});

test('the last minutes: no code is given any more, so the panel goes, and the card says what becomes of the rest', async () => {
  shop.set('expired', { paymentsSeen: [seen('fee')], sale: { partsExpireAt: at(7) } });
  const m = await page();
  shows(m, 'agent');
  await later(115);
  shows(m, 'agent');
  await later(10);
  assert.equal(panel(m), undefined);
  assert.equal(m.find((n) => n.type === 'button' && /^Pay/.test(m.textOf(n))), undefined);
  assert.match(m.text(), /Junction41 takes no payment for this order any more\. What has arrived is owed back to you once it ends\./);
  assert.deepEqual(shop.asked, [['agent', 200]], 'and none was refused');
});

// ── What Junction41 refuses ─────────────────────────────────────────────────
const PASSES = ['LEG_SEEN', 'LEG_ALREADY_RECORDED', 'FEE_FIRST'];
const STAYS = ['SALE_NOT_SEALED', 'SELLER_REVOKED', 'JOB_FAILED', 'PAYMENT_RETRY_USED', 'INVALID_ADDRESS', 'A_NEW_ONE'];
test('a refusal when the panel opens: the words of Junction41 in place of a code', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  for (const refused of [...PASSES, ...STAYS]) {
    shop = open(saleJob('sealed'));
    shop.instead = (path) => (path.includes('payment-qr') ? [409, { error: { code: refused, message: `Words of ${refused}.` } }] : null);
    const m = await page({}, load);
    shows(m, null, refused);
    assert.match(says(m), new RegExp(`Words of ${refused}\\.`));
    // A payment that is on its way is news, and no error.
    assert.equal(alert(m), STAYS.includes(refused) ? `Words of ${refused}.` : undefined, refused);
    await later(60);
    assert.equal(shop.types.length > 1, PASSES.includes(refused), `${refused}: asked ${shop.types.length} times`);
    assert.ok(shop.types.length <= 5, refused);
    shop.instead = null;
    await later(15);
    shows(m, PASSES.includes(refused) ? 'fee' : null, `${refused} is over`);
    m.unmount();
  }
  shop = open(saleJob('sealed'));
  shop.instead = (path) => (path.includes('payment-qr') ? [404, {}] : null);
  assert.equal(alert(await page({}, load)), 'Junction41 answers with an error (HTTP_404).', 'a refusal without words');
});

test('a refusal while the code is on the screen: no code stays for a part that is paid, or over', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  for (const refused of [...PASSES, ...STAYS]) {
    shop = open(saleJob('sealed', { paymentsSeen: [seen('fee')] }));
    const m = await page({}, load);
    shows(m, 'agent');
    shop.instead = (path) => (path.includes('payment-qr') ? [409, { error: { code: refused, message: `Words of ${refused}.` } }] : null);
    shop.set('expired', { paymentsSeen: [seen('fee')] });
    await later(5);
    shows(m, null, refused);
    assert.match(says(m), new RegExp(`Words of ${refused}\\.`));
    m.unmount();
  }
});

test('a page that did not hear yet that a part is paid: it is told, reads the order, and goes on', async () => {
  shop.read = () => saleJob('sealed');
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  let reads = 0;
  const { reply } = shop;
  shop.reply = (path, init) => { if (path === '/v1/jobs/j-sale') reads += 1; return reply(path, init); };
  const m = await page();
  assert.match(says(m), /Words of LEG_SEEN\./);
  assert.equal(alert(m), undefined);
  assert.equal(reads, 2, 'once by itself, and at once again because of what it was told');
  shop.read = () => shop.order;
  await later(5);
  assert.match(says(m), SELLER);
  shows(m, 'agent');
});

test('a refusal reads the order again, as the page does it by then; trouble says nothing of the order', async () => {
  const load = await loadForMount('components/datasets/PaySalePanel.jsx', { stubs: STUBS });
  for (const [status, refused, reads] of [[409, 'LEG_SEEN', ['now']], [409, 'SALE_NOT_SEALED', ['now']], [503, 'DOWN', []]]) {
    const told = [];
    let refuse;
    shop.instead = (path) => (path.includes('payment-qr') ? new Promise((yes) => { refuse = () => yes([status, { error: { code: refused, message: 'No.' } }]); }) : null);
    const m = load({ job: shop.order, onUpdate: () => told.push('then'), onClose() {} });
    mounted.push(m);
    m.rerender({ job: shop.order, onUpdate: () => told.push('now'), onClose() {} });
    refuse();
    await flush();
    assert.deepEqual(told, reads, refused);
  }
});

test('a server in trouble, or none: the page says so and asks again, and a code that was there stays', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  const trouble = [[() => [503, {}], /Junction41 answers with an error \(HTTP_503\)\./], [() => [429, { error: { code: 'RATE_LIMITED', message: 'x' } }], /\(RATE_LIMITED\)/], [() => [401, { error: { code: 'UNAUTHORIZED', message: 'x' } }], /\(UNAUTHORIZED\)/], [() => { throw new TypeError('Failed to fetch'); }, /Junction41 can't be reached\./], [() => [200, null], /Junction41 can't be reached\./]];
  for (const [fails, words] of trouble) {
    shop = open(saleJob('sealed'));
    shop.instead = (path) => (path.includes('payment-qr') ? fails() : null);
    const m = await page({}, load);
    assert.match(says(m), words);
    assert.match(says(m), /This page goes on asking\./);
    shows(m, null);
    shop.instead = null;
    await later(15);
    shows(m, 'fee');
    assert.doesNotMatch(says(m), /goes on asking/);
    m.unmount();

    shop = open(saleJob('sealed', { paymentsSeen: [seen('fee')] }));
    const late = await page({}, load);
    shop.instead = (path) => (path.includes('payment-qr') ? fails() : null);
    shop.set('expired', { paymentsSeen: [seen('fee')] });
    await later(5);
    shows(late, 'agent', 'it can still be paid, for all that is known');
    assert.match(says(late), words);
    late.unmount();
  }
});

test('no news of the order while its payment is open: the panel says not to pay again, once, and it goes with an answer', async () => {
  const AWAY = /Can't reach Junction41\. If you have paid, don't pay again: it counts once it's found\./g;
  const m = await page();
  shows(m, 'fee');
  shop.instead = () => [502, {}];
  await later(5);
  assert.doesNotMatch(says(m), AWAY, 'once may be nothing');
  await later(5);
  assert.equal(says(m).match(AWAY).length, 1);
  assert.match(m.textOf(m.focus.elements.get(m.focus.scrolled.at(-1)).host), new RegExp(`^${AWAY.source}$`), 'it comes into view by itself: on a phone the code fills the screen');
  shows(m, 'fee', 'the code stays: it is still right for whoever has not paid');
  shop.instead = null;
  await later(5);
  assert.doesNotMatch(says(m), AWAY);

  // Neither the code nor the order: one sentence, not two.
  shop.set('expired', {});
  shop.instead = (path) => (path.includes('payment-qr') ? [503, {}] : null);
  await later(5);
  assert.match(says(m), /Junction41 answers with an error \(HTTP_503\)\. This page goes on asking\./);
  shop.instead = () => [503, {}];
  await later(10);
  assert.equal(says(m).match(AWAY).length, 1);
  assert.doesNotMatch(says(m), /goes on asking/);

  // What Junction41 has refused stays refused.
  shop.set('sealed', {});
  shop.instead = (path) => (path.includes('payment-qr') ? [409, { error: { code: 'SALE_NOT_SEALED', message: "Don't pay for it any more." } }] : null);
  await later(5);
  shop.instead = () => [503, {}];
  await later(10);
  assert.match(says(m), AWAY);
  assert.match(says(m), /Don't pay for it any more\./);

  // Both parts are here, and their confirmations are awaited.
  shop.set('sealed', { paymentsSeen: [seen('fee'), seen('labour')] });
  shop.instead = null;
  await later(5);
  assert.match(says(m), /Both payments are here/);
  shop.instead = () => [503, {}];
  await later(10);
  assert.equal(says(m).match(AWAY).length, 1);
});

test('no answer for a minute: not a word of the code, then not one of the order', async () => {
  shop.silent = (path) => path.includes('payment-qr');
  const m = await page();
  assert.match(says(m), /Getting the code…/);
  await later(60);
  assert.match(says(m), /Junction41 can't be reached\. This page goes on asking\./);
  assert.doesNotMatch(says(m), /Getting the code/);
  assert.ok(shop.types.length >= 2 && shop.types.length <= 4, shop.types.join());
  shop.silent = () => false;
  await later(30);
  shows(m, 'fee');

  // One read of the order hangs, as it does when a phone changes its network: those after it don't wait for it.
  let hung = 0;
  shop.silent = (path) => path === '/v1/jobs/j-sale' && hung++ === 0;
  await later(5);
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.match(says(m), SELLER);
});

test('after the hour no time is named that Junction41 has not said', async () => {
  shop.silent = (path) => path.includes('payment-qr');
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  for (const order of [saleJob('expired', { paymentsSeen: [seen('fee')] }), saleJob('sealed', { sale: { payBy: at(-1) } })]) {
    shop.order = order;
    const m = await page({}, load);
    assert.match(says(m), /Getting the code…/);
    assert.doesNotMatch(says(m), / left/);
    m.unmount();
  }
});

test('a link that is none of a wallet is never a code', async () => {
  shop.instead = (path) => (path.includes('payment-qr') ? [200, { data: { type: 'fee', address: 'R', amount: 1, deeplink: 'javascript:alert(1)' } }] : null);
  const m = await page();
  shows(m, null);
  assert.equal(alert(m), "This code can't be shown. Reload the page.");
});

// ── A payment that goes away ────────────────────────────────────────────────
test('a payment that Junction41 does not see any more is asked for again, with a word to look first', async () => {
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  const m = await page();
  shop.set('sealed');
  await later(5);
  assert.match(says(m), PLATFORM);
  assert.match(says(m), /Junction41 doesn't see your payment of the platform fee any more\. Look in your wallet first: if it's still there, don't pay again\. Open “I have paid, but it isn't shown here” above\./);
  assert.match(m.text(), /I have paid, but it isn't shown here What did you pay\?/, 'and that is there');
  shows(m, 'fee');
  shop.set('sealed', { paymentsSeen: [seen('fee'), seen('labour')] });
  await later(5);
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.match(says(m), SELLER);
  assert.match(says(m), /Junction41 doesn't see your payment to the seller any more\./);
  shows(m, 'agent');
  assert.deepEqual(shop.types, ['agent', 'fee', 'agent']);

  const other = await page(); // and a page that has not seen it there says nothing of it
  assert.doesNotMatch(says(other), /any more/);

  shop.read = () => saleJob('sealed'); // the order that is read and the invoice don't agree for a moment: one of them is told
  await later(5);
  assert.match(says(m), /Words of LEG_SEEN\./);
  assert.doesNotMatch(says(m), /any more/);
  shop.read = () => shop.order;
  m.unmount();

  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  const swapped = await page();
  shop.set('sealed', { paymentsSeen: [seen('labour')] });
  await later(5);
  assert.match(says(swapped), /your payment of the platform fee any more/, 'also when the other one comes at the same time');
});

// ── The confirmations ───────────────────────────────────────────────────────
test('how many confirmations, and how long that takes', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  const large = { ...BOUGHT_WHOLE, amount: 12 };
  for (const [over, words] of [
    [{ paymentsSeen: [seen('fee'), seen('labour')] }, 'Waiting for one confirmation, about a minute.'],
    [{ payment: { ...PAID, verified: false } }, 'Waiting for one confirmation, about a minute.'],
    [{ ...large, payment: { feeAmount: 0.6 }, paymentsSeen: [seen('fee', 3, 6), seen('labour', 0, 6)] }, 'Waiting for 6 confirmations, about 6 minutes.'],
    [{ ...large, payment: { feeAmount: 0.6 }, paymentsSeen: [seen('fee', 3, 6), seen('labour', 4, 6)] }, 'Waiting for 6 confirmations: 3 so far, about 3 minutes more.'],
    [{ ...large, payment: { feeAmount: 0.6 }, paymentsSeen: [seen('fee', 5, 6), seen('labour', 6, 6)] }, 'Waiting for 6 confirmations: 5 so far, about a minute more.'],
    [{ ...large, payment: { feeAmount: 0.6, platformFeeTxid: FEE_TX }, paymentsSeen: [seen('labour', 6, 6)] }, 'They are confirmed. This page goes on in a moment.'],
  ]) {
    shop = open(saleJob('sealed', over));
    const m = await page({}, load);
    assert.ok(says(m).includes(words), says(m));
    assert.match(says(m), /There's nothing left to pay\./);
    m.unmount();
  }
  shop = open(saleJob('sealed', { payment: PAID }));
  shop.instead = (path) => (path.includes('tiers') ? [503, {}] : null);
  const m = await page({}, await loadForMount(null, { source: SWAM, stubs: STUBS }));
  assert.match(says(m), /Waiting until they are confirmed\./);
});

// ── On the page ─────────────────────────────────────────────────────────────
test('what the wallet will show is on the page too, and that it is paid once', async () => {
  const m = await page();
  assert.match(says(m), /The code asks for 0\.00107 VRSCTEST, to RPlatform/);
  assert.match(says(m), /with the wallet that approved this order, and only once\./);
  // Junction41 looks every 30 seconds, and until it has seen a payment this code asks for it.
  const WAIT = /Have you paid\? Then wait, and don't pay again: Junction41 sees it after a minute or so, and this page goes on by itself\./;
  assert.match(says(m), WAIT);
  assert.ok(says(m).search(WAIT) < says(m).indexOf('The code asks for'), 'right below the code, where somebody who comes back from the wallet looks');
  shop.instead = () => [502, {}];
  await later(10);
  assert.doesNotMatch(says(m), WAIT, 'not while it cannot be reached: then it says that');
  assert.equal(codes(m).length, 1, 'the other form of the same request would be a second code for one payment');
});

test('nothing is asked for a page that nobody looks at; it goes on when they do', async () => {
  shop.instead = (path) => (path.includes('payment-qr') ? [503, {}] : null); // that is asked for again, every 15 seconds
  const m = await page();
  assert.equal(shop.types.length, 1);
  globalThis.document.visibilityState = 'hidden';
  await later(120);
  assert.equal(shop.types.length, 1);
  globalThis.document.visibilityState = 'visible';
  m.act(() => hears.forEach((fn) => fn()));
  await flush();
  assert.equal(shop.types.length, 2);
  m.rerender({ active: false });
  await later(120);
  assert.equal(shop.types.length, 2, 'another project is in front');
  m.rerender({ active: true });
  await later(15);
  assert.equal(shop.types.length, 3);
  m.unmount();
  assert.deepEqual([clock.active(), hears], [[], []], 'nothing goes on after it');
});

test('closed and opened again with the keyboard: the focus stays in the order', async () => {
  shop.set('expired');
  const m = await page();
  assert.equal(m.focus.scrolled.length, 0, 'nothing is open, so nothing moves');
  const at = () => { const n = m.focused(); return n && (n.props['aria-label'] ?? n.type); };
  m.focusOn(m.button('Pay'));
  m.click(m.button('Pay'));
  await flush();
  assert.equal(at(), 'div', 'what can be done with the order');
  m.focusOn(m.button('Close'));
  m.click(m.button('Close'));
  assert.equal(panel(m), undefined);
  assert.equal(at(), 'div');
  m.click(m.button('Pay'));
  await flush();
  m.focusOn(m.find((n) => n.type === 'a' && m.textOf(n) === 'Open in Verus Mobile'));
  shop.set('expired', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.equal(at(), 'Payment', 'the next step takes the focus of the one before it');
});

test('the panel comes into view when its code is there, and with each step; not under the hands of somebody who writes', async () => {
  let give;
  shop.instead = (path) => (path.includes('payment-qr') && !give ? new Promise((yes) => { give = () => yes(null); }).then(() => shop.invoice('fee')) : null);
  const m = await page();
  const times = () => m.focus.scrolled.length;
  const asking = times();
  assert.ok(asking > 0);
  give();
  await flush();
  shows(m, 'fee');
  assert.equal(times(), asking + 1, 'a code needs more room');
  await later(30);
  assert.equal(times(), asking + 1, 'and then it stays where somebody scrolls it to');
  shop.instead = (path) => (path.includes('payment-qr') ? [409, { error: { code: 'SALE_NOT_SEALED', message: 'This order has ended.' } }] : null);
  const refused = await page();
  assert.equal(refused.focus.scrolled.length, asking + 1, 'and so do the words of a refusal');
  refused.unmount();
  shop.instead = null;
  globalThis.document.activeElement = { tagName: 'TEXTAREA' };
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.equal(times(), asking + 1);
  globalThis.document.activeElement = globalThis.document.body;
  shop.set('sealed', { paymentsSeen: [seen('fee'), seen('labour')] });
  await later(5);
  assert.equal(times(), asking + 2);
});

test('a payment that is closed stays closed, until it is opened again or the page is', async () => {
  const m = await page();
  m.click(m.button('Close'));
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(10);
  assert.equal(panel(m), undefined);
  m.click(m.button('Pay the seller'));
  await flush();
  assert.match(says(m), SELLER);
  shop.set('released');
  await later(5);
  assert.equal(panel(m), undefined);
});

test('a payment that cannot be matched: the code goes, and comes back only for somebody who asks for it', async () => {
  const unclear = { paymentAmbiguities: [{ txid: OTHER_TX, legs: ['hire:j-sale'], reason: 'ambiguous' }] };
  const m = await page();
  shows(m, 'fee');
  shop.set('sealed', unclear);
  await later(5);
  assert.equal(panel(m), undefined, 'the fee was paid, and nobody knows it yet');
  assert.match(m.text(), /Don't pay again before support has answered\./);
  m.click(m.button('Pay, if support says so'));
  await flush();
  shows(m, 'fee');
  await later(10);
  shows(m, 'fee', 'it stays, as long as it is the same');
  shop.set('sealed', { ...unclear, paymentsSeen: [seen('fee')] });
  await later(5);
  shows(m, 'agent');
  m.click(m.button('Close'));
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.equal(panel(m), undefined, 'what was closed stays closed when it is sorted out');

  shop.set('sealed', unclear);
  await later(5);
  m.click(m.button('Pay, if support says so'));
  await flush();
  shows(m, 'fee');
  shop.set('closed', unclear);
  await later(5);
  assert.equal(panel(m), undefined, 'the order is over');

  shop.set('sealed', unclear);
  assert.equal(panel(await page()), undefined, 'nothing opens by itself');
  shop.set('sealed', { payment: PAID, ...unclear });
  assert.match(says(await page()), /Both payments are here/, 'with both here there is nothing to pay twice');
});

test('a payment that failed while its confirmations were awaited: that part once more, and no word about the wallet', async () => {
  shop.set('sealed', { paymentsSeen: [seen('fee'), seen('labour')] });
  const m = await page();
  assert.match(says(m), /Both payments are here/);
  const failed = { status: 'failed', failureReason: 'PAYMENT_DOUBLE_SPENT', payment: { platformFeeTxid: FEE_TX, hireDead: true } };
  shop.set('sealed', failed);
  await later(5);
  assert.match(says(m), SELLER);
  assert.match(says(m), /Your first payment of it failed, so it is paid once more\./);
  assert.doesNotMatch(says(m), /any more|still there/);
  shows(m, 'agent');
  assert.equal(panel(await page()), undefined, 'a page that opens now has that to say first');
  shop.set('sealed', { ...failed, paymentsSeen: [seen('labour')] });
  await later(5);
  assert.match(says(m), /Both payments are here Waiting for one confirmation/);
  shop.set('sealed', { ...failed, payment: { ...failed.payment, retryUsed: true } });
  await later(5);
  assert.equal(panel(m), undefined, 'there is no third time');
});

test('the seller is never shown a way to pay', async () => {
  globalThis.__viewer = { verusId: 'iSeller' };
  for (const over of [{}, { paymentsSeen: [seen('fee'), seen('labour')] }]) {
    shop = open(saleJob('sealed', over));
    assert.equal(panel(await page()), undefined);
    assert.deepEqual(shop.types, []);
  }
});
