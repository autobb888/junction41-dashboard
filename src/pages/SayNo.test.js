// The seller says no to a hire that nobody has paid, on its page and in the list, and what both sides see afterwards. The real parts, a made-up server.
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

let mounted, clock, server, onNo, noes, reads;
beforeEach(() => {
  mounted = []; noes = []; reads = 0;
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
      assert.match(m.says(), /Why do you say no\?.*It counts against neither of you\./);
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

  test(`${where}: no such button for a hire that is paid or runs, for the buyer, and with an older Junction41`, async () => {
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
    assert.doesNotMatch(paid.says(), /Rate|Review/);
  });
}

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
