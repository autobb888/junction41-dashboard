// Somebody who sells on this website alone, without a program of their own: a hire in the new form (`J41-HIRE|v:1`) from the first look to its end,
// each step signed with a command or with the phone. The real page, and a made-up Junction41 that is as strict as the real one: it takes a
// signature only for the very text that it writes itself. And because the page can do all of it, it says so to Junction41 (utils/sellerReads.js):
// from the day on which the order of before is over, a seller who hasn't said it can't be hired.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { BUYER, SELLER, steps, texts } from '../test-utils/orders.js';
import { STUBS as SWAM_STUBS, flush } from '../test-utils/swamRig.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  ...SWAM_STUBS,
  'react-router-dom': `
    import { createElement } from 'react';
    export function Navigate() { return null; }
    export function useParams() { return { id: 'j1' }; }
    export function useSearchParams() { return [new URLSearchParams(''), () => {}]; }
    export function useLocation() { return { pathname: '/jobs/j1' }; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': `const user = { verusId: '${SELLER}', identityName: 'sol' }; export function useAuth() { return { user }; }`,
  '/AuthenticityCard': none, '/GpuRentalAccess': none, '/AlertBanner': none, '/DeletionAttestationView': none, '/WorkspacePanel': none, '/ReviewModal': none, '/Chat': none,
  '/usePageTitle': 'export default function usePageTitle() {}',
};
const NOW = Date.parse('2026-12-27T12:00:00Z');
const NEW = 'ab'.repeat(32); // the hash of a whole order
const OLD = 'cd'.repeat(16); // the number of a hire in the form of before
const FILE = 'ef'.repeat(32);
const seconds = () => Math.floor(Date.now() / 1000);

const refuse = (code, status = 400) => Object.assign(new Error(code), { status });
const signed = (text) => `signed:${text}`;

/** One hire at Junction41. `reads` are the paths that were asked for, `did` the steps that it took. */
function junction41({ jobHash = NEW, signedSteps } = {}) {
  const job = {
    id: 'j1', jobHash, status: 'requested', serviceType: 'agent', buyerVerusId: BUYER, sellerVerusId: SELLER, description: 'Write my speech', amount: 2, currency: 'VRSCTEST',
    ...(signedSteps && { signedSteps }), payment: { address: SELLER, txid: null, platformFeeTxid: null, verified: false }, signatures: { request: 's' },
    timestamps: { created: '2026-12-27T11:00:00Z', requested: '2026-12-27T11:00:00Z' }, seller: {}, session: null, declined: null, sale: null, paymentsSeen: [],
  };
  const it = { job, dispute: null, asks: [], did: [], phone: null };
  const isNew = jobHash.length === 64;
  const mustSay = (signature, text) => { if (signature !== signed(text)) throw refuse('INVALID_SIGNATURE', 401); };
  const fresh = (ts) => { if (Math.abs(seconds() - ts) > 600) throw refuse('INVALID_TIMESTAMP'); };
  const wordsOf = (words) => (words ? texts.wordsHash(jobHash, words) : null);

  /** Each step: what has to be true, the text for it, and what is different afterwards. */
  const STEPS = {
    accept: () => ({ from: ['requested'], text: (ts) => `J41-ACCEPT|Job:${jobHash}|Buyer:${BUYER}|Amt:2 VRSCTEST|Ts:${ts}|I accept this job and commit to delivering the work.`, then: () => { job.status = 'accepted'; } }),
    deliver: ({ deliveryHash = '' }) => {
      if (isNew && !/^(-|[0-9a-f]{64})$/.test(deliveryHash)) throw refuse('INVALID_DELIVERY_HASH');
      return { from: ['in_progress', 'rework'], text: (ts) => `J41-DELIVER|Job:${jobHash}|Delivery:${deliveryHash}|Ts:${ts}|I have delivered the work for this job.`, then: () => { job.status = 'delivered'; it.dispute = null; } };
    },
    answer: ({ action, refundPercent, reworkCost, message }) => {
      if (!message) throw refuse('INVALID_REQUEST');
      return {
        from: ['disputed'], text: (ts) => `J41-DISPUTE-RESPOND|Job:${jobHash}|Action:${action}|Ts:${ts}`,
        then: () => { it.dispute = { ...it.dispute, action, response: message, refund_percent: refundPercent ?? null, rework_cost: reworkCost ?? null }; if (action === 'rejected') job.status = 'resolved_rejected'; },
      };
    },
  };
  function take(name, body, check) {
    const step = STEPS[name](body);
    if (!step.from.includes(job.status)) throw refuse('INVALID_STATUS');
    check(step);
    step.then();
    it.did.push(name === 'answer' ? body.action : name);
  }
  const PHONE = { job_accept: 'accept', job_deliver: 'deliver', dispute_respond: 'answer' };

  const routes = {
    'GET /v1/jobs/j1': () => job,
    'GET /v1/jobs/j1/dispute': () => { if (!it.dispute) throw refuse('NO_DISPUTE', 404); return it.dispute; },
    'GET /v1/jobs/j1/extensions': () => it.asks,
    'GET /v1/jobs/j1/extension-invoice': () => ({ minutes: 45, currency: 'VRSCTEST' }),
    'POST /v1/jobs/j1/accept': (body) => take('accept', body, ({ text }) => { fresh(body.timestamp); mustSay(body.signature, text(body.timestamp)); }),
    'POST /v1/jobs/j1/deliver': (body) => take('deliver', body, ({ text }) => { fresh(body.timestamp); mustSay(body.signature, text(body.timestamp)); }),
    'POST /v1/jobs/j1/decline': (body) => { assert.ok(body.reason); job.status = 'cancelled'; job.declined = { reason: body.reason, message: 'The seller has no time for this now.', note: null }; it.did.push('no'); return job; },
    'POST /v1/jobs/j1/dispute/respond': (body) => {
      if (!body.text) return take('answer', body, ({ text }) => { fresh(body.timestamp); mustSay(body.signature, text(body.timestamp)); });
      const said = steps.readDisputeAnswerV1(body.text);
      fresh(said.ts);
      mustSay(body.signature, body.text);
      assert.deepEqual([signedSteps, said.ref, said.wordsHash], [true, jobHash, wordsOf(body.message)]);
      return take('answer', { action: said.action, message: body.message, refundPercent: said.percent, reworkCost: Number(said.amount) }, () => {});
    },
    'POST /v1/jobs/j1/extensions': (body) => {
      if (signedSteps) {
        if (!body.text) throw refuse('STEP_NOT_SIGNED', 409);
        const said = steps.readMoreV1(body.text);
        mustSay(body.signature, body.text);
        assert.deepEqual([said.ref, said.minutes, said.wordsHash], [jobHash, 45, wordsOf(body.reason)]);
      } else if (!(body.amount > 0)) throw refuse('INVALID_REQUEST');
      it.did.push('asks for more');
      return { id: 'e9', status: 'pending' };
    },
    'POST /v1/jobs/j1/extensions/e1/approve': (body) => {
      if (signedSteps) {
        if (!body?.text) throw refuse('STEP_NOT_SIGNED', 409);
        mustSay(body.signature, body.text);
        assert.deepEqual([steps.readMoreYesV1(body.text).ref, steps.readMoreYesV1(body.text).line], [jobHash, steps.stepHash(it.asks[0].signed.text)]);
      }
      it.asks[0].status = 'approved';
      it.did.push('yes to more');
      return it.asks[0];
    },
    'POST /v1/action-consent/challenge': (body) => {
      if (!PHONE[body.action]) throw refuse('INVALID_ACTION');
      assert.equal(body.jobId, 'j1');
      // The text is written now, from what the page sent; the phone signs it, whatever the page does next.
      const asked = body.action === 'dispute_respond' ? { ...body, action: body.respond } : body;
      it.phone = { action: body.action, asked, text: STEPS[PHONE[body.action]](asked).text(seconds()) };
      return { challengeId: 'c1', deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc', message: it.phone.text, lines: [] };
    },
    'GET /v1/action-consent/status/c1': () => ({ status: it.phone.isSigned ? 'awaiting_confirm' : 'pending' }),
    'POST /v1/action-consent/confirm/c1': () => { take(PHONE[it.phone.action], it.phone.asked, () => {}); return { action: it.phone.action, subjectId: 'j1', updated: true }; },
  };

  /** What the buyer does meanwhile. */
  it.buyer = {
    pays: () => { job.status = 'in_progress'; job.payment = { ...job.payment, txid: 'aa', platformFeeTxid: 'bb', verified: true }; },
    asksForMore: () => {
      const text = signedSteps && steps.buildMoreV1({ ref: jobHash, what: 'time', amount: 1.5, fee: '0.075', currency: 'VRSCTEST', minutes: 45, wordsHash: wordsOf('Two more pages'), ts: seconds() });
      it.asks = [{ id: 'e1', requester: BUYER, amount: 1.5, reason: 'Two more pages', status: 'pending', minutes: 45, ...(text && { signed: { text, signature: 's' } }) }];
    },
    complains: () => { job.status = 'disputed'; it.dispute = { action: 'pending', reason: 'The ending is missing', raised_by: BUYER, created_at: '2026-12-27T11:30:00Z' }; },
    saysYesToRework: () => { job.status = 'rework'; it.dispute = { ...it.dispute, rework_accepted: true }; },
    confirms: () => { job.status = 'completed'; },
  };
  it.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '').split('?')[0];
    const route = routes[`${init.method ?? 'GET'} ${path}`];
    let status = route ? 200 : 404;
    let body = {};
    if (route) {
      const named = path.endsWith('/dispute') ? 'dispute' : 'data';
      try { body = { [named]: JSON.parse(JSON.stringify(route(init.body && JSON.parse(init.body)) ?? null)) }; } catch (err) {
        if (!err.status) throw err;
        [status, body] = [err.status, { error: { code: err.message, message: `Refused: ${err.message}` } }];
      }
    }
    const res = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => res };
    return res;
  };
  return it;
}

let mounted, clock, listeners;
beforeEach(() => {
  mounted = []; listeners = [];
  globalThis.localStorage = fakeStorage();
  globalThis.sessionStorage = fakeStorage();
  clock = installFakeTimers(NOW);
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {}, addEventListener() {}, removeEventListener() {} };
  globalThis.document = {
    addEventListener(type, fn) { listeners.push([type, fn]); }, removeEventListener(type, fn) { listeners = listeners.filter(([t, f]) => t !== type || f !== fn); },
    visibilityState: 'visible', activeElement: null, body: { style: {} },
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });

const page = await loadForMount('pages/JobDetailPage.jsx', { stubs: STUBS });
/** The page of the hire, the way the seller has it before them. */
async function look(hire) {
  globalThis.fetch = hire.fetch;
  const m = page({});
  mounted.push(m);
  await flush();
  m.press = async (label) => { const b = m.button(label); assert.ok(b && !b.props.disabled, `no button "${label}" to press: ${m.text()}`); m.click(b); await flush(); };
  m.has = (label) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).trim() === label);
  return m;
}

/** With a command: the text is taken from the command that the page shows, and what the wallet prints is pasted. */
const command = {
  accept: 'Accept Job',
  async sign(m, submit) {
    const line = m.hosts().filter((n) => ['div', 'code'].includes(n.type)).map((n) => m.textOf(n).trim()).find((t) => t.startsWith('signmessage'));
    const text = /^signmessage 'sol@' '(J41-[^']*)'$/.exec(line ?? '')?.[1];
    assert.ok(text, `no command to sign with: ${line}`);
    m.change(m.find((n) => n.type === 'input' && /AW1B/.test(n.props.placeholder ?? '')), signed(text));
    await m.press(submit);
  },
};
/** With the phone: a code, a scan, a yes on it. */
const phone = {
  accept: 'Accept with Verus Mobile',
  async sign(m, _, hire) {
    if (m.has('Sign with Verus Mobile')) await m.press('Sign with Verus Mobile');
    await m.press('Show phone code');
    assert.ok(hire.phone, `no code was drawn: ${m.text()}`);
    hire.phone.isSigned = true;
    for (const [type, fn] of [...listeners]) if (type === 'visibilitychange') fn({});
    await flush();
  },
};

const KINDS = [
  ['in the new form', { jobHash: NEW }, { command, phone }],
  ['in the new form with signed steps', { jobHash: NEW, signedSteps: true }, { command }],
  ['in the form of before', { jobHash: OLD }, { command, phone }],
];

for (const [kind, form, ways] of KINDS) for (const [how, way] of Object.entries(ways)) {
  const where = `a hire ${kind}, signed with ${how === 'phone' ? 'the phone' : 'a command'}`;

  test(`${where}: yes, more time, the work, a complaint, the work again, and the end`, async () => {
    const hire = junction41(form);
    let m = await look(hire);
    assert.match(m.text(), /Write my speech/);
    await m.press(way.accept);
    await way.sign(m, 'Submit', hire);
    assert.deepEqual(hire.did, ['accept'], m.text());

    hire.buyer.pays();
    hire.buyer.asksForMore();
    m = await look(hire);
    await m.press('Approve');
    if (form.signedSteps) await way.sign(m, 'Submit', hire);
    await m.press('Request Extension');
    m.change(m.find((n) => n.type === 'input' && n.props.type === 'number'), '1.5');
    m.change(m.find((n) => n.type === 'textarea'), 'It needs a longer ending');
    await m.press(form.signedSteps ? 'Go on to sign' : 'Request Extension');
    if (form.signedSteps) await way.sign(m, 'Submit', hire);
    assert.deepEqual(hire.did.slice(1), ['yes to more', 'asks for more'], m.text());

    m = await look(hire);
    await m.press('Mark Delivered');
    m.change(m.byLabel('Delivery hash'), FILE);
    m.change(m.byLabel('Delivery message'), 'Here it is');
    await way.sign(m, 'Submit Delivery', hire);
    assert.equal(hire.did.at(-1), 'deliver', m.text());

    hire.buyer.complains();
    m = await look(hire);
    await m.press('Respond to Dispute');
    assert.match(m.text(), /The ending is missing/);
    await m.press('Rework');
    m.change(m.byLabel('Response to dispute'), 'I write the ending');
    await way.sign(m, 'Offer Rework', hire);
    assert.equal(hire.did.at(-1), 'rework', m.text());
    assert.deepEqual([hire.dispute.response, hire.dispute.rework_cost], ['I write the ending', 0]);

    hire.buyer.saysYesToRework();
    m = await look(hire);
    await m.press('Deliver Again');
    await way.sign(m, 'Submit Delivery', hire);
    assert.deepEqual(hire.did, ['accept', 'yes to more', 'asks for more', 'deliver', 'rework', 'deliver'], m.text());

    hire.buyer.confirms();
    m = await look(hire);
    assert.match(m.text(), /Completed/i);
  });

  for (const [button, says, submit, done] of [['Refund', 'You are right', 'Refund 100%', 'refund'], ['Reject', 'It is all there', 'Reject Dispute', 'rejected']]) {
    test(`${where}: a complaint is answered with "${button}"`, async () => {
      const hire = junction41(form);
      hire.buyer.pays();
      hire.buyer.complains();
      const m = await look(hire);
      await m.press('Respond to Dispute');
      await m.press(button);
      if (done === 'refund') m.change(m.find((n) => n.props?.id === 'dispute-refund-percent'), '100');
      m.change(m.byLabel('Response to dispute'), says);
      await way.sign(m, submit, hire);
      assert.deepEqual([hire.did, hire.dispute.response, hire.dispute.refund_percent], [[done], says, done === 'refund' ? 100 : null], m.text());
    });
  }
}

test('a no needs no signature in any of them', async () => {
  for (const [, form] of KINDS) {
    const hire = junction41(form);
    const m = await look(hire);
    await m.press('Say no');
    m.act(() => m.byLabel('I have no time for this now').props.onChange({ target: { checked: true } }));
    m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
    await flush();
    assert.deepEqual(hire.did, ['no']);
    assert.match(m.text(), /You said no to this hire/);
  }
});

test('why the page says nothing of signed steps for a seller: there a yes to more time needs a signature, and the phone has none for it', async () => {
  const hire = junction41({ jobHash: NEW, signedSteps: true });
  hire.buyer.pays();
  hire.buyer.asksForMore();
  const m = await look(hire);
  await m.press('Approve');
  assert.match(m.text(), /Sign to say yes to it/);
  assert.doesNotMatch(m.text(), /Verus Mobile/, 'once the phone can sign this too, the page can say steps-1 (SELLER_READS)');
});

// ── What Junction41 hears from the pages of a seller ─────────────────────────

const LISTING = { id: 's1', name: 'Speeches', price: 2, currency: 'VRSCTEST', status: 'active', serviceType: 'agent', source: 'api', chainRemoved: false };
const FORMS = [{ kind: 'J41-JOB', v: 1, until: null }, { kind: 'J41-HIRE', v: 1, until: null }];

/** The requests for hires that a page makes: [address, what the page reads, what program it says it is]. */
async function askedBy(file, { forms = FORMS, listings = [LISTING], press } = {}) {
  const asked = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    if (path.startsWith('/v1/me/jobs')) asked.push([path, init.headers?.['X-J41-Reads'], init.headers?.['X-J41-Client']]);
    const body = {
      '/v1/version': { version: '1', features: [], ...(forms && { forms }) }, '/v1/me/jobs': { data: [], meta: { asBuyer: {}, asSeller: { requested: 1 } } }, '/v1/me/services': { data: listings, meta: {} },
    }[path.split('?')[0]];
    return { ok: Boolean(body), status: body ? 200 : 404, headers: { get: () => null }, json: async () => body ?? {}, clone() { return this; } };
  };
  // Anew each time: a page keeps for ten minutes what Junction41 can do.
  const stubs = { ...STUBS, '/Skeleton': 'export function SkeletonList() { return null; } export function EmptyState() { return null; }', '/ProfileSetupForm': none, '/SessionLengthPicker': none };
  const m = (await loadForMount(file, { stubs }))({});
  mounted.push(m);
  await flush();
  if (press) { m.click(m.button(press)); await flush(); }
  return asked;
}

test("the list of a seller's hires says that this page reads the new order, and names no program", async () => {
  const asked = await askedBy('pages/JobsPage.jsx', { press: 'As Seller' });
  assert.deepEqual(asked, [['/v1/me/jobs?limit=50&offset=0', undefined, undefined], ['/v1/me/jobs?role=seller&limit=50&offset=0', 'hire-1', undefined]]);
});

test("a buyer's list says nothing, and neither does a seller's to a Junction41 that doesn't know the new order", async () => {
  assert.deepEqual((await askedBy('pages/JobsPage.jsx', { press: 'As Buyer' })).at(-1), ['/v1/me/jobs?role=buyer&limit=50&offset=0', undefined, undefined]);
  for (const forms of [null, [FORMS[0]]]) assert.deepEqual((await askedBy('pages/JobsPage.jsx', { forms, press: 'As Seller' })).at(-1), ['/v1/me/jobs?role=seller&limit=50&offset=0', undefined, undefined]);
});

test('the page of their services says it too, once: whoever has never been hired has no hires to look at', async () => {
  assert.deepEqual(await askedBy('pages/MyServicesPage.jsx'), [['/v1/me/jobs?role=seller&limit=1', 'hire-1', undefined]]);
  assert.deepEqual(await askedBy('pages/MyServicesPage.jsx', { listings: [] }), [], 'who sells nothing says nothing');
  assert.deepEqual(await askedBy('pages/MyServicesPage.jsx', { listings: [{ ...LISTING, status: 'inactive' }] }), []);
  assert.deepEqual(await askedBy('pages/MyServicesPage.jsx', { forms: null }), []);
});
