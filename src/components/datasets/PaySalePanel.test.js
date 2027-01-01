// Paying an order for a dataset: first the platform fee, then the seller, then their confirmations. Mounted as the swam
// manager does it: the order is read from Junction41 again and again, and the steps follow what it says. The shop below
// refuses an invoice by the rules of the backend (src/jobs/dataset-sale.ts).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { at, BOUGHT_WHOLE, FEE_TX, NOW, OTHER_TX, PAID, saleJob, seen } from '../../test-utils/saleJobs.js';
import { codeOf, FEE_R, payCode, SELLER_R, testId } from '../../test-utils/payCodes.js';
import { RUN_BY } from '../../test-utils/runBy.js';
import { shortTime } from '../../utils/date.js';
import { makePayCodes } from '../../utils/makePayCode.js';
import { lastBlockOf } from '../../utils/payCode.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children }) { return createElement('a', { href: to }, children); }",
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  './CopyButton': none, './DeliveryPanel': none, './ExtensionPayGate': none, './SignCopyButtons': none, '/DisputeModal': none, '/CompletePhoneSign': none, './PaymentQR': none,
};
const SWAM = `
  import { createElement } from 'react';
  import { HireContext } from './context/HireContext';
  import { PausedContext } from './context/PausedContext';
  import { useJobSession } from './hooks/useJobSession';
  import JobActions from './components/JobActions';
  import SaleCard from './components/datasets/SaleCard';
  export default function Swam({ active = true, isOwn = false }) {
    const s = useJobSession('j-sale', { user: globalThis.__viewer, active });
    if (!s.job) return 'loading';
    return createElement(PausedContext.Provider, { value: !active }, createElement(HireContext.Provider, { value: { hire: isOwn ? {} : null, why: null, isOwn } },
      createElement(SaleCard, { job: s.job, onUpdate: s.refresh, away: s.away }),
      createElement(JobActions, { job: s.job, onUpdate: s.refresh, away: s.away, autoOpenPayment: s.autoOpenPayment, onAutoOpenConsumed: s.paymentOpened })));
  }`;
const TIERS = [{ maxAmountExclusive: 2, confirmations: 1 }, { minAmountInclusive: 2, maxAmountInclusive: 10, confirmations: 1 }, { minAmountExclusive: 10, confirmations: 6 }];
const CODES = { fee: payCode(FEE_R, 0.00107), agent: payCode(SELLER_R, 0.0214) };
/** The code of a part: 'fee' or 'agent', and 'older-…' for a wallet that reads no signed one. */
const code = (type) => CODES[type]?.genericRequestDeeplink ?? CODES[type.replace('older-', '')].deeplink;
const PLATFORM = /1 of 2: Junction41's fee, 0\.00107 VRSCTEST/;
const FAILED = /Your payment of it failed, so it is paid once more\./;
const SELLER = /2 of 2: the seller, 0\.0214 VRSCTEST/;

let shop, mounted, clock, limits, hears;
/** Each tab keeps its own things, and keeps them when its page is loaded again. */
const newTab = () => { globalThis.sessionStorage = fakeStorage(); };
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
  newTab();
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
      return [200, { data: { type, ...codeOf(self.order, `/?type=${type}`), ...(late && { late: { completeBy: new Date(end).toISOString(), message: 'The hour to pay is over, but you can still complete this order.' } }) } }];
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
test('from a sovagent that somebody runs for its owner, the second part is the owner\'s, in words and in the code', async () => {
  const hosted = { runBy: RUN_BY, payment: { address: RUN_BY.owner } };
  shop.set('sealed', { ...hosted, paymentsSeen: [seen('fee')] });
  const m = await page();
  assert.match(says(m), /2 of 2: the owner mia@, 0\.0214 VRSCTEST/);
  assert.equal(codes(m).length, 1);
  assert.ok(says(m).includes(`to ${RUN_BY.owner}`), says(m));
  assert.doesNotMatch(says(m), /the seller,|to the seller/);
  shop.set('sealed', { ...hosted, paymentsSeen: [seen('labour')] });
  await later(5);
  assert.match(says(m), /The payment to the owner mia@ is here\./);
  shop.set('sealed', { runBy: RUN_BY, paymentsSeen: [seen('fee')] });
  await later(5);
  assert.deepEqual(codes(m), [], 'the address of the sovagent itself is paid by nobody');
});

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
  assert.match(says(m), /Junction41's fee is here\./);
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
const t = (minutes) => shortTime(at(minutes));
test('until when to pay is a time, and not the minutes of a clock that may be wrong', async () => {
  const m = await page();
  assert.ok(says(m).includes(`Pay both parts before ${t(40)}.`), says(m));
  shop.silent = () => true;
  await later(90);
  assert.ok(says(m).includes(`Pay both parts before ${t(40)}.`));
  assert.doesNotMatch(says(m), / left\b/);
});

test('the hour ends between the two parts: the words of Junction41 come, and paying goes on', async () => {
  shop.set('sealed', { paymentsSeen: [seen('fee')], sale: { payBy: at(2) } });
  const m = await page();
  shows(m, 'agent');
  await later(115);
  assert.ok(says(m).includes(`Pay both parts before ${t(2)}.`), says(m));
  await later(10);
  assert.ok(says(m).includes(`Pay both parts before ${t(24 * 60 + 2 - 5)}.`), 'the stage follows a moment later, and until then no time that has passed is named');
  assert.doesNotMatch(m.text(), new RegExp(`before ${t(2)}`), 'on the card neither');
  shows(m, 'agent');
  assert.deepEqual(shop.types, ['agent']);
  shop.set('expired', { paymentsSeen: [seen('fee')], sale: { partsExpireAt: at(24 * 60 + 2) } });
  await later(5);
  assert.ok(says(m).includes(`The hour to pay is over, but you can still complete this order. Pay before ${t(24 * 60 + 2 - 5)}.`), says(m));
  assert.doesNotMatch(says(m), /Pay both parts/);
  shows(m, 'agent');
  await later(300);
  assert.deepEqual(shop.types, ['agent', 'agent'], 'once more for those words, and no more');
  shop.set('expired', { paymentsSeen: [seen('fee'), seen('labour')] });
  await later(5);
  assert.match(says(m), /Both payments are here/);
});

test('Junction41 is silent until the time to pay has passed: no code stays on the screen, and it comes back with an answer', async () => {
  shop.set('expired', { paymentsSeen: [seen('fee')], sale: { partsExpireAt: at(8) } }); // the last invoice is given at 3 minutes
  const m = await page();
  shows(m, 'agent');
  const { payUntil } = shop.read().sale;
  shop.instead = () => [502, {}];
  await later(170);
  shows(m, 'agent', 'a silence alone takes nothing away');
  await later(15);
  shows(m, null);
  assert.match(says(m), /The time to pay is probably over, so the code is gone\. It comes back if Junction41 still takes a payment\./);
  assert.match(says(m), /Can't reach Junction41\./);
  assert.doesNotMatch(says(m), /Pay before|can still complete|can't be shown|The code asks for/);
  // This computer's clock was wrong.
  shop.instead = (path) => (path === '/v1/jobs/j-sale' ? [200, { data: { ...shop.order, sale: { ...shop.order.sale, payUntil } } }] : null);
  await later(5);
  shows(m, 'agent', 'with an answer it is Junction41 that says what can be paid');
  assert.doesNotMatch(says(m), /probably over/);
});

test('silent before there was a code: nothing that has passed is named, and no code is said to be gone', async () => {
  shop.set('sealed', { sale: { payBy: at(8 - 24 * 60) } }); // and here too at 3 minutes
  shop.silent = (path) => path.includes('payment-qr');
  const m = await page();
  assert.match(says(m), /Pay both parts before/);
  shop.silent = () => true;
  await later(200);
  assert.match(says(m), /Can't reach Junction41\./);
  assert.doesNotMatch(says(m), /Pay both parts|probably over/);
});

test('the hour is over, and the order doesn\'t say so yet: one sentence on it, that of Junction41', async () => {
  shop.set('sealed', { sale: { payBy: at(-1) } });
  const m = await page();
  assert.match(says(m), /The hour to pay is over, but you can still complete this order/);
  assert.doesNotMatch(says(m), /Pay both parts/);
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
// Where the words of Junction41 aren't enough.
const OWN = {
  FEE_FIRST: "Junction41 doesn't see the payment of its fee at the moment, so there is no code for this part yet. This page looks again by itself.",
  SELLER_REVOKED: "The seller's VerusID has been revoked, so this order can't be paid. If you have paid Junction41's fee already, it is owed back to you when the order ends.",
};
const wordsOf = (refused) => OWN[refused] ?? `Words of ${refused}.`;
test('a refusal when the panel opens: the words of Junction41 in place of a code', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  for (const refused of [...PASSES, ...STAYS]) {
    shop = open(saleJob('sealed'));
    shop.instead = (path) => (path.includes('payment-qr') ? [409, { error: { code: refused, message: `Words of ${refused}.` } }] : null);
    const m = await page({}, load);
    shows(m, null, refused);
    assert.ok(says(m).includes(wordsOf(refused)), says(m));
    // A payment that is on its way is news, and no error.
    assert.equal(alert(m), STAYS.includes(refused) ? wordsOf(refused) : undefined, refused);
    assert.equal(/Pay both parts before/.test(says(m)), PASSES.includes(refused), `${refused}: nobody is told to pay what can't be paid`);
    await later(60);
    assert.equal(shop.types.length > 1, PASSES.includes(refused), `${refused}: asked ${shop.types.length} times`);
    assert.ok(shop.types.length <= 5, refused);
    shop.instead = null;
    await later(15);
    shows(m, PASSES.includes(refused) ? 'fee' : null, `${refused} is over`);
    m.unmount();
  }
});

test('a refusal that is none of Junction41 is asked again: a guard in between may say no once', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  for (const status of [403, 404]) {
    shop = open(saleJob('sealed'));
    shop.instead = (path) => (path.includes('payment-qr') ? [status, {}] : null);
    const m = await page({}, load);
    assert.ok(says(m).includes(`Junction41 answers with an error (HTTP_${status}). This page goes on asking.`), says(m));
    assert.equal(alert(m), undefined);
    shop.instead = null;
    await later(15);
    shows(m, 'fee');
    m.unmount();
  }
});

test('the fee is here for the order and not for the invoice: no two sentences say the opposite', async () => {
  shop.read = () => ({ ...saleJob('sealed', { paymentsSeen: [seen('fee')] }) });
  const m = await page();
  assert.match(says(m), SELLER);
  assert.ok(says(m).includes(OWN.FEE_FIRST), says(m));
  assert.doesNotMatch(says(m), /Junction41's fee is here|Words of/);
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(15);
  shows(m, 'agent');
  assert.match(says(m), /Junction41's fee is here\./);
});

test('another order in the same panel: never the code of the one before it', async () => {
  const load = await loadForMount('components/datasets/PaySalePanel.jsx', { stubs: STUBS });
  const props = (id) => ({ job: { ...shop.order, id }, onUpdate() {}, onClose() {} });
  const m = load(props('j-sale'), { focus: true });
  mounted.push(m);
  await flush();
  shows(m, 'fee');
  shop.instead = (path) => (path.startsWith('/v1/jobs/j-other/payment-qr') ? [500, {}] : null);
  m.rerender(props('j-other'));
  shows(m, null, 'before there is an answer');
  await flush();
  shows(m, null, 'and after one that brings none');
  assert.match(says(m), /HTTP_500/);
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
    assert.ok(says(m).includes(wordsOf(refused)), says(m));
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

test("the seller's address can't be told: no code and no error, and both parts go on by themselves once it is there", async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  const UNKNOWN = /The seller's address can't be checked at the moment, so you can't pay yet\. This page looks again by itself\./;
  for (const [part, over] of [['fee', {}], ['agent', { paymentsSeen: [seen('fee')] }]]) {
    shop = open(saleJob('sealed', over));
    const known = shop.read;
    const hidden = () => { const order = known(); return { ...order, payment: { ...order.payment, address: null, addressUnknown: true } }; };
    shop.read = hidden;
    shop.instead = (path) => (path.includes('payment-qr') ? [503, { error: { code: 'RPC_UNAVAILABLE', message: 'x' } }] : null);
    const m = await page({}, load);
    assert.match(says(m), UNKNOWN);
    assert.doesNotMatch(says(m), /answers with an error|Getting the code|doesn't match/);
    shows(m, null);
    shop.read = known;
    shop.instead = null;
    await later(20);
    shows(m, part);
    assert.doesNotMatch(says(m), UNKNOWN);
    shop.read = hidden; // and it goes again with a code on the screen
    await later(10);
    assert.match(says(m), UNKNOWN);
    assert.equal(alert(m), undefined);
    shows(m, null);
    m.unmount();
  }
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
    assert.doesNotMatch(says(m), new RegExp(`before (${t(-1)}|${t(-60)})`));
    m.unmount();
  }
});

test('a link that is none of a wallet is never a code', async () => {
  for (const [deeplink, words] of [['javascript:alert(1)', "This payment code doesn't match your order. Don't pay. Reload the page."], [null, "This code can't be shown. Reload the page."]]) {
    shop.instead = (path) => (path.includes('payment-qr') ? [200, { data: { type: 'fee', address: 'R', amount: 1, deeplink } }] : null);
    const m = await page();
    shows(m, null);
    assert.equal(alert(m), words);
    m.unmount();
  }
});

// ── A payment that goes away ────────────────────────────────────────────────
test('a payment that Junction41 does not see any more is asked for again, with a word to look first', async () => {
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  const m = await page();
  shop.set('sealed');
  await later(5);
  assert.match(says(m), PLATFORM);
  assert.match(says(m), /Junction41 doesn't see your payment of its fee any more\. Another order of yours at the same price may have it: if that one shows it, pay this one too\. If not, look in your wallet first: if it's still there, don't pay again\. Open “I have paid, but it isn't shown here” above\./);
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

  newTab();
  const other = await page(); // and a tab that has not seen it there says nothing of it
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
  assert.match(says(swapped), /your payment of its fee any more/, 'also when the other one comes at the same time');
});

/** Tells of a payment in the card, above the panel. */
async function report(m, txid) {
  m.change(m.byLabel('Transaction'), txid);
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await flush();
}

test('two orders at one price: a payment that has counted for the other one is said to, and this one is paid', async () => {
  shop.set('sealed', { paymentsSeen: [seen('fee')] }); // it is shown on both until one of them has it
  const m = await page();
  shop.set('sealed');
  await later(5);
  leave(m); // to look in the wallet, as the page says
  assert.match(says(m), /any more\. Another order of yours/);
  shop.instead = (path) => (path.endsWith('/platform-fee') ? [409, { error: { code: 'TXID_ALREADY_USED', message: 'This transaction ID is already used by another job' } }] : null);
  await report(m, FEE_TX);
  assert.equal(alert(m), 'This payment has counted for another order, and a payment counts only once. This order still needs one of its own.');
  assert.doesNotMatch(says(m), /any more/, 'nothing here says the opposite');
  assert.equal(waits(m), 'above', 'the one for this order may be on its way');
  shows(m, 'fee');
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.match(says(m), SELLER);
  assert.equal(alert(m), undefined, 'and that goes when it is paid');
});

// ── Back from the wallet ────────────────────────────────────────────────────
const WAIT = /Have you paid\? Then wait, and don't pay again: Junction41 sees it after a minute or so, and this page goes on by itself\./;
/** The page is left for the wallet, and looked at again. */
function leave(m) {
  for (const state of ['hidden', 'visible']) { globalThis.document.visibilityState = state; m.act(() => hears.forEach((fn) => fn())); }
}
/** Where the word to wait stands: 'above' the button to the wallet and the code, 'below' them, or null. */
function waits(m) {
  const all = m.hosts(panel(m));
  const places = all.flatMap((n, i) => (n.type === 'p' && WAIT.test(m.textOf(n)) ? [i] : []));
  assert.ok(places.length <= 1, 'once');
  if (places.length === 0) return null;
  const code = [all.findIndex((n) => n.props['data-qr']), all.findIndex((n) => n.type === 'a')];
  return code.every((i) => i === -1 || places[0] < i) ? 'above' : 'below';
}
const kept = () => Object.entries(globalThis.sessionStorage).filter(([name]) => name.includes('went'));
const toWallet = (m) => m.click(m.find((n) => n.type === 'a' && m.textOf(n) === 'Open in Verus Mobile'));

test('after the wallet the word to wait stands above its button, also when the phone loads the page again, until the part is here', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  let m = await page({}, load);
  assert.equal(waits(m), 'below');
  assert.deepEqual(kept(), []);
  toWallet(m);
  assert.equal(waits(m), 'above');
  assert.deepEqual(kept(), [['j41-payment-went:j-sale:fee', '1']], 'the order, the part, and no more');
  m.unmount();
  m = await page({}, load);
  assert.equal(waits(m), 'above', 'the page was loaded again');
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.match(says(m), SELLER);
  assert.equal(waits(m), 'below', 'nobody has paid this part yet');
  assert.deepEqual(kept(), []);
  shop.set('sealed');
  await later(5);
  assert.equal(waits(m), 'below', 'nor is it said of the fee again when that goes away');
});

test('the page was hidden while a code was on it: the same, for another wallet or a phone beside the computer', async () => {
  shop.silent = (path) => path.includes('payment-qr');
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  let m = await page({}, load);
  leave(m);
  assert.equal(waits(m), null, 'there was nothing yet to pay with');
  m.unmount();
  shop.silent = () => false;
  m = await page({}, load);
  leave(m);
  assert.equal(waits(m), 'above');
  m.click(m.button('Close'));
  m.click(m.button('Pay'));
  await flush();
  assert.equal(waits(m), 'above', 'closed and opened again');
  m.unmount();
  assert.deepEqual(hears, [], 'nothing listens after it');
  newTab();
  globalThis.document.visibilityState = 'hidden'; // opened in the background, and looked at now
  m = await page({}, load);
  globalThis.document.visibilityState = 'visible';
  m.act(() => hears.forEach((fn) => fn()));
  assert.equal(waits(m), 'below', 'another tab');
});

test('back from the wallet there is always a word to wait: without a code, in trouble, and on an order whose hour is over', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  toWallet(await page({}, load));
  mounted[0].unmount();
  for (const instead of [() => new Promise(() => {}), () => [503, {}]]) {
    shop.instead = (path) => (path.includes('payment-qr') ? instead() : null);
    const m = await page({}, load);
    shows(m, null);
    assert.equal(waits(m), 'above');
    m.unmount();
  }
  shop.instead = null;
  shop.set('expired');
  const late = await page({}, load);
  assert.equal(panel(late), undefined, 'this one opens by a press');
  assert.match(late.text(), /Pay before .*: both payments must be confirmed by .*\. Just paid\? Wait a minute: it shows up here\./);
  late.click(late.button('Pay'));
  await flush();
  assert.equal(waits(late), 'above');

  // What Junction41 says of the payment itself takes its place, and so does that it can't be reached.
  for (const code_ of ['LEG_SEEN', 'SALE_NOT_SEALED']) {
    shop.instead = (path) => (path.includes('payment-qr') ? [409, { error: { code: code_, message: 'No.' } }] : null);
    const m = await page({}, load);
    m.click(m.button('Pay'));
    await flush();
    assert.equal(waits(m), null, code_);
    m.unmount();
  }
  shop.instead = () => [502, {}];
  await later(10);
  assert.equal(waits(late), null);
  assert.match(says(late), /If you have paid, don't pay again/);
});

test('a browser that keeps nothing: the payment goes on, and the page remembers as long as it is there', async () => {
  const refuses = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  for (const storage of [undefined, refuses, fakeStorage(() => true)]) {
    globalThis.sessionStorage = storage;
    shop = open(saleJob('sealed'));
    const m = await page({}, await loadForMount(null, { source: SWAM, stubs: STUBS }));
    toWallet(m);
    assert.equal(waits(m), 'above');
    shop.set('sealed', { paymentsSeen: [seen('fee')] });
    await later(5);
    shows(m, 'agent');
    assert.equal(waits(m), 'below', 'of the next part');
    shop.set('sealed');
    await later(5);
    assert.equal(waits(m), 'below', 'the fee was there, so nobody is on the way with it');
    assert.match(says(m), /Junction41 doesn't see your payment of its fee any more\./);
    m.unmount();
  }
});

test('what is here is remembered while the payment is closed too', async () => {
  const load = await loadForMount(null, { source: SWAM, stubs: STUBS });
  const m = await page({}, load);
  toWallet(m);
  m.click(m.button('Close'));
  shop.set('sealed', { paymentsSeen: [seen('fee')] });
  await later(5);
  assert.deepEqual(kept(), [], 'it has arrived');
  shop.set('sealed');
  await later(5);
  m.click(m.button('Pay'));
  await flush();
  assert.match(says(m), /Junction41 doesn't see your payment of its fee any more\./);
  assert.equal(waits(m), 'below');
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
// ── Junction41's part with an amount of its own ─────────────────────────────
const LAST = 1400090;
/** Junction41's answer to pay-number, for the fee of 0.00107 with the number 42. */
const numbered = (over) => [200, { data: { address: FEE_R, currency: 'VRSCTEST', amount: 0.00107042, number: 42, reason: null, payUntil: at(60), lastBlock: LAST, ...over } }];
const ownCode = (lastBlock = LAST) => makePayCodes({ address: FEE_R, amountSats: 107_042, lastBlock }, 'VRSCTEST');
const isNumber = (path) => path.endsWith('/pay-number');
const numbersAsked = () => shop.posts.filter(([path]) => isNumber(path));
const first = ({ genericRequestDeeplink, deeplink }) => genericRequestDeeplink ?? deeplink;

test("Junction41's part of an order asks for an amount of its own, sealed or not: in the link, both codes and the words", async () => {
  for (const isOwn of [false, true]) {
    shop = open(saleJob('sealed'));
    shop.instead = (path) => (isNumber(path) ? numbered() : null);
    const m = await page({ isOwn });
    assert.deepEqual([codes(m), wallet(m)], [[first(ownCode())], first(ownCode())], `sealed: ${isOwn}`);
    assert.ok(says(m).includes('The code asks for 0.00107042 VRSCTEST'), says(m));
    assert.ok(says(m).includes(FEE_R));
    assert.match(says(m), /Junction41's part can come from any wallet, also from an exchange or a private address\./);
    assert.match(says(m), /Exactly this amount has to arrive, in a payment of its own\. The last digits show that it's yours\./);
    assert.doesNotMatch(says(m), /wallet that approved this order/);
    assert.match(says(m), /Pay both parts before /, 'the hour to pay stays');
    m.click(m.button('Other wallet?'));
    assert.deepEqual(codes(m), [ownCode().deeplink], 'the other wallet pays the same amount');
    assert.deepEqual(numbersAsked(), [['/v1/jobs/j-sale/pay-number', {}]]);

    shop.set('sealed', { paymentsSeen: [seen('fee')] });
    await later(5);
    assert.match(says(m), SELLER);
    assert.match(says(m), /The code asks for 0\.0214 VRSCTEST.*Pay with the wallet that approved this order, and only once\./);
    await later(11 * 60);
    assert.equal(numbersAsked().length, 1, "the seller's part has no number");
    m.unmount();
  }
});

test('the code with the own amount ends at the earlier of the two last blocks', async () => {
  for (const [number, invoice, ends] of [[LAST, LAST - 30, LAST - 30], [LAST - 30, LAST, LAST - 30], [LAST, null, LAST]]) for (const isOwn of [false, true]) {
    shop = open(saleJob('sealed'));
    shop.instead = (path) => (isNumber(path) ? numbered({ lastBlock: number })
      : path.includes('payment-qr') ? [200, { data: { type: 'fee', ...payCode(FEE_R, 0.00107, { lastBlock: invoice }) } }] : null);
    const m = await page({ isOwn });
    assert.equal(lastBlockOf({ genericRequestDeeplink: codes(m)[0] }), ends, `${number} ${invoice} ${isOwn}`);
    m.unmount();
  }
});

test('while the own amount is on its way no code is shown; where there is none it is the plain one', async () => {
  for (const nothing of [[404, {}], [503, {}], numbered({ amount: 0.00107, number: null, lastBlock: null }), numbered({ amount: 0.5 })]) {
    shop = open(saleJob('sealed'));
    let answer;
    const waits = new Promise((done) => { answer = done; });
    shop.instead = (path) => (isNumber(path) ? waits : null);
    const m = await page();
    assert.deepEqual([codes(m), wallet(m), alert(m)], [[], undefined, undefined]);
    assert.match(says(m), /Getting the code…/);
    assert.doesNotMatch(says(m), /The code asks for/);
    answer(nothing);
    await flush();
    shows(m, 'fee');
    assert.match(says(m), /The code asks for 0\.00107 VRSCTEST.*Pay with the wallet that approved this order, and only once\./);
    m.unmount();
  }
});

test('an own amount that is refused: the words of Junction41 once, and no code', async () => {
  const refusal = [409, { error: { code: 'SOMETHING_NEW', message: 'This order takes no payment now.' } }];
  for (const both of [false, true]) {
    shop = open(saleJob('sealed'));
    shop.instead = (path) => (isNumber(path) || (both && path.includes('payment-qr')) ? refusal : null);
    const m = await page();
    shows(m, null);
    assert.equal(says(m).split('This order takes no payment now.').length, 2, says(m));
    assert.doesNotMatch(says(m), /Getting the code|can't be shown|The code asks for/);
    m.unmount();
  }
});

test('without an invoice, or when the order is over, no code with an own amount stands there either', async () => {
  shop.instead = (path) => (isNumber(path) ? numbered() : path.includes('payment-qr') ? [409, { error: { code: 'SALE_NOT_SEALED', message: 'This order is over.' } }] : null);
  const m = await page();
  shows(m, null);
  assert.match(says(m), /This order is over\./);
});

// ── On the page ─────────────────────────────────────────────────────────────
test('what the wallet will show is on the page too, and that it is paid once', async () => {
  const m = await page();
  assert.ok(says(m).includes(`The code asks for 0.00107 VRSCTEST, to ${FEE_R}`));
  assert.match(says(m), /with the wallet that approved this order, and only once\./);
  // Junction41 looks every 30 seconds, and until it has seen a payment this code asks for it.
  assert.match(says(m), WAIT);
  assert.ok(says(m).search(WAIT) < says(m).indexOf('The code asks for'), 'right below the code, where somebody who comes back from the wallet looks');
  shop.instead = () => [502, {}];
  await later(10);
  assert.doesNotMatch(says(m), WAIT, 'not while it cannot be reached: then it says that');
  assert.equal(codes(m).length, 1, 'the other form of the same request would be a second code for one payment');
});

test('for a wallet that cannot read the signed code the older one takes its place, for the same payment; without a signed one it is the code', async () => {
  const m = await page();
  shows(m, 'fee', 'the signed one first');
  m.click(m.button('Other wallet?'));
  shows(m, 'older-fee', 'instead of it, never beside it');
  assert.match(says(m), /It asks for the same payment\. Pay only once\./);
  assert.ok(says(m).includes(`The code asks for 0.00107 VRSCTEST, to ${FEE_R}`));
  m.click(m.button('Back to the first code'));
  shows(m, 'fee', 'and back');

  shop.instead = (path) => (path.includes('payment-qr') ? [200, { data: { type: 'fee', ...CODES.fee, genericRequestDeeplink: null } }] : null);
  const bare = await page();
  shows(bare, 'older-fee', 'Junction41 could not sign one');
  assert.doesNotMatch(says(bare), /Other wallet\?/);
});

test('a code that asks for anything else than this order is not shown, for either part, whether the answer owns up to it or not', async () => {
  for (const [part, over] of [['fee', {}], ['agent', { payment: { platformFeeTxid: FEE_TX, platformFeeVerified: true } }]]) {
    const { address, amount } = CODES[part];
    for (const [what, wrong] of Object.entries({ 'a satoshi more': payCode(address, amount + 1e-8), 'another address': payCode(testId('somebody else'), amount), 'the other part': CODES[part === 'fee' ? 'agent' : 'fee'], 'another signer': payCode(address, amount, { signer: testId('signer'), lastBlock: 1400090 }) })) for (const beside of [{ address, amount }, {}]) {
      shop = open(saleJob('sealed', over));
      shop.instead = (path) => (path.includes('payment-qr') ? [200, { data: { type: part, ...wrong, ...beside } }] : null);
      const m = await page();
      shows(m, null, `${part}: ${what}`);
      assert.match(says(m), /This payment code doesn't match your order\. Don't pay\. Reload the page\./, `${part}: ${what}`);
      assert.doesNotMatch(says(m), /The code asks for|This code can't be shown/, `${part}: ${what}`);
      m.unmount();
    }
  }
});

test('a code with an end is asked for again every 10 minutes; one that came out wrong takes the shown one away', async () => {
  const { address, amount } = CODES.fee;
  const code = (lastBlock) => payCode(address, amount, { lastBlock });
  let now = [200, { data: { type: 'fee', ...code(1400090) } }];
  shop.instead = (path) => (path.includes('payment-qr') ? now : null);
  const m = await page();
  assert.deepEqual(codes(m), [code(1400090).genericRequestDeeplink]);
  now = [200, { data: { type: 'fee', ...code(1400100) } }];
  await later(9 * 60);
  assert.equal(shop.types.length, 1);
  await later(75);
  assert.deepEqual([shop.types.length, codes(m)], [2, [code(1400100).genericRequestDeeplink]]);
  now = [503, {}];
  await later(10 * 60 + 15);
  assert.deepEqual(codes(m), [code(1400100).genericRequestDeeplink], 'no answer: the code stays');
  now = [500, { error: { code: 'PAY_CODE_MISMATCH', message: 'x' } }];
  await later(30);
  assert.deepEqual(codes(m), []);
  assert.match(says(m), /You can't pay right now: .* Don't pay another way\. This page goes on asking\./);
  now = [200, { data: { type: 'fee', ...code(1400130) } }];
  await later(30);
  assert.deepEqual(codes(m), [code(1400130).genericRequestDeeplink]);
});

test('any price: the code of each part is shown, and what it asks for is what the order says', async () => {
  for (const amount of [0.001, 1.23456789, 0.0333333, 87.6543219]) for (const [part, over] of [['fee', {}], ['agent', { platformFeeTxid: FEE_TX, platformFeeVerified: true }]]) {
    const feeAmount = Math.round(amount * 0.05 * 1e8) / 1e8;
    shop = open(saleJob('sealed', { amount, payment: { feeAmount, ...over } }));
    const m = await page();
    assert.deepEqual(codes(m), [codeOf(shop.order, `/?type=${part}`).genericRequestDeeplink], `${part} of ${amount}`);
    m.unmount();
  }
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

test('a payment to the seller that fits two orders: the button says what paying the fee means, and the seller has no code', async () => {
  const unclear = { paymentAmbiguities: [{ txid: seen('labour').txid, legs: ['hire:a', 'hire:j-sale'], reason: 'ambiguous', message: 'Two of your orders cost the same.' }] };
  shop.set('sealed', { ...unclear, paymentsSeen: [seen('labour')] });
  const m = await page();
  m.click(m.button("This was the one I meant: pay Junction41's fee"));
  await flush();
  shows(m, 'fee');
  assert.doesNotMatch(says(m), /Pay both parts/);
  shop.set('sealed', { ...unclear, paymentsSeen: [seen('labour'), seen('fee')] });
  await later(5);
  assert.equal(panel(m), undefined);
  assert.doesNotMatch(m.text(), /Both payments are here|nothing left to pay/);
});

test('a payment that failed while its confirmations were awaited: that part once more, and no word about the wallet', async () => {
  shop.set('sealed', { paymentsSeen: [seen('fee'), seen('labour')] });
  const m = await page();
  assert.match(says(m), /Both payments are here/);
  const died = { payment: { platformFeeTxid: FEE_TX, hireDead: true, part: 'seller' } };
  shop.set('sealed', died);
  await later(5);
  assert.match(says(m), SELLER);
  assert.doesNotMatch(says(m), /any more|still there/);
  assert.match(says(m), FAILED);
  shows(m, 'agent');
  assert.equal(panel(await page()), undefined, 'a page that opens now has that to say first');
  shop.set('sealed', { ...died, paymentsSeen: [seen('labour')] });
  await later(5);
  assert.match(says(m), /Both payments are here Waiting for one confirmation/);
});

test('a payment failed: the words stand at the part that it was', async () => {
  // [whose part died, what is on its way, the part that is asked for, and whether that is the one that failed]
  for (const [part, paymentsSeen, asked, failed] of [['fee', [], PLATFORM, true], [null, [], PLATFORM, true], [null, [seen('fee')], SELLER, true], ['fee', [seen('fee')], SELLER, false], ['seller', [], PLATFORM, false]]) {
    newTab();
    shop.set('sealed', { payment: { hireDead: true, part }, paymentsSeen });
    const m = await page();
    if (!panel(m)) { m.click(m.button(paymentsSeen.length > 0 ? 'Pay the seller' : 'Pay')); await flush(); }
    assert.match(says(m), asked);
    assert.equal(FAILED.test(says(m)), failed, `${part}, ${paymentsSeen.length}`);
    if (failed) assert.doesNotMatch(says(m), /Pay both parts/, 'the card has the time, and it is another one');
  }
  // The seller's part failed, and the fee goes away again: that may still be on its way.
  newTab();
  const died = { payment: { hireDead: true, part: 'seller' } };
  shop.set('sealed', { ...died, paymentsSeen: [seen('fee')] });
  const m = await page();
  m.click(m.hosts().findLast((n) => n.type === 'button' && m.textOf(n).trim() === 'Pay the seller'));
  await flush();
  assert.match(says(m), FAILED);
  shop.set('sealed', died);
  await later(5);
  assert.match(says(m), PLATFORM);
  assert.match(says(m), /Junction41 doesn't see your payment of its fee any more/);
});

test('the seller is never shown a way to pay', async () => {
  globalThis.__viewer = { verusId: 'iSeller' };
  for (const over of [{}, { paymentsSeen: [seen('fee'), seen('labour')] }]) {
    shop = open(saleJob('sealed', over));
    assert.equal(panel(await page()), undefined);
    assert.deepEqual(shop.types, []);
  }
});

test('above the code of each part it says who gets the money, and who alone can send it back', async () => {
  shop.set('sealed');
  const m = await page();
  if (!panel(m)) { m.click(m.button('Pay')); await flush(); }
  assert.match(says(m), /^1 of 2: Junction41's fee.* You pay the seller directly\. Junction41 never holds that money, so only the seller can send it back\./);
  assert.ok(m.hosts().findIndex((n) => /^You pay the seller directly/.test(m.textOf(n).trim()) && n.type === 'p') < m.hosts().findIndex((n) => n.props['data-qr']));
});
