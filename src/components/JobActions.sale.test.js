// What can be done with an order for a dataset, beside what can be done with other work. Its data is handed over by itself,
// so most of what a seller of work does, and all of the hand-typed payment, is not there.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { A_SKILL, at, FEE_TX, NOW, PAID, saleJob, seen, SELLER_TX } from '../test-utils/saleJobs.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  './CopyButton': none, './DeliveryPanel': none, './ExtensionPayGate': none, './SignCopyButtons': none, 'react-qr-code': none,
  '/DisputeModal': "import { createElement } from 'react'; export default function DisputeModal(p) { globalThis.__dispute = p; return createElement('div', null, `DISPUTE as ${p.role}`); }",
  '/CompletePhoneSign': "import { createElement } from 'react'; export default function CompletePhoneSign(p) { globalThis.__phone = p; return createElement('div', null, 'PHONE'); }",
};
const BUYER = { verusId: 'iMe', identityName: 'me' };
const SELLER = { verusId: 'iSeller', identityName: 'seller' };

let calls, mounted, answer, clock;
beforeEach(() => {
  calls = []; mounted = [];
  globalThis.__viewer = BUYER;
  globalThis.window = { location: { origin: 'http://x' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  answer = () => [200, { data: {} }];
  clock = installFakeTimers(NOW);
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ path: String(url).replace(/^.*(?=\/v1)/, ''), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    const [status, body] = answer(String(url));
    return { ok: status < 400, status, json: async () => body, clone() { return this; } };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };

async function actions(job, props = {}) {
  const m = (await loadForMount('components/JobActions.jsx', { stubs: STUBS }))({ job, onUpdate() {}, ...props });
  mounted.push(m);
  await flush();
  return m;
}
const buttons = (m) => { const found = []; m.find((n) => { if (n.type === 'button') found.push(m.textOf(n)); return false; }); return found; };

test('each stage has its buttons, for the buyer and for the seller', async () => {
  const table = [
    ['hired', {}, ['Cancel'], []],
    ['hired', { paymentsSeen: [seen('labour')] }, ['Cancel'], []],
    ['sealed', {}, ['Pay'], []],
    ['sealed', { paymentsSeen: [seen('fee')] }, ['Pay the seller'], []],
    ['sealed', { payment: { txid: SELLER_TX } }, ["Pay Junction41's fee"], []],
    ['sealed', { payment: { ...PAID, verified: false } }, [], []],
    ['expired', {}, ['Pay'], []],
    ['released', {}, ['Confirm with Verus Mobile', 'Confirm with a command', 'Dispute'], []],
    ['released', { sale: { hire: { form: 'signmessage' } } }, ['Confirm with a command', 'Confirm with Verus Mobile', 'Dispute'], []],
    ['released', { status: 'completed' }, [], []],
    ['released', { status: 'disputed' }, ['View Dispute'], ['Respond to Dispute']],
    ['released', { status: 'rework' }, [], []],
    ['released', { status: 'defaulted' }, [], []],
    ['released', { status: 'defaulted', sale: { disputeAnswer: { action: 'refund', refundPercent: 100 } } }, [], ['Pay the refund']],
    ['released', { sale: { partsDeletedAt: at(-1) } }, [], []],
    ['expired', { sale: { payUntil: null } }, [], []],
    ['declined', {}, [], []],
    ['unanswered', {}, [], []],
    ['cancelled', {}, [], []],
    ['closed', {}, [], []],
    ['thawed', {}, [], []],
  ];
  for (const [stage, over, forBuyer, forSeller] of table) {
    globalThis.__viewer = BUYER;
    assert.deepEqual(buttons(await actions(saleJob(stage, over))), forBuyer, `buyer ${stage} ${JSON.stringify(over)}`);
    globalThis.__viewer = SELLER;
    assert.deepEqual(buttons(await actions(saleJob(stage, over))), forSeller, `seller ${stage} ${JSON.stringify(over)}`);
  }
  assert.ok(calls.every(({ path }) => !path.includes('/extensions')), 'an order has no extensions to read');
});

// What a status offers for other work, and what must not be there for an order in the same status.
const GONE = [
  ['requested', SELLER, /Accept Job|Accept with Verus Mobile/],
  ['accepted', BUYER, /Scan QR to Pay|Pay All in One TX/],
  ['accepted', SELLER, /Waiting for buyer payment/],
  ['in_progress', BUYER, /Request Extension|Nudge Agent/],
  ['in_progress', SELLER, /Mark Delivered|Nudge Agent/],
  ['delivered', BUYER, /Reject Delivery|Nudge Agent|Review window/],
  ['paused', BUYER, /Session Paused|Resume Session/],
];
const STAGE_OF = { requested: 'hired', accepted: 'sealed', delivered: 'released' };
test('what goes away for an order is still there for other work', async () => {
  for (const [status, viewer, words] of GONE) {
    globalThis.__viewer = viewer;
    const over = { status, reviewWindowExpiresAt: at(60), lifecycle: {} };
    const work = { ...saleJob('sealed', { ...over, payment: status === 'accepted' ? {} : PAID }), serviceType: 'agent', datasetTerms: null, sale: null };
    assert.match((await actions(work)).text(), words, `work ${status}`);
    assert.doesNotMatch((await actions(saleJob(STAGE_OF[status] ?? 'released', over))).text(), words, `order ${status}`);
  }
});

// What the panel says and asks for: datasets/PaySalePanel.test.js.
const paying = (m) => Boolean(m.find((n) => n.props['aria-label'] === 'Payment'));
test('the payment opens by itself when it is asked for, and only where there is something to pay or to wait for', async () => {
  let used = 0;
  const asked = { autoOpenPayment: true, onAutoOpenConsumed: () => { used += 1; } };
  const both = { paymentsSeen: [seen('fee'), seen('labour')] };
  for (const [stage, over, opens] of [['sealed', {}, true], ['expired', {}, true], ['sealed', both, true], ['hired', {}, false], ['released', {}, false], ['closed', both, false]]) {
    used = 0;
    const m = await actions(saleJob(stage, over), asked);
    assert.equal(paying(m), opens, stage);
    assert.equal(used, opens ? 1 : 0, stage);
    if (opens) assert.deepEqual(buttons(m), ['Close']);
  }
  globalThis.__viewer = SELLER;
  for (const over of [{}, both]) assert.ok(!paying(await actions(saleJob('sealed', over), asked)));
});

test('a payment that was asked for while it is open does not open again when it is closed', async () => {
  const m = await actions(saleJob('sealed'));
  m.click(m.button('Pay'));
  let asked = true;
  const props = () => ({ job: saleJob('sealed'), onUpdate() {}, autoOpenPayment: asked, onAutoOpenConsumed: () => { asked = false; } });
  m.rerender(props());
  assert.equal(asked, false);
  m.rerender(props());
  m.click(m.button('Close'));
  assert.ok(!paying(m));
});

test('cancelling tells Junction41, and what it says when it refuses is shown', async () => {
  let updated = 0;
  const m = await actions(saleJob('hired'), { onUpdate: () => { updated += 1; } });
  m.click(m.button('Cancel'));
  await flush();
  assert.deepEqual(calls.map(({ path, method }) => [method, path]), [['POST', '/v1/jobs/j-sale/cancel']]);
  assert.equal(updated, 1);

  answer = () => [409, { error: { code: 'INVALID_STATE', message: 'The seller has stored your data.' } }];
  m.click(m.button('Cancel'));
  await flush();
  assert.match(m.text(), /The seller has stored your data\./);
  assert.equal(updated, 2, 'the order has changed: it is read again');
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  m.click(m.button('Cancel'));
  await flush();
  assert.match(m.text(), /Junction41 didn't answer\. Try again\./);
  assert.doesNotMatch(m.text(), /Failed to fetch/);
});

test('an answer that got lost: the order is read again, because Junction41 may have done what was asked', async () => {
  let reads = 0;
  const m = await actions(saleJob('hired'), { onUpdate() { reads += 1; } });
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  m.click(m.button('Cancel'));
  await flush();
  assert.match(m.text(), /Junction41 didn't answer/);
  assert.equal(reads, 1);
});

test('an order of a skill is confirmed once the skill was looked at', async () => {
  const m = await actions(saleJob('released', A_SKILL));
  assert.match(m.text(), /Confirm once you have opened and checked your skill\. After you confirm, a dispute is no longer possible\. The skill stays here until it's deleted\./);
  const pay = await actions(saleJob('sealed', A_SKILL));
  assert.ok(pay.button('Pay'));
});

test('confirming: the same signed sentence as for other work, and what it ends', async () => {
  let reviewed = 0;
  const m = await actions(saleJob('released'), { onReviewRequested: () => { reviewed += 1; } });
  assert.match(m.text(), /Confirm once you have opened and checked your data\. After you confirm, a dispute is no longer possible\. The data stays here until it's deleted\./);
  const said_ = m.find((n) => /After you confirm/.test(n.props?.children) && n.props.id);
  for (const name of ['Confirm with a command', 'Confirm with Verus Mobile']) assert.equal(m.button(name).props['aria-describedby'], said_.props.id, 'the button says it too');
  assert.doesNotMatch(m.text(), /closes|opened the rows/);
  m.click(m.button('Confirm with a command'));
  const said = m.text();
  assert.match(said, new RegExp(`J41-COMPLETE\\|Job:h-sale\\|Ts:${NOW / 1000}\\|I confirm the work has been delivered satisfactorily\\.`));
  assert.match(said, /signmessage 'me@' 'J41-COMPLETE/);
  assert.ok(!buttons(m).some((name) => name.startsWith('Confirm')), 'one way to confirm at a time');
  m.change(m.find((n) => n.type === 'input'), ' AWsig ');
  m.click(m.button('Submit'));
  await flush();
  assert.deepEqual(calls.find(({ method }) => method === 'POST'), { method: 'POST', path: '/v1/jobs/j-sale/complete', body: { timestamp: NOW / 1000, signature: 'AWsig' } });
  assert.equal(reviewed, 1);
});

test('confirming with the phone, and its review', async () => {
  let reviewed = 0;
  const m = await actions(saleJob('released'), { onReviewRequested: () => { reviewed += 1; } });
  m.click(m.button('Confirm with Verus Mobile'));
  assert.match(m.text(), /PHONE/);
  m.rerender({ job: saleJob('released', { status: 'completed' }), onUpdate() {}, onReviewRequested: () => { reviewed += 1; } });
  assert.match(m.text(), /PHONE/, 'the panel stays until it has said what became of the review');
  m.act(() => globalThis.__phone.onDone({ reviewed: false }));
  assert.equal(reviewed, 1);
  assert.doesNotMatch(m.text(), /PHONE/);
  const again = await actions(saleJob('released'), { onReviewRequested: () => { reviewed += 1; } });
  again.click(again.button('Confirm with Verus Mobile'));
  again.act(() => globalThis.__phone.onDone({ reviewed: true }));
  assert.equal(reviewed, 1, 'the phone has sent the review already');
});

test('a dispute: filed once the data is released, answered by the seller', async () => {
  const m = await actions(saleJob('released'));
  m.click(m.button('Dispute'));
  assert.match(m.text(), /DISPUTE as buyer/);
  m.act(() => globalThis.__dispute.onClose());
  assert.doesNotMatch(m.text(), /DISPUTE/);

  globalThis.__viewer = SELLER;
  answer = () => [200, { dispute: { id: 'd1' } }];
  const s = await actions(saleJob('released', { status: 'disputed' }));
  s.click(s.button('Respond to Dispute'));
  await flush();
  assert.match(s.text(), /DISPUTE as seller/);
  assert.deepEqual(globalThis.__dispute.dispute, { id: 'd1' });
});

test('a command opens what its button opens, and nothing where there is no button', async () => {
  for (const [ask, stage, words] of [['confirm', 'released', /PHONE/], ['dispute', 'released', /DISPUTE/]]) {
    assert.match((await actions(saleJob(stage), { ask })).text(), words, ask);
    for (const other of ['hired', 'sealed', 'declined']) assert.doesNotMatch((await actions(saleJob(other), { ask })).text(), words, `${ask} ${other}`);
  }
  const m = await actions(saleJob('sealed')); // also when it was paid here a moment ago
  m.click(m.button('Pay'));
  m.rerender({ job: saleJob('released'), onUpdate() {} });
  m.rerender({ job: saleJob('released'), onUpdate() {}, ask: 'confirm' });
  assert.match(m.text(), /PHONE/);
});

test('the swam manager hears when a panel is open, so that it keeps it', async () => {
  const states = [];
  const m = await actions(saleJob('sealed'), { onStateChange: (s) => states.push(s) });
  assert.deepEqual(states.at(-1), { panelOpen: false, extensionRequests: 0, budgetRequests: 0, extensionsToPay: 0, extensions: [] });
  m.click(m.button('Pay'));
  assert.equal(states.at(-1).panelOpen, true);
  const now = (job) => m.rerender({ job, onUpdate() {}, onStateChange: (s) => states.push(s) });
  now(saleJob('sealed', { payment: { txid: SELLER_TX, platformFeeTxid: FEE_TX } }));
  assert.equal(states.at(-1).panelOpen, true, 'it waits for the confirmations');
  now(saleJob('released'));
  assert.equal(states.at(-1).panelOpen, false, 'the data closes it');
});

// ── What somebody else did in the meantime ──────────────────────────────────
const disabled = (m, name) => m.button(name).props.disabled === true;
test('while Junction41 is asked, nothing can be pressed a second time', async () => {
  let reply;
  const waits = () => { globalThis.fetch = () => new Promise((yes) => { reply = () => yes({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: {} }), clone() { return this; } }); }); };
  const m = await actions(saleJob('hired'));
  waits();
  m.click(m.button('Cancel'));
  assert.equal(disabled(m, 'Cancel'), true);
  reply();
  await flush();
  assert.equal(disabled(m, 'Cancel'), false);
});

test('a confirmation that is refused: the panel stays with what was signed, and nobody is asked for a review', async () => {
  let reviewed = 0;
  answer = () => [400, { error: { code: 'INVALID_SIGNATURE', message: 'This signature is not yours.' } }];
  const m = await actions(saleJob('released'), { onReviewRequested: () => { reviewed += 1; } });
  m.click(m.button('Confirm with a command'));
  m.change(m.find((n) => n.type === 'input'), 'AWsig');
  m.click(m.button('Submit'));
  await flush();
  assert.match(m.text(), /This signature is not yours\..*Sign to complete/s);
  assert.equal(m.find((n) => n.type === 'input').props.value, 'AWsig');
  assert.equal(reviewed, 0);
});

test('a refusal goes when the order has moved on: what it says now is on its card', async () => {
  answer = () => [409, { error: { code: 'INVALID_STATE', message: 'Only a requested job can be cancelled.' } }];
  const m = await actions(saleJob('hired'));
  m.click(m.button('Cancel'));
  await flush();
  assert.match(m.text(), /Only a requested job can be cancelled\./);
  m.rerender({ job: saleJob('hired'), onUpdate() {} });
  assert.match(m.text(), /Only a requested job/, 'the same order, read again');
  for (const job of [saleJob('sealed'), saleJob('released'), saleJob('released', { status: 'completed' })]) {
    m.rerender({ job, onUpdate() {} });
    assert.doesNotMatch(m.text(), /Only a requested job/);
  }
});

test('what can no longer be done closes, and does not come back by itself', async () => {
  const opens = [
    ['Confirm with a command', /Sign to complete/], ['Confirm with Verus Mobile', /PHONE/], ['Dispute', /DISPUTE as buyer/],
  ];
  for (const [button, words] of opens) {
    const m = await actions(saleJob('released'));
    const now = (over) => m.rerender({ job: saleJob('released', over), onUpdate() {} });
    m.click(m.button(new RegExp(`^${button}$`)));
    assert.match(m.text(), words, button);
    now();
    assert.match(m.text(), words, `${button}: the same order, read again`);
    now({ status: 'disputed' });
    assert.doesNotMatch(m.text(), words, `${button}: disputed on another device`);
    now();
    assert.doesNotMatch(m.text(), words, `${button}: the dispute was withdrawn`);
  }
  const m = await actions(saleJob('released'));
  m.click(m.button(/^Dispute$/));
  m.rerender({ job: saleJob('released', { status: 'completed' }), onUpdate() {} });
  assert.doesNotMatch(m.text(), /DISPUTE/, 'completed on another device: it cannot be disputed any more');

  globalThis.__viewer = SELLER;
  answer = () => [200, { dispute: { id: 'd1' } }];
  const s = await actions(saleJob('released', { status: 'disputed' }));
  s.click(s.button('Respond to Dispute'));
  await flush();
  s.rerender({ job: saleJob('released', { status: 'disputed' }), onUpdate() {} });
  assert.match(s.text(), /DISPUTE as seller/, 'an answer is typed in it');
  s.rerender({ job: saleJob('released', { status: 'resolved' }), onUpdate() {} });
  assert.doesNotMatch(s.text(), /DISPUTE/);

  // The refund that they agreed to is a debt now: the window with its invoice opens, and stays.
  const owed = () => saleJob('released', { status: 'defaulted', sale: { disputeAnswer: { action: 'refund', refundPercent: 100 } } });
  const d = await actions(owed());
  d.click(d.button('Pay the refund'));
  await flush();
  d.rerender({ job: owed(), onUpdate() {} });
  assert.match(d.text(), /DISPUTE as seller/);
});

test('a dispute that cannot be read says so, for every kind of work, and no window to file another one opens', async () => {
  const UNREAD = /This dispute can't be read right now\. Try again\./;
  const work = { ...saleJob('released', { status: 'disputed' }), serviceType: 'agent', datasetTerms: null, sale: null };
  for (const [viewer, name] of [[BUYER, 'View Dispute'], [SELLER, 'Respond to Dispute']]) {
    for (const job of [saleJob('released', { status: 'disputed' }), work]) {
      globalThis.__viewer = viewer;
      const why = `${name}, ${job.sale ? 'an order' : 'work'}`;
      const answers = [() => [500, {}], () => [404, {}], () => [200, { dispute: null }], () => { throw new TypeError('Failed to fetch'); }];
      for (const bad of answers) {
        answer = (url) => (url.endsWith('/dispute') ? bad() : [200, { data: [] }]);
        const m = await actions(job);
        m.click(m.button(name));
        assert.doesNotMatch(m.text(), /DISPUTE/, `${why}: not while it is read`);
        await flush();
        assert.doesNotMatch(m.text(), /DISPUTE/, why);
        assert.match(m.text(), UNREAD, why);
        answer = (url) => [200, url.endsWith('/dispute') ? { dispute: { id: 'd7' } } : { data: [] }];
        m.click(m.button(name));
        await flush();
        assert.match(m.text(), /DISPUTE as/, why);
        assert.deepEqual(globalThis.__dispute.dispute, { id: 'd7' });
        assert.doesNotMatch(m.text(), UNREAD, why);
      }
    }
  }
});

// ── The keyboard ────────────────────────────────────────────────────────────
test('the focus stays with the order when what had it goes: by a button, by the order, or by the window', async () => {
  const mount = await loadForMount('components/JobActions.jsx', { stubs: { ...STUBS,
    '/DisputeModal': "import { createElement } from 'react'; export default function DisputeModal({ onClose }) { return createElement('div', { role: 'dialog' }, createElement('button', { onClick: onClose }, 'Away')); }",
    '/CompletePhoneSign': "import { createElement } from 'react'; export default function CompletePhoneSign({ onCancel }) { return createElement('button', { onClick: onCancel }, 'Phone away'); }" } });
  const start = (job) => { const m = mount({ job, onUpdate() {} }, { focus: true }); mounted.push(m); return m; };
  const on = (m) => { const n = m.focused(); return n && (n.type === 'button' ? m.textOf(n) : n.type); };
  const press = async (m, name) => { const b = m.button(name); m.focusOn(b); m.click(b); await flush(); };

  const released = start(saleJob('released'));
  for (const [opens, closes] of [[/^Confirm with a command$/, /^Cancel$/], [/^Confirm with Verus Mobile$/, 'Phone away'], [/^Dispute$/, 'Away']]) {
    await press(released, opens);
    assert.notEqual(on(released), null, `${opens} opened something`);
    await press(released, closes);
    assert.equal(on(released), 'div', `${opens} was closed: at what can be done with the order`);
  }
  const hired = start(saleJob('hired'));
  await press(hired, 'Cancel');
  assert.equal(on(hired), 'div');

  for (const [job, name, then] of [
    [saleJob('sealed'), /^Close$/, saleJob('released')], [saleJob('released'), /^Phone away$/, saleJob('released', { status: 'disputed' })], [saleJob('released'), /^Away$/, saleJob('released', { status: 'completed' })],
  ]) {
    const m = start(job);
    await press(m, { '/^Close$/': 'Pay', '/^Phone away$/': 'Confirm with Verus Mobile', '/^Away$/': /^Dispute$/ }[name]);
    m.focusOn(m.button(name));
    m.rerender({ job: then, onUpdate() {} });
    await flush();
    assert.equal(on(m), 'div', `${name} went by itself`);
  }
});
