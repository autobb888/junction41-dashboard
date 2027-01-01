// Every step a buyer takes in a hire, from the one card above the composer, through the real JobActions, ChatActionBar,
// BudgetCards and ReviewModal (spec 2026-12-15 §9.2, §9.6). Each test fails if its part is unhooked from the card.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { codeOf, payCommandOf } from '../test-utils/payCodes.js';
import { flush, job, reply, swamRig, T } from '../test-utils/swamRig.js';

const rig = swamRig();
beforeEach(rig.start);
afterEach(rig.stop);

const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const APPROVED = { extensionId: 'e1', amount: 1, fee: 0.05, total: 1.05, currency: 'VRSC', cliCommand: payCommandOf('iMe', 1, { coin: null }) };
const toggle = (m) => m.find((n) => n.type === 'button' && n.props['aria-controls']?.startsWith('actions-'));
const head = (m) => m.textOf(toggle(m)).replace(/\s+/g, ' ').trim();
const body = (m) => m.find((n) => n.props.id === toggle(m).props['aria-controls']);
const open = (m) => toggle(m).props['aria-expanded'] === true;
const has = (m, text) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).includes(text));
const lastButton = (m, text) => m.hosts().filter((n) => n.type === 'button' && m.textOf(n).includes(text)).at(-1);
const invoices = () => rig.calls.filter((c) => c.path.endsWith('/payment-qr')).map((c) => new URL(c.url, 'http://x').searchParams.get('type')).sort();
const dialog = (m) => m.find((n) => n.props.role === 'dialog');
const escape = async () => { rig.keys.slice().forEach((fn) => fn({ key: 'Escape', preventDefault() {} })); await flush(); };
const payable = () => { rig.answers['/v1/jobs/a/payment-qr'] = (url) => reply(codeOf(rig.jobs.a, url, { e1: 2 })); };
const codes = (m) => m.hosts().filter((n) => n.props['data-qr']).length;

test('pay both parts: the payment opens by itself, with an invoice for each', async () => {
  payable();
  const m = await rig.show([job('a', { status: 'accepted', payment: {} })]);
  assert.equal(head(m), 'Pay the sovagent');
  assert.equal(open(m), true);
  assert.match(m.text(), /Pay both/);
  assert.deepEqual([invoices(), codes(m)], [['agent', 'fee'], 2]);
});

test('pay again after a payment expired', async () => {
  payable();
  const m = await rig.show([job('a', { status: 'failed', failureReason: 'PAYMENT_EXPIRED', payment: {} })]);
  assert.equal(head(m), 'Pay again');
  await m.press(lastButton(m, 'Pay again ('));
  assert.deepEqual(invoices(), ['agent', 'fee']);
});

test('ask for more time', async () => {
  rig.answers['POST /v1/jobs/a/extensions'] = { id: 'e1', status: 'pending' };
  const m = await rig.show([job('a')]);
  m.click(toggle(m));
  m.click(m.button('Request Extension'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Enter amount...'), '2');
  await m.press(lastButton(m, 'Request Extension'));
  assert.equal(rig.sent('/v1/jobs/a/extensions')[0].body.amount, 2);
});

test('answer a budget request: approve it, then pay it', async () => {
  rig.answers['POST /v1/jobs/a/budget-request/b1/approve'] = APPROVED;
  const m = await rig.show([job('a')]);
  assert.equal(open(m), false);
  m.act(() => rig.socket(m, 'a').fire('budget_request', { id: 'b1', requester: 'agent', amount: 1, currency: 'VRSC', reason: 'More pages' }));
  await flush();
  assert.equal(head(m), 'Answer a budget request');
  assert.match(m.textOf(body(m)), /More pages/);
  await m.press(m.button('approve'));
  assert.equal(rig.sent('/v1/jobs/a/budget-request/b1/approve').length, 1);
  assert.equal(open(m), true, 'the payment it opened is still to do');
  assert.match(head(m), /Pay for the extra budget/);
  assert.match(m.textOf(body(m)), /Send\s+1.05/);
  assert.equal(m.textOf(m.find((n) => n.type === 'pre')).trim(), APPROVED.cliCommand);
});

test('answer a request for more time from the sovagent: the card opens by itself', async () => {
  rig.answers['/v1/jobs/a/extensions'] = [{ id: 'e1', status: 'pending', requester: 'iSeller', amount: 1, reason: 'Another hour' }];
  rig.answers['POST /v1/jobs/a/extensions/e1/approve'] = {};
  const m = await rig.show([job('a')]);
  assert.equal(head(m), 'Answer a request for more time');
  assert.equal(open(m), true);
  await m.press(m.button('Approve'));
  assert.equal(rig.sent('/v1/jobs/a/extensions/e1/approve').length, 1);
});

test('end early', async () => {
  rig.answers['POST /v1/jobs/a/end-session'] = {};
  const m = await rig.show([job('a')]);
  m.click(toggle(m));
  await m.press(m.button('End Session Early'));
  assert.equal(rig.sent('/v1/jobs/a/end-session').length, 1);
});

test('the use of a model has calls and no time: nobody ends a session of it, and once it is ready nothing calls it work', async () => {
  reviewed();
  const m = await rig.show([job('a', { serviceType: 'api-endpoint' })]);
  m.click(toggle(m));
  assert.equal(has(m, 'End Session Early'), false);
  assert.ok(has(m, 'Stop using the model'));
  m.unmount();
  const ready = await rig.show([job('a', { serviceType: 'api-endpoint', status: 'delivered' })]);
  assert.match(ready.text(), /The seller has delivered\. What you can do now stands above\./);
  assert.doesNotMatch(ready.text(), /Work delivered|Confirm completion/);
});

test('ending early is still there after Junction41 saw one part of a payment on top: that news has no status in it', async () => {
  const m = await rig.show([job('a', { session: { minutes: 600, startedAt: T(3), endsAt: T(13) } })]);
  m.click(toggle(m));
  const read = rig.sent('/v1/jobs/a', 'GET').length;
  m.act(() => rig.socket(m, 'a').fire('job_status_changed', { jobId: 'a', extensionLegDetected: { extensionId: 'e1', legs: ['labour'] }, autoDetected: true }));
  await flush();
  assert.equal(has(m, 'End Session Early'), true);
  assert.match(m.text(), /accepted, paid, started/);
  assert.equal(rig.sent('/v1/jobs/a', 'GET').length, read + 1, 'the hire is read again');
});

test('resume a paused session', async () => {
  rig.answers['POST /v1/jobs/a/reactivate'] = {};
  const m = await rig.show([job('a', { status: 'paused', pausedAt: T(3), lifecycle: {} })]);
  assert.equal(head(m), 'Resume the session');
  await m.press(m.button('Resume Session (Free)'));
  assert.equal(rig.sent('/v1/jobs/a/reactivate').length, 1);
});

const delivered = (over = {}) => job('a', { status: 'delivered', timestamps: { requested: T(1), accepted: T(2), delivered: T(5) }, ...over });
// The review window opens by itself on a delivered, paid hire: these are about the card under it.
const reviewed = () => { rig.answers['/v1/reviews/job/h-a'] = { rating: 5, createdAt: T(6) }; };

test('confirm with a pasted signature', async () => {
  reviewed();
  rig.answers['POST /v1/jobs/a/complete'] = {};
  const m = await rig.show([delivered()]);
  assert.equal(head(m), 'Confirm or dispute the delivery');
  m.click(m.button('Confirm Complete'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'AW1B...'), 'AWsig');
  const before = rig.sent('/v1/jobs/a', 'GET').length;
  await m.press(m.button('Submit'));
  assert.equal(rig.sent('/v1/jobs/a/complete')[0].body.signature, 'AWsig');
  assert.equal(rig.sent('/v1/jobs/a', 'GET').length, before + 1, 'and the hire is read again');
});

test('confirming asks for the review, even if you had closed it before', async () => {
  rig.answers['POST /v1/jobs/a/complete'] = () => { rig.jobs.a = delivered({ status: 'completed' }); return reply({}); };
  const m = await rig.show([delivered()]);
  await escape();
  assert.equal(dialog(m), undefined);
  m.click(m.button('Confirm Complete'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'AW1B...'), 'AWsig');
  await m.press(m.button('Submit'));
  assert.equal(dialog(m).props['aria-label'], 'Leave a Review');
});

test('confirm with the phone', async () => {
  reviewed();
  const m = await rig.show([delivered()]);
  m.click(m.button('Confirm with Verus Mobile'));
  assert.ok(m.find((n) => n.props['data-testid'] === 'complete-phone'));
});

test('dispute', async () => {
  reviewed();
  const m = await rig.show([delivered()]);
  m.click(lastButton(m, 'Dispute'));
  assert.match(m.textOf(dialog(m)), /File a Dispute/);
});

test('answer a rework offer', async () => {
  rig.answers['/v1/jobs/a/dispute'] = () => ({ ok: true, status: 200, json: async () => ({ dispute: { action: 'rework', reason: 'Wrong size', raised_by: 'iMe', rework_cost: 0, rework_accepted: null, created_at: T(6) } }) });
  const m = await rig.show([job('a', { status: 'disputed' })]);
  assert.equal(head(m), 'Answer the rework offer');
  await m.press(m.button('View Dispute'));
  assert.match(m.textOf(dialog(m)), /Rework Offer/);
});

const REDO = { action: 'rework', reason: 'Wrong size', raised_by: 'iMe', rework_cost: 0, rework_accepted: true, deadline_owner: 'seller', created_at: T(6) };
const reads = (dispute) => { rig.answers['/v1/jobs/a/dispute'] = () => ({ ok: true, status: 200, json: async () => ({ dispute }) }); };
test('promised work that is late: the room says so, and the buyer complains again', async () => {
  reads({ ...REDO, deadline_at: T(10) }); // the clock of these tests stands at 12
  const m = await rig.show([job('a', { status: 'rework' })]);
  assert.equal(head(m), 'Promised work is late');
  assert.match(m.textOf(m.log()), /The time to deliver again ended .+\. You can complain again\./);
  await m.press(lastButton(m, 'Dispute'));
  assert.match(m.textOf(dialog(m)), /File a Dispute .*isn't here in time/);
});

test('promised work that is on its way: the room says from when they can complain', async () => {
  reads({ ...REDO, deadline_at: T(20) });
  const m = await rig.show([job('a', { status: 'rework' })]);
  assert.equal(head(m), 'Actions');
  assert.match(m.textOf(m.log()), /The sovagent has until .+ to deliver again\. If the work isn't there then, you can complain again/);
  m.click(toggle(m));
  assert.equal(has(m, 'Dispute'), false);
});

test('pay for a rework', async () => {
  payable();
  rig.answers['/v1/jobs/a/extension-invoice'] = { cliCommand: payCommandOf('me@', 1) };
  const m = await rig.show([job('a', { status: 'rework', reworkInvoice: { extensionId: 'rw1', amount: 1, fee: 0.05, status: 'approved', legsRecorded: {} } })]);
  assert.equal(head(m), 'Pay for the rework');
  assert.deepEqual(invoices(), ['agent', 'fee']);
  assert.ok(m.text().includes(payCommandOf('me@', 1)));
});

test('review: the window opens by itself, and a button brings it back', async () => {
  rig.keepTabs('a');
  const m = await rig.show([job('a', { status: 'completed', timestamps: { requested: T(1), completed: T(5) } })]);
  assert.equal(dialog(m).props['aria-label'], 'Leave a Review');
  await escape();
  assert.equal(dialog(m), undefined);
  await m.press(m.button('Leave a review'));
  assert.equal(dialog(m).props['aria-label'], 'Leave a Review');
});

test('a hire that went wrong asks for a review in its own words, and only by the button', async () => {
  const m = await rig.show([job('a', { status: 'disputed' })]);
  assert.equal(dialog(m), undefined);
  await m.press(m.button('Rate this experience'));
  assert.equal(dialog(m).props['aria-label'], 'Rate This Experience');
});

test('money that was not applied is shown on a finished hire without being asked for', async () => {
  rig.keepTabs('a');
  reviewed();
  const m = await rig.show([job('a', { status: 'completed', strandedExtensionPayments: [{ extensionId: 'e1', legs: [{ side: 'labour', txid: 'stranded-tx' }], message: 'This payment was not applied.' }] })]);
  assert.match(m.text(), /This payment was not applied/);
});

test('money for Junction41\'s part that counts for nothing waits on you until it is back', async () => {
  rig.keepTabs('a');
  reviewed();
  const gone = { txid: 'cd'.repeat(32), part: 'fee', legId: 'hire:a', amount: 0.05000123, message: 'It goes back to your VerusID.' };
  for (const [status, label] of [['owed', 'About a payment you made'], ['refunded', 'Actions']]) {
    const m = await rig.show([job('a', { payment: { paidTwice: [{ ...gone, status }] } })]);
    assert.equal(head(m), label, status);
  }
});

test('a refund of the seller that isn\'t clear yet: the card is open and says so, and nobody waits for the buyer', async () => {
  for (const status of ['disputed', 'defaulted']) {
    const m = await rig.show([job('a', { status, paymentAmbiguities: [{ txid: 'cd'.repeat(32), legs: ['refund:a'], reason: 'ambiguous' }] })]);
    assert.equal(head(m), 'About your refund', status);
    assert.equal(open(m), true);
    assert.match(m.textOf(body(m)), /A payment came that may be your refund, and it isn't clear yet\. The seller says what it was for/);
    assert.doesNotMatch(m.text(), /Paste the txid|Tell us which payment/);
  }
});

test('nothing waiting: one line that opens to what you may still do', async () => {
  const m = await rig.show([job('a')]);
  assert.equal(head(m), 'Actions');
  assert.equal(open(m), false);
  assert.equal(body(m).props.hidden, true);
  m.click(toggle(m));
  assert.equal(open(m), true);
  assert.equal(body(m).props.hidden, false);
  assert.ok(lastButton(m, 'Dispute'));
});

test('nothing waiting and nothing left to do: no card', async () => {
  rig.keepTabs('a');
  reviewed();
  const m = await rig.show([job('a', { status: 'completed' })]);
  assert.equal(toggle(m), undefined);
});

// Review Focus 3
test('switching projects in the middle of a phone signature loses nothing', async () => {
  reviewed();
  let challenges = 0;
  rig.answers['POST /v1/jobs/complete-consent/challenge'] = () => { challenges += 1; return reply({ challengeId: 'c1', deeplink: DEEPLINK, completionMessage: 'm', reviewMessage: null }); };
  rig.answers['/v1/jobs/complete-consent/status/c1'] = { status: 'pending' };
  const m = await rig.show([delivered(), job('b')], 'a');
  m.click(m.button('Confirm with Verus Mobile'));
  await m.press(m.button('Show phone code'));
  const code = () => m.hosts(m.section('a')).find((n) => n.type === 'svg' && n.props['data-qr'])?.props['data-qr'];
  const before = code();
  assert.ok(before);
  await m.show('b');
  assert.equal(code(), before, 'still running, out of sight');
  assert.equal(m.section('a').props.children.props.hidden, true);
  await m.show('a');
  assert.equal(code(), before);
  assert.equal(m.section('a').props.children.props.hidden, false);
  assert.equal(challenges, 1);
});

test('with nothing open, a project in the background draws nothing', async () => {
  const m = await rig.show([job('a'), job('b')], 'a');
  await m.show('b');
  assert.equal(m.textOf(m.section('a')).trim(), '');
});

test('closing the card keeps what is open inside it', async () => {
  const m = await rig.show([job('a')]);
  m.click(toggle(m));
  m.click(m.button('Confirm Complete'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'AW1B...'), 'half a sig');
  m.click(toggle(m));
  assert.equal(body(m).props.hidden, true);
  m.click(toggle(m));
  assert.equal(m.find((n) => n.type === 'input' && n.props.placeholder === 'AW1B...').props.value, 'half a sig');
});

test('the card says what is next once the last thing is done, even if you had closed it', async () => {
  const m = await rig.show([job('a', { status: 'accepted', payment: {} })]);
  m.click(toggle(m));
  assert.equal(open(m), false);
  reviewed();
  rig.jobs.a = delivered();
  m.act(() => rig.socket(m, 'a').fire('job_status_changed', { status: 'delivered' }));
  await flush();
  assert.equal(head(m), 'Confirm or dispute the delivery');
  assert.equal(open(m), true);
});

test('a payment you closed stays closed when its first part arrives', async () => {
  payable();
  const m = await rig.show([job('a', { status: 'accepted', payment: {} })]);
  m.click(m.button('Close'));
  assert.doesNotMatch(m.text(), /Pay both/);
  rig.jobs.a = job('a', { status: 'accepted', payment: { txid: 'aaaa1111bbbb2222' } });
  m.act(() => rig.socket(m, 'a').fire('job_status_changed', { status: 'in_progress' }));
  await flush();
  assert.equal(head(m), "Pay Junction41's fee");
  assert.equal(m.find((n) => n.type === 'input' && n.props.placeholder === 'Paste txid...'), undefined, 'no panel opened by itself');
});

test('a half-typed payment for extra budget survives looking at another project', async () => {
  rig.answers['POST /v1/jobs/a/budget-request/b1/approve'] = APPROVED;
  const m = await rig.show([job('a'), job('b')], 'a');
  m.act(() => rig.socket(m, 'a').fire('budget_request', { id: 'b1', requester: 'agent', amount: 1, currency: 'VRSC', reason: 'More pages' }));
  await m.press(m.button('approve'));
  const txid = () => m.hosts(m.section('a')).find((n) => n.type === 'input' && n.props['data-testid'] === 'txid-agent');
  m.change(txid(), 'ab12');
  await m.show('b');
  await m.show('a');
  assert.equal(txid().props.value, 'ab12');
});

test('a half-written review survives looking at another project, which its Escape key does not reach', async () => {
  const m = await rig.show([delivered(), job('b')], 'a');
  const words = () => m.find((n) => n.type === 'textarea');
  m.change(words(), 'Good work, a little');
  await m.show('b');
  assert.equal(dialog(m), undefined, 'not over the other project');
  await escape();
  await m.show('a');
  assert.equal(words().props.value, 'Good work, a little');
});

test('a review you sent is shown as a card', async () => {
  rig.answers['POST /v1/reviews'] = () => { reviewed(); return reply({}); };
  const m = await rig.show([delivered()]);
  m.click(m.byLabel('5 stars'));
  m.change(m.hosts(dialog(m)).find((n) => n.type === 'input' && n.props.type !== 'checkbox'), 'AWsig');
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => realTimeout(fn, ms >= 1000 ? 0 : ms, ...a); // the window says thanks for two seconds
  try { await m.press(m.hosts(dialog(m)).filter((n) => n.type === 'button' && /Submit/.test(m.textOf(n))).at(-1)); await flush(); } finally { globalThis.setTimeout = realTimeout; }
  assert.equal(rig.sent('/v1/reviews')[0].body.rating, 5);
  assert.equal(dialog(m), undefined);
  assert.match(m.textOf(m.log()), /Reviewed/);
});

test('asked for the review (closing its tab), it opens even if you had closed it before', async () => {
  rig.keepTabs('a');
  const m = await rig.show([delivered({ status: 'completed' })]);
  await escape();
  assert.equal(dialog(m), undefined);
  assert.equal(globalThis.__swam.projects[0].review, 'pending', 'the project knows it is owed');
  globalThis.__reviewAsked = 'a';
  await m.show('a');
  assert.equal(dialog(m).props['aria-label'], 'Leave a Review');
  assert.equal(globalThis.__reviewAsked, null, 'asked once');
});

test('a finished hire in a background tab is checked for its review once, without being opened', async () => {
  rig.keepTabs('a', 'b');
  const m = await rig.show([job('b'), delivered({ status: 'completed' })], 'b');
  const asked = () => rig.calls.filter((c) => c.path === '/v1/reviews/job/h-a').length;
  assert.equal(globalThis.__swam.projects.find((p) => p.id === 'a').review, 'pending');
  assert.equal(asked(), 1);
  await m.show('b');
  assert.equal(asked(), 1);
});

test('a check that cannot be read is not repeated by itself', async () => {
  rig.keepTabs('a', 'b');
  rig.answers['/v1/reviews/job/h-a'] = () => ({ ok: false, status: 500, json: async () => ({}) });
  const m = await rig.show([job('b'), delivered({ status: 'completed' })], 'b');
  await m.show('b');
  assert.equal(rig.calls.filter((c) => c.path === '/v1/reviews/job/h-a').length, 1);
});

test('an open payment asks about its job within the limit of 30 a minute, and not at all out of sight', async () => {
  payable();
  const m = await rig.show([job('a', { status: 'accepted', payment: {} }), job('b')], 'a');
  const perMinute = async () => { const n = rig.sent('/v1/jobs/a', 'GET').length; for (let i = 0; i < 30; i++) { rig.clock.advance(2_000); await flush(); } return rig.sent('/v1/jobs/a', 'GET').length - n; };
  assert.match(m.text(), /Pay both/);
  const shown = await perMinute();
  assert.ok(shown > 0 && shown < 25, `${shown} a minute while shown`);
  await m.show('b');
  assert.equal(await perMinute(), 0, 'behind another tab');
  await m.show('a', { covered: true });
  assert.equal(await perMinute(), 0, 'behind Browse');
  rig.jobs.a = job('a', { status: 'accepted', payment: { txid: 'aaaa1111bbbb2222' } });
  await m.show('a');
  rig.clock.advance(6_000);
  await flush();
  assert.match(m.text(), /received/, 'it picks up where it was');
});

test('Junction41 does not answer while a payment is open: it says not to pay again, and it goes with an answer', async () => {
  const AWAY = /Can't reach Junction41\. If you have paid, don't pay again: it counts once it's found\./;
  payable();
  const m = await rig.show([job('a', { status: 'accepted', payment: {} })]);
  const wait = async () => { rig.clock.advance(5_000); await flush(); };
  rig.answers['GET /v1/jobs/a'] = () => { throw new TypeError('Failed to fetch'); };
  await wait();
  assert.doesNotMatch(m.text(), AWAY);
  await wait();
  assert.match(m.text(), AWAY);
  await m.press(lastButton(m, 'Close'));
  assert.doesNotMatch(m.text(), AWAY, 'no payment is open');
  await m.press(m.button('Pay All in One TX'));
  assert.match(m.text(), AWAY);
  delete rig.answers['GET /v1/jobs/a'];
  await wait();
  assert.doesNotMatch(m.text(), AWAY);
});

const asks = (path) => rig.sent(path, 'GET').length;
const aMinute = async (path) => { const n = asks(path); for (let i = 0; i < 30; i++) { rig.clock.advance(2_000); await flush(); } return asks(path) - n; };

test('with one part left to pay, the open code asks nothing out of sight', async () => {
  payable();
  const m = await rig.show([job('a', { status: 'accepted', payment: { txid: 'aaaa1111bbbb2222' } }), job('b')], 'a');
  await m.press(lastButton(m, "Pay Junction41's fee"));
  assert.ok(m.find((n) => n.props['data-qr']), 'the code is on screen');
  assert.ok(await aMinute('/v1/jobs/a') > 0);
  await m.show('b');
  assert.equal(await aMinute('/v1/jobs/a'), 0);
});

test('an open payment for extra budget asks nothing out of sight', async () => {
  rig.answers['POST /v1/jobs/a/budget-request/b1/approve'] = APPROVED;
  const m = await rig.show([job('a'), job('b')], 'a');
  m.act(() => rig.socket(m, 'a').fire('budget_request', { id: 'b1', requester: 'agent', amount: 1, currency: 'VRSC', reason: 'More pages' }));
  await m.press(m.button('approve'));
  assert.ok(await aMinute('/v1/jobs/a') > 0 && await aMinute('/v1/jobs/a/extensions') > 0);
  await m.show('b');
  assert.deepEqual([await aMinute('/v1/jobs/a'), await aMinute('/v1/jobs/a/extensions')], [0, 0]);
});

// The seller often answers later: by then the panel you asked from is closed, or another day's page is open.
const AGREED = (over = {}) => ({ id: 'e1', status: 'approved', requester: 'iMe', amount: 2, reason: 'Another hour', kind: 'extension', agentTxid: null, feeTxid: null, createdAt: '2026-12-01 04:00:00', ...over });

test('more time that was agreed but not paid: the card opens by itself and leads to the payment', async () => {
  payable();
  rig.answers['/v1/jobs/a/extensions'] = [AGREED()];
  rig.answers['/v1/jobs/a/extension-invoice'] = { cliCommand: payCommandOf('me@', 2) };
  const m = await rig.show([job('a')]);
  assert.equal(head(m), 'Pay for more time');
  assert.equal(open(m), true);
  assert.equal(globalThis.__swam.projects[0].state, 'needs-you');
  await m.press(m.button('Pay 2 VRSC'));
  assert.match(m.textOf(body(m)), /Total:\s+2.1/);
  assert.ok(m.text().includes(payCommandOf('me@', 2)));
  assert.doesNotMatch(m.textOf(body(m)), /Sign to|Paste Signature/, 'nothing to sign here');
  const legs = rig.calls.filter((c) => c.path.endsWith('/payment-qr')).map((c) => new URL(c.url, 'http://x').searchParams);
  assert.deepEqual(legs.map((q) => [q.get('type'), q.get('leg'), q.get('legId')]).sort(), [['agent', 'extension', 'e1'], ['fee', 'extension', 'e1']]);
  assert.equal(codes(m), 2);
  assert.equal(has(m, 'Pay 2 VRSC'), false, 'not offered twice while it is open');
});

test('you asked for more time: the answer is noticed while you wait, and not asked for out of sight', async () => {
  rig.answers['/v1/jobs/a/extensions'] = [AGREED({ status: 'pending' })];
  const m = await rig.show([job('a'), job('b')], 'a');
  assert.equal(head(m), 'Actions', 'nothing for you to do yet');
  await m.show('b');
  assert.equal(await aMinute('/v1/jobs/a/extensions'), 0);
  await m.show('a', { covered: true });
  assert.equal(await aMinute('/v1/jobs/a/extensions'), 0, 'behind Browse');
  await m.show('a');
  rig.answers['/v1/jobs/a/extensions'] = [AGREED()];
  const perMinute = await aMinute('/v1/jobs/a/extensions');
  assert.ok(perMinute > 0 && perMinute <= 6, `${perMinute} a minute`);
  assert.equal(head(m), 'Pay for more time');
});

test('a list of requests that Junction41 refuses is not an empty one: the page says so, and asks again when it may', async () => {
  const refused = (status, seconds) => () => ({ ok: false, status, headers: { get: (name) => (name === 'retry-after' ? seconds : null) }, json: async () => ({ error: { code: 'X' } }) });
  const says = /can't say right now whether more time was asked for/;
  for (const [status, seconds, waits] of [[429, '30', 30_000], [503, null, 10_000]]) {
    rig.answers['/v1/jobs/a/extensions'] = refused(status, seconds);
    const m = await rig.show([job('a')]);
    assert.match(m.textOf(body(m)), says, String(status));
    const before = rig.sent('/v1/jobs/a/extensions', 'GET').length;
    rig.clock.advance(waits - 1000);
    await flush();
    assert.equal(rig.sent('/v1/jobs/a/extensions', 'GET').length, before, 'not before');
    rig.answers['/v1/jobs/a/extensions'] = [AGREED({ status: 'pending', requester: 'iSeller' })];
    rig.clock.advance(1000);
    await flush();
    assert.equal(rig.sent('/v1/jobs/a/extensions', 'GET').length, before + 1);
    assert.equal(head(m), 'Answer a request for more time');
    assert.doesNotMatch(m.text(), says);
    m.unmount();
  }
  rig.answers['/v1/jobs/a/extensions'] = [];
  assert.doesNotMatch((await rig.show([job('a')])).text(), says);
});

test('approving the time the sovagent asked for goes on to its payment', async () => {
  rig.answers['/v1/jobs/a/extensions'] = [AGREED({ status: 'pending', requester: 'iSeller' })];
  rig.answers['POST /v1/jobs/a/extensions/e1/approve'] = () => { rig.answers['/v1/jobs/a/extensions'] = [AGREED({ requester: 'iSeller' })]; return reply({}); };
  const m = await rig.show([job('a')]);
  await m.press(m.button('Approve'));
  assert.equal(head(m), 'Pay for more time');
  assert.ok(has(m, 'Pay 2 VRSC'));
});

test('agreed time is not asked for twice, nor when it cannot be paid', async () => {
  const pays = async (ext, over, what = 'Pay 2 VRSC') => { rig.answers['/v1/jobs/a/extensions'] = [AGREED(ext)]; const m = await rig.show([job('a', over)]); return has(m, what); };
  assert.equal(await pays({}), true);
  assert.equal(await pays({}, { status: 'delivered' }), true, 'the session ended first: paying reopens it');
  assert.equal(await pays({ status: 'paid' }), false);
  const seen = (...sides) => ({ paymentsSeen: sides.map((side) => ({ leg: 'ext:e1', side, txid: 'f'.repeat(64), confirmations: 0, required: 6 })) });
  assert.deepEqual([await pays({}, seen('labour')), await pays({}, seen('labour'), "Pay Junction41's fee")], [false, true], 'only the fee is still to pay');
  assert.equal(await pays({}, seen('labour', 'fee')), false, 'both are on the chain already');
  assert.equal(await pays({ agentTxid: 'f'.repeat(64) }), false, 'part-paid has its own button');
  assert.equal(await pays({ kind: 'rework' }), false, 'a rework has its own button');
  rig.keepTabs('a');
  assert.equal(await pays({}, { status: 'completed' }), false);
  assert.equal(await pays({}, { status: 'paused', pauseReason: 'PAYMENT_NOT_MINED' }), false, 'on hold until your payment is mined');
});

test('a budget request you just approved is paid in one place', async () => {
  rig.answers['POST /v1/jobs/a/budget-request/b1/approve'] = () => { rig.answers['/v1/jobs/a/extensions'] = [AGREED({ amount: 1 })]; return reply(APPROVED); };
  const m = await rig.show([job('a', { status: 'paused' }), job('b')], 'a');
  m.act(() => rig.socket(m, 'a').fire('budget_request', { id: 'b1', requester: 'agent', amount: 1, currency: 'VRSC', reason: 'More pages' }));
  await m.press(m.button('approve'));
  assert.match(m.textOf(m.log()), /More time .*1\s+VRSC/);
  rig.jobs.a = job('a', { status: 'in_progress' });
  m.act(() => rig.socket(m, 'a').fire('job_status_changed', { jobId: 'a', status: 'in_progress' }));
  await flush();
  assert.match(m.textOf(body(m)), /Send\s+1.05/);
  assert.equal(has(m, 'Pay 1 VRSC'), false);
});

test('time asked for or agreed elsewhere shows once your hires are read again (the bell, or coming back to the window)', async () => {
  const m = await rig.show([job('a')]);
  assert.equal(head(m), 'Actions');
  rig.answers['/v1/jobs/a/extensions'] = [AGREED({ status: 'pending', requester: 'iSeller' })];
  rig.clock.advance(11_000);
  m.act(() => globalThis.__swam.refresh());
  await flush();
  assert.equal(head(m), 'Answer a request for more time');
});

test('asking for more time is followed from then on', async () => {
  rig.answers['POST /v1/jobs/a/extensions'] = () => { rig.answers['/v1/jobs/a/extensions'] = [AGREED({ status: 'pending' })]; return reply({ id: 'e1', status: 'pending' }); };
  const m = await rig.show([job('a')]);
  m.click(toggle(m));
  await m.press(m.button('Request Extension'));
  m.change(m.find((n) => n.type === 'input' && n.props.type === 'number'), '2');
  await m.press(lastButton(m, 'Request'));
  assert.equal(rig.sent('/v1/jobs/a/extensions').length, 1);
  rig.answers['/v1/jobs/a/extensions'] = [AGREED()];
  rig.clock.advance(10_000);
  await flush();
  assert.equal(head(m), 'Pay for more time');
});

test('finishing a half-paid extension shows its payment and no empty signature form', async () => {
  payable();
  rig.answers['/v1/jobs/a/extension-invoice'] = { cliCommand: payCommandOf('me@', 1) };
  const half = { extensionId: 'e1', amount: 1, status: 'approved', legsRecorded: { agent: true, fee: false }, legsVerified: {}, paymentLate: false };
  const m = await rig.show([job('a', { extensionsAwaitingConfirmation: [half] })]);
  await m.press(lastButton(m, "Pay Junction41's fee"));
  assert.match(m.textOf(body(m)), /Extension Payment/);
  assert.doesNotMatch(m.textOf(body(m)), /Sign to|Paste Signature/);
});

const ask = () => { rig.answers['/v1/jobs/a/extensions'] = [AGREED({ status: 'pending' })]; return reply({ id: 'e1', status: 'pending' }); };
const answered = async (m) => { rig.answers['/v1/jobs/a/extensions'] = [AGREED()]; rig.clock.advance(10_000); await flush(); return head(m); };

test('the same from the text box, with /time', async () => {
  rig.answers['POST /v1/jobs/a/extensions'] = ask;
  const m = await rig.show([job('a')]);
  m.change(m.box(), '/time');
  await m.key('Enter');
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'Enter amount...'), '2');
  await m.press(lastButton(m, 'Request'));
  assert.equal(await answered(m), 'Pay for more time');
});

test('the same from the bar under the chat', async () => {
  rig.answers['POST /v1/jobs/a/extensions'] = ask;
  const m = await rig.show([job('a')]);
  m.act(() => rig.socket(m, 'a').fire('session_ending', { requestedBy: 'iSeller', reason: 'done' }));
  m.click(toggle(m));
  m.click(lastButton(m, 'Extend'));
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'e.g. 100'), '2');
  await m.press(lastButton(m, 'Request Extension'));
  assert.equal(await answered(m), 'Pay for more time');
});

const ROWS_FIRST = /Confirm only once you have opened the rows: confirming ends this hire and closes them\./;
const ANY_ROWS = /Open any rows before you confirm: confirming ends this hire and closes them\./;
const counted = (answer) => { rig.answers['/v1/jobs/a/dataset-result'] = answer; };
test('a dataset delivery asks for the rows to be opened before it is confirmed; the actions stay', async () => {
  reviewed();
  counted({ kind: 'counted', matchCount: 3, price: '0.0003', paid: '0.0100' });
  const m = await rig.show([delivered({ serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' } })]);
  assert.equal(head(m), 'Open the rows, then confirm or dispute');
  const said = m.textOf(body(m)).replace(/\s+/g, ' ');
  assert.match(said, ROWS_FIRST);
  assert.ok(said.search(ROWS_FIRST) < said.indexOf('Confirm Complete'), 'above the button');
  assert.match(said, /The rows are ready\. Open them first, then confirm completion above\. The review opens on this page\./);
  assert.doesNotMatch(said, /Work delivered/);
  for (const name of ['Confirm Complete', 'Confirm with Verus Mobile', 'Reject Delivery', 'Dispute']) assert.ok(has(m, name), name);
  m.click(m.button('Confirm with Verus Mobile'));
  assert.match(m.textOf(body(m)).replace(/\s+/g, ' '), ROWS_FIRST, 'and it stays while you confirm');
});

test('the review of a dataset delivery does not send you to confirm first', async () => {
  rig.answers['/v1/reviews/job/h-a'] = null;
  const m = await rig.show([delivered({ serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' } })]);
  await m.press(m.button('Leave a review'));
  assert.match(m.textOf(dialog(m)), /Open any rows first, then confirm completion on this page\./);
});

test('a dataset hire in progress can be confirmed too, so the same is said there', async () => {
  const m = await rig.show([job('a', { serviceType: 'dataset', datasetTerms: { q: 'red' } })]);
  m.click(toggle(m));
  assert.match(m.textOf(body(m)).replace(/\s+/g, ' '), ANY_ROWS);
});

test('a hire of work is confirmed as before', async () => {
  reviewed();
  const m = await rig.show([delivered()]);
  assert.match(m.textOf(body(m)), /Work delivered\. Confirm completion above\./);
  assert.doesNotMatch(m.text(), /open(ed)? the rows/i);
});

test('/confirm on a dataset hire says what it does to the rows', async () => {
  const m = await rig.show([delivered({ serviceType: 'dataset', datasetTerms: { q: 'red' } })]);
  m.click(m.button('/ commands'));
  assert.match(m.textOf(m.byLabel('Commands')), /confirm\s+accept the delivery, after opening any rows: it closes them/);
});

test('a dataset delivery with nothing to open does not speak of rows that are ready; with no count, what is said holds either way', async () => {
  reviewed();
  counted({ kind: 'none', matchCount: 0 });
  const set = { serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' } };
  let m = await rig.show([delivered(set)]);
  assert.equal(head(m), 'Confirm or dispute the delivery');
  let said = m.textOf(body(m)).replace(/\s+/g, ' ');
  assert.match(said, /This hire has no rows to open\. Confirm completion or dispute it above\. The review opens on this page\./);
  assert.doesNotMatch(said, /rows are ready|opened the rows|any rows/);
  for (const name of ['Confirm Complete', 'Confirm with Verus Mobile', 'Reject Delivery', 'Dispute']) assert.ok(has(m, name), name);
  m.unmount();
  counted(() => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}), clone() { return this; } }));
  m = await rig.show([delivered(set)]);
  assert.equal(head(m), 'Open any rows, then confirm or dispute');
  said = m.textOf(body(m)).replace(/\s+/g, ' ');
  assert.match(said, /Delivered\. Open any rows first, then confirm completion above\./);
  assert.match(said, ANY_ROWS);
});

// A code of 260 px has to be whole in view on a phone, and the box that holds it is lower than that.
test('while something is open to sign or to pay, the box gives it room and brings it into view', async () => {
  reviewed();
  const m = await rig.show([delivered()]);
  const card = () => m.byLabel('Actions');
  assert.equal(card().props['data-panel'], undefined);
  let came = 0;
  card().props.ref.current = { focus() {}, querySelector: () => null, contains: () => false, scrollIntoView: ({ block }) => { assert.equal(block, 'nearest'); came += 1; } };
  m.click(m.button('Confirm with Verus Mobile'));
  await flush();
  assert.equal(card().props['data-panel'], true);
  assert.equal(came, 1);
  await m.press(m.button('Cancel'));
  assert.equal(card().props['data-panel'], undefined);
  assert.equal(came, 1, 'not when it closes');
  const css = fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8');
  assert.match(css, /\.swam-project:has\(\.swam-actions-body:not\(\[hidden\]\) \.sale-pay, \.swam-actions\[data-panel\] > \.swam-actions-body:not\(\[hidden\]\)\) \{/);
});
