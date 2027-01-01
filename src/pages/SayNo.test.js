// The seller says no to a hire that they haven't taken, or that nobody has paid, on its page and in the list, and what both sides see afterwards. The real parts, a made-up server.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';
import { at, sealedJob } from '../test-utils/sealedJobs.js';
import { STUBS as SWAM_STUBS, flush } from '../test-utils/swamRig.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  ...SWAM_STUBS,
  'react-router-dom': `
    import { createElement } from 'react';
    export function Navigate() { return null; }
    export function useParams() { return { id: 'j1' }; }
    export function useSearchParams() { return [new URLSearchParams(globalThis.__search), () => {}]; }
    export function useLocation() { return { pathname: '/jobs/j1' }; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': "export function useAuth() { return { user: { verusId: globalThis.__me, identityName: 'me' } }; }",
  '/AuthenticityCard': none, '/GpuRentalAccess': none, '/AlertBanner': none, '/DeletionAttestationView': none, '/WorkspacePanel': none, '/ReviewModal': none, '/Chat': none,
  '/usePageTitle': 'export default function usePageTitle() {}',
};
const PAGE = 'pages/JobDetailPage.jsx';
const LIST = 'pages/JobsPage.jsx';
const WHY = 'The seller has no time for this now. Try again later, or look for another seller.';
const { sealed: _, hire: __, ...plain } = sealedJob();
const UNPAID = { address: 'iPay', txid: null, platformFeeTxid: null, verified: false };
const job = (over = {}) => ({ ...plain, description: 'Write my speech', status: 'requested', sellerVerusId: 'iMe', buyerVerusId: 'iBuyer', declined: null, sale: null, paymentsSeen: [], timestamps: { created: at(0), requested: at(0) }, ...over, payment: { ...UNPAID, ...over.payment } });
const NO = { reason: 'no_time', message: WHY, note: 'Back on Monday' };
const declined = (over) => job({ status: 'cancelled', declined: NO, signatures: { request: 's', acceptance: 's' }, ...over });

const LEG = { legId: 'hire:j1', kind: 'hire', why: 'declined', jobId: 'j1', buyerVerusId: 'iBuyer', payAddress: 'RSender', amount: 2, currency: 'VRSC', claimId: null };

let mounted, clock, server, onNo, noes, reads, legs;
beforeEach(() => {
  mounted = []; noes = []; reads = 0; legs = [];
  globalThis.localStorage = fakeStorage();
  globalThis.sessionStorage = fakeStorage();
  globalThis.__me = 'iMe'; globalThis.__search = '';
  clock = installFakeTimers(new Date(at(30)).getTime());
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {}, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  onNo = (body) => { server = declined({ declined: { ...NO, reason: body.reason, note: body.note ?? null } }); return [200, { data: server }]; };
  globalThis.fetch = async (url, init = {}) => {
    const [path, query] = String(url).replace(/^.*(?=\/v1)/, '').split('?');
    const wanted = new URLSearchParams(query).get('status');
    const answer = async () => {
      if (path === '/v1/jobs/j1/decline') { const body = JSON.parse(init.body); noes.push([init.method, body]); return onNo(body); }
      if (path === '/v1/jobs/j1') { reads += 1; return [200, { data: server }]; }
      if (path === '/v1/me/jobs') { reads += 1; return [200, { data: !wanted || wanted === server.status ? [server] : [], meta: { asBuyer: {}, asSeller: { [server.status]: 1 } } }]; }
      if (path === '/v1/me/stranded-refunds') return [200, { data: legs, meta: { nextCursor: null } }];
      return [404, {}];
    };
    const [status, body] = await answer();
    return { ok: status < 400, status, headers: { get: () => null }, json: async () => body };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });

async function open(hire, file = PAGE) {
  server = hire;
  const m = (await loadForMount(file, { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  if (file === LIST) m.click(m.find((n) => n.props?.role === 'button' && n.props['aria-expanded'] === false));
  await flush();
  m.says = () => m.text().replace(/\s+/g, ' ');
  m.has = (label) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).trim() === label);
  m.press = async (label) => { m.click(m.button(label)); await flush(); };
  m.pick = (label) => m.act(() => m.byLabel(label).props.onChange({ target: { checked: true } }));
  m.send = async () => { m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} })); await flush(); };
  return m;
}

for (const file of [PAGE, LIST]) {
  const where = file === PAGE ? 'on its page' : 'in the list';

  test(`${where}: a no with its reason and a note, and then the hire as it stands now`, async () => {
    for (const status of ['requested', 'accepted']) {
      noes = [];
      const m = await open(job({ status }), file);
      await m.press('Say no');
      assert.match(m.says(), /Why do you say no\?.*The no counts against neither of you\./);
      assert.match(m.says(), /Your note.*Junction41 can read this hire/, 'who reads it stands where it is written');
      await m.send();
      assert.deepEqual(noes, [], 'not without a reason');
      assert.match(m.says(), /Pick a reason first\./);
      m.pick('I have no time for this now');
      m.change(m.byLabel('Your note to the buyer (optional)'), '  Back on Monday ');
      const before = reads;
      await m.send();
      assert.deepEqual(noes, [['POST', { reason: 'no_time', note: 'Back on Monday' }]], status);
      assert.ok(reads > before, 'it is read again');
      assert.match(m.says(), /You said no to this hire\..*The buyer reads: The seller has no time for this now\..*You wrote: Back on Monday/);
      assert.equal(m.has('Say no'), false);
      assert.doesNotMatch(m.says().replace('Cancelled or declined', ''), /Why do you say no|cancelled/i);
    }
  });

  test(`${where}: a hire that is paid and not taken: before the no stands what the seller then owes, to whom and until when`, async () => {
    const paid = { amount: 2, terms: { refundHours: 96 }, payment: { txid: 'aa', platformFeeTxid: 'bb', verified: true } };
    onNo = () => { server = declined({ ...paid, payment: { ...paid.payment, sellerRefund: { status: 'owed', amount: 2, paymentConfirmed: true, message: 'for the buyer' } } }); return [200, { data: server }]; };
    legs = [LEG];
    const m = await open(job(paid), file);
    await m.press('Say no');
    assert.match(m.says(), /The buyer has paid for this hire\. If you say no, you owe them the whole price back: 2 VRSC , to iBuyer , within 96 hours once their payment is confirmed\. If you run a dispatcher, it asks you for the refund then\. If you run none, the page of this hire shows you how to send it\. If the refund is late, buyers see a warning\. The buyer reads your reason, and the hire ends\. The no counts against neither of you\./);
    assert.doesNotMatch(m.says(), /nobody owes/);
    m.pick('I have no time for this now');
    await m.send();
    assert.equal(noes.length, 1);
    assert.match(m.says(), /You said no to this hire\. The buyer's payment for it is on record, and you owe them the whole price back: 2 VRSC , to iBuyer , within 96 hours once their payment is confirmed\. If you run a dispatcher, .* If you run none, send it from your wallet and name the transaction here\./);
    assert.ok(m.has('Pay it back'));
    assert.doesNotMatch(m.says(), /nothing left|all the same|for the buyer/);
  });

  test(`${where}: a paid hire that the buyer cancelled: the seller finds there what goes back, and how`, async () => {
    legs = [{ ...LEG, why: 'cancelled' }];
    const cancelled = { status: 'cancelled', amount: 2, payment: { txid: 'aa', platformFeeTxid: 'bb', verified: true, sellerRefund: { status: 'owed', amount: 2, paymentConfirmed: true, message: 'for the buyer' } } };
    const m = await open(job(cancelled), file);
    assert.match(m.says(), /This hire was cancelled\. The buyer's payment for it is on record, and you owe them the whole price back: 2 VRSC , to iBuyer/);
    assert.ok(m.has('Pay it back'));
    assert.ok(!(await open(job({ ...cancelled, runBy: { host: 'iMe' } }), file)).has('Pay it back'));
    assert.ok(!(await open(job({ ...cancelled, sellerVerusId: 'iSeller', buyerVerusId: 'iMe' }), file)).has('Pay it back'));
  });

  test(`${where}: a payment on its way counts too, the fee alone is Junction41's to return, and a hire of a host is paid back by its owner`, async () => {
    const says = async (over) => { const m = await open(job(over), file); await m.press('Say no'); return m.says(); };
    assert.match(await says({ paymentsSeen: [{ txid: 'aa', side: 'labour', leg: 'hire:j1', confirmations: 0, required: 1 }] }), /you owe them the whole price back/);
    const fee = await says({ payment: { platformFeeTxid: 'bb' } });
    assert.match(fee, /The buyer has paid Junction41's fee for this hire, and gets it back from Junction41\. You owe nothing, unless they have paid the price too: then it goes back to them\. The buyer reads your reason, and the hire ends\./);
    assert.doesNotMatch(fee, /whole price|refund is late/);
    assert.match(await says({ payment: { txid: 'aa' }, runBy: { host: 'iHost' } }), /If you say no, the owner of this sovagent owes them the whole price back: .* once their payment is confirmed\. It waits for the owner on their page “Run for you”\./);
    const none = await says({});
    assert.match(none, /The buyer reads your reason, and the hire ends\. Nobody owes anything, unless the buyer has paid for it already: then the whole price goes back to them\. The no counts against neither of you\./);
    assert.match(await says({ status: 'accepted' }), /and the hire ends\. Nobody owes anything\. The no counts against neither of you\./);
  });

  test(`${where}: a payment came first: that is said, and stays when the hire is read again`, async () => {
    const m = await open(job({ status: 'accepted' }), file);
    onNo = () => { server = job({ status: 'in_progress', payment: { txid: 'aa', platformFeeTxid: 'bb', verified: true } }); return [409, { error: { code: 'PAYMENT_UNDER_WAY', message: 'server words' } }]; };
    await m.press('Say no');
    m.pick('Something else');
    const before = reads;
    await m.send();
    assert.deepEqual(noes, [['POST', { reason: 'other' }]], 'no empty note');
    assert.ok(reads > before);
    assert.match(m.says(), /A payment for this hire is here or on its way, so you can't say no any more\. Nothing was changed\. Do the work\. Or tell the buyer that you can't: when they open a dispute, you give the money back as usual\./);
    assert.match(m.says(), /in progress/);
    assert.equal(m.has('Say no'), false);
    assert.equal(m.hosts().some((n) => n.type === 'form'), false);
  });

  test(`${where}: a sealed hire takes a reason and no note`, async () => {
    const m = await open({ ...sealedJob({ status: 'requested', sellerVerusId: 'iMe', buyerVerusId: 'iBuyer', declined: null, payment: UNPAID }) }, file);
    await m.press('Say no');
    assert.match(m.says(), /This hire is sealed, so there is no place for a note here: Junction41 could read it\./);
    assert.throws(() => m.byLabel('Your note to the buyer (optional)'));
    m.pick("I don't do what the buyer asks for");
    await m.send();
    assert.deepEqual(noes, [['POST', { reason: 'not_mine' }]]);
  });

  test(`${where}: no such button for a hire that was taken and is paid, or runs, for the buyer, and with an older Junction41`, async () => {
    const { declined: gone, ...older } = job();
    assert.equal(gone, null);
    for (const [why, hire] of [
      ['paid', job({ status: 'accepted', payment: { txid: 'aa' } })], ['a payment was seen', job({ status: 'accepted', paymentsSeen: [{ txid: 'aa', side: 'fee', leg: 'hire:j1', confirmations: 0, required: 1 }] })],
      ['running', job({ status: 'in_progress' })], ['the buyer\'s', job({ sellerVerusId: 'iSeller', buyerVerusId: 'iMe' })], ['older', older],
    ]) assert.equal((await open(hire, file)).has('Say no'), false, why);
  });

  test(`${where}: the buyer reads why, in place of "cancelled", and isn't asked to rate it`, async () => {
    const mine = { sellerVerusId: 'iSeller', buyerVerusId: 'iMe' };
    const m = await open(declined(mine), file);
    assert.match(m.says(), /declined.*Requested.*Declined/);
    assert.match(m.says(), /The seller has no time for this now\. Try again later, or look for another seller\. The seller wrote: Back on Monday Don't pay for it any more/);
    assert.doesNotMatch(m.says().replace('Cancelled or declined', ''), /cancelled|Awaiting payment|You pay|wasn't paid|came in time/i);
    const paid = await open(declined({ ...mine, payment: { txid: 'aa', platformFeeTxid: 'bb', verified: true, sellerRefund: { status: 'owed', message: 'The sovagent owes it back to you.' } } }), file);
    assert.match(paid.says(), /The sovagent owes it back to you\./);
    assert.match(paid.says(), /Requested Declined Funded/, 'nobody accepted it, also if it is paid');
    assert.doesNotMatch(paid.says(), /Rate|Review/);
  });
}

test('a hire that goes on, and a payment that came for nothing beside it: the seller pays that back on its page', async () => {
  legs = [{ ...LEG, legId: `hire:j1:again:${'cd'.repeat(32)}`, why: 'paid_twice', amount: 0.5 }];
  const twice = (part) => ({ status: 'in_progress', payment: { txid: 'aa', platformFeeTxid: 'bb', verified: true, paidTwice: [{ txid: 'cd'.repeat(32), part, legId: legs[0].legId, amount: 0.5, status: 'owed', paymentConfirmed: true }] } });
  const m = await open(job(twice('seller')));
  assert.match(m.says(), /Money that goes back to the buyer 0\.5 VRSC back to the buyer\. They paid twice by mistake, so this is no fault of yours\. If it was meant for something else, the two of you can say so in the chat\. If you run a dispatcher/);
  assert.ok(m.has('Pay it back'));
  for (const [why, hire] of [
    ['the fee is Junction41\'s', job(twice('fee'))], ['the owner\'s', job({ ...twice('seller'), runBy: { host: 'iMe' } })],
    ['the buyer\'s page', job({ ...twice('seller'), sellerVerusId: 'iSeller', buyerVerusId: 'iMe' })], ['nothing owed', job({ status: 'in_progress' })],
  ]) assert.doesNotMatch((await open(hire)).says(), /Money that goes back/, why);
});

test('in a list of one status, the hire stays with what was said about it, also when its status is another one now', async () => {
  const m = await open(job({ status: 'accepted' }), LIST);
  m.change(m.find((n) => n.type === 'select'), 'accepted');
  await flush();
  m.click(m.find((n) => n.props?.role === 'button' && n.props['aria-expanded'] === false));
  onNo = () => { server = job({ status: 'in_progress', payment: { txid: 'aa', platformFeeTxid: 'bb', verified: true } }); return [409, { error: { code: 'PAYMENT_UNDER_WAY' } }]; };
  await m.press('Say no');
  m.pick('Something else');
  await m.send();
  assert.match(m.says(), /in progress.*A payment for this hire is here or on its way/);
  assert.match(m.says(), /0 as buyer · 1 as seller/);
});

test('two presses send one no, and it can be put away again', async () => {
  let done;
  const m = await open(job());
  await m.press('Say no');
  await m.press('Back');
  assert.equal(m.has('Say no'), true);
  await m.press('Say no');
  m.pick('I have no time for this now');
  onNo = () => new Promise((r) => { done = r; });
  const press = () => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} });
  m.act(() => { press(); press(); });
  await flush();
  assert.equal(noes.length, 1);
  assert.match(m.says(), /Telling Junction41…/);
  done([200, { data: declined() }]);
  server = declined();
  await flush();
  assert.match(m.says(), /You said no to this hire/);
});

test('no answer: this page doesn\'t say that it worked or not, reads the hire, and the no can be said again', async () => {
  const m = await open(job());
  await m.press('Say no');
  m.pick('I have no time for this now');
  const before = reads;
  onNo = () => { throw new TypeError('network'); };
  await m.send();
  assert.match(m.says(), /Junction41 didn't answer, so this page doesn't know whether it has your no\./);
  assert.ok(reads > before);
  onNo = () => { server = declined(); return [200, { data: server }]; };
  await m.send();
  assert.equal(noes.length, 2);
  assert.match(m.says(), /You said no to this hire/);
});

test('it was taken, and the hire can\'t be read again just then: it isn\'t asked for a second time', async () => {
  const m = await open(job());
  await m.press('Say no');
  m.pick('I have no time for this now');
  onNo = () => [200, { data: declined() }]; // and the page still gets the hire as it was
  await m.send();
  assert.match(m.says(), /You said no to this hire\. The buyer reads why\./);
  assert.equal(m.hosts().some((n) => n.type === 'form'), false);
});

test('the buyer isn\'t asked to pay before the seller\'s yes, also not by a link that asks for it', async () => {
  globalThis.__search = 'action=pay';
  const mine = { sellerVerusId: 'iSeller', buyerVerusId: 'iMe' };
  for (const file of [PAGE, LIST]) {
    const m = await open(job(mine), file);
    assert.doesNotMatch(m.says(), /Pay both|Scan QR to Pay|Pay Now|Pay All|Step 1|Pay to/, file);
    assert.equal(m.hosts().some((n) => n.props['data-qr']), false);
    assert.match((await open(job({ ...mine, status: 'accepted' }), file)).says(), /Pay both|Pay Now/, 'after it they are');
  }
});

test('until when an accepted hire is held for its payment stands on its page and in the list, for both, and nothing where Junction41 names no time', async () => {
  const [ours, theirs] = [{ sellerVerusId: 'iSeller', buyerVerusId: 'iMe' }, {}];
  for (const file of [PAGE, LIST]) {
    for (const [side, words] of [[ours, /You can pay until [^.]*\. If it isn't paid by then, this hire ends by itself\./], [theirs, /The place is held for the buyer until [^.]*\. If it isn't paid by then, this hire ends by itself\./]]) {
      assert.match((await open(job({ ...side, status: 'accepted', payment: { payBy: '2026-12-20T11:30:00.000Z' } }), file)).says(), words, file);
      for (const payment of [{}, { payBy: null }]) assert.doesNotMatch((await open(job({ ...side, status: 'accepted', payment }), file)).says(), /pay until|held for|isn't paid by then/, file);
    }
  }
});

test('once the time to pay is over the list offers no way to pay', async () => {
  for (const [payBy, offers] of [['2026-12-20T11:30:00.000Z', true], ['2020-12-20T11:30:00.000Z', false]]) {
    for (const txid of [null, 'ab'.repeat(32)]) {
      const m = await open(job({ sellerVerusId: 'iSeller', buyerVerusId: 'iMe', status: 'accepted', payment: { payBy, txid } }), LIST);
      assert.equal(m.hosts().some((n) => String(n.props?.to ?? n.props?.href ?? '').includes('action=pay')), offers, `${payBy} ${txid}`);
      assert.equal(/Don't pay any more\./.test(m.says()), !offers);
    }
  }
});

test('a note that Junction41 would refuse doesn\'t go out: what is wrong with it stands there, and the note stays', async () => {
  const m = await open(job());
  await m.press('Say no');
  m.pick('I have no time for this now');
  const box = () => m.byLabel('Your note to the buyer (optional)');
  for (const [note, why] of [['Back on\u200B Monday', /The note has characters in it that can't be seen\. Write it as plain text\./], ['\u{1F600}'.repeat(101), /The note is too long: it can have 200 characters/]]) {
    m.change(box(), note);
    const before = reads;
    await m.send();
    assert.deepEqual([noes, reads], [[], before], 'nothing is sent, and nothing is read again');
    assert.match(m.textOf(m.find((n) => n.props?.role === 'alert')), why);
    assert.equal(box().props.value, note);
  }
  m.change(box(), `  ${'\u{1F600}'.repeat(100)} `);
  assert.equal(m.hosts().some((n) => n.props?.role === 'alert'), false, 'gone as soon as the note is another one');
  await m.send();
  assert.deepEqual(noes, [['POST', { reason: 'no_time', note: '\u{1F600}'.repeat(100) }]], 'counted without the blanks at its ends');
});
