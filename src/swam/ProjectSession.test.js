// An open project: its connection and data while in the background, its conversation while shown (spec 2026-12-15 §9.2).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { flush, job, reply, swamRig, T, textBox as input } from '../test-utils/swamRig.js';
import { shortTime } from '../utils/date.js';

const rig = swamRig();
beforeEach(rig.start);
afterEach(rig.stop);
const { show } = rig;
const reads = () => rig.calls.map((c) => c.url);

const textIn = (m, id) => m.textOf(m.section(id)).replace(/\s+/g, ' ').trim();
const one = async (over, answer = {}) => { Object.assign(rig.answers, answer); const m = await show([job('a', over)]); return m.text(); };
const jobReads = (id) => reads().filter((u) => u === `/v1/jobs/${id}`).length;

test('two open projects: only the one shown polls, the other shows nothing and keeps its connection', async () => {
  const m = await show([job('a', { status: 'delivered' }), job('b', { status: 'delivered' })], 'a');
  assert.equal(rig.sockets.length, 2);
  assert.match(textIn(m, 'a'), /Work a/);
  assert.equal(textIn(m, 'b'), '');
  const [a, b] = [jobReads('a'), jobReads('b')];
  rig.clock.advance(15_000);
  await flush();
  assert.equal(jobReads('a') - a, 3);
  assert.equal(jobReads('b') - b, 0);
});

test('a change in a background project updates its tab, with one request', async () => {
  const m = await show([job('a'), job('b')], 'a');
  rig.jobs.b = job('b', { status: 'delivered' });
  const socketB = rig.socket(m, 'b');
  await flush();
  const read = rig.calls.length;
  m.act(() => socketB.fire('job_status_changed', { status: 'delivered' }));
  await flush();
  assert.deepEqual(reads().slice(read).filter((u) => !u.includes('/reviews/')), ['/v1/jobs/b']);
  assert.deepEqual(globalThis.__swam.projects.find((p) => p.id === 'b').needs, { label: 'Confirm or dispute the delivery' });
  assert.equal(textIn(m, 'b'), '');
});

test('what arrives over a background chat marks its tab', async () => {
  const m = await show([job('a'), job('b')], 'a');
  const b = rig.socket(m, 'b');
  m.act(() => b.fire('message', { id: 'm1', senderVerusId: 'iSeller', content: 'hello', createdAt: T(3) }));
  m.act(() => b.fire('budget_request', { id: 'r1', requester: 'agent', amount: 1 }));
  await flush();
  assert.equal(globalThis.__swam.extras.b.unread, 1);
  assert.deepEqual(globalThis.__swam.projects.find((p) => p.id === 'b').needs, { label: 'Answer a budget request' });
  await m.show('b');
  assert.equal(globalThis.__swam.extras.b.unread, 0);
});

test('a finished project opens no connection and still shows its messages', async () => {
  rig.answers['/v1/jobs/a/messages'] = () => reply([{ id: 'm1', senderVerusId: 'iSeller', content: 'here it is', createdAt: T(3) }], { total: 1 });
  rig.keepTabs('a');
  const m = await show([job('a', { status: 'completed', payment: {}, timestamps: { requested: T(1), accepted: T(2), completed: T(4) } })]);
  assert.equal(rig.sockets.length, 0);
  assert.match(m.text(), /accepted .* here it is .*Completed/);
  assert.equal(input(m).props.disabled, true);
});

// Each card shows the part it is made from.
test('hired: who, what, the price and the bounty it came from', async () => {
  const m = await show([job('a', { bountyId: 'b7', description: 'Logo ideas\nthree of them' })]);
  assert.match(m.text(), /Logo ideas three of them Hired sovagent-a\.agentplatform@ 2 VRSC/);
  assert.equal(m.find((n) => n.type === 'a' && m.textOf(n) === 'From bounty').props.href, '/bounties/b7');
  m.click(m.button('sovagent-a.agentplatform@'));
  assert.deepEqual(globalThis.__looked, ['a']);
});

test('not accepted yet: whether the sovagent is there to answer', async () => {
  const waiting = { status: 'requested', payment: {}, timestamps: { requested: T(1) } };
  assert.match(await one({ ...waiting, seller: { lastSeenAt: new Date(Date.now() - 20_000).toISOString() } }), /Waiting for it to accept\. It is online\./);
  assert.match(await one({ ...waiting, seller: { lastSeenAt: new Date(Date.now() - 3 * 3600_000).toISOString() } }), /Last seen 3 h ago/);
  assert.match(await one({ ...waiting, seller: {} }), /It has not been online yet/);
});

test('paid: each part, and the one that is missing', async () => {
  assert.match(await one({}), /accepted, paid (?!the)/);
  assert.match(await one({ status: 'accepted', payment: { txid: 't' } }), /accepted, paid the sovagent but not Junction41's fee/);
  assert.match(await one({ status: 'accepted', payment: { platformFeeTxid: 't' } }), /accepted, paid Junction41's fee but not the sovagent/);
});

test('started, and how long is left; the project is read again while the clock runs', async () => {
  const m = await show([job('a', { session: { minutes: 600, startedAt: T(3), endsAt: T(13) } })]);
  assert.match(m.text(), /accepted, paid, started/);
  assert.match(m.text(), /Session ends/);
  assert.doesNotMatch(m.textOf(m.log()), /Session ends/, 'it stays in view, beside where you type');
  const before = jobReads('a');
  rig.clock.advance(30_000);
  await flush();
  assert.equal(jobReads('a') - before, 1);
});

test('machine access, and only its own buyer part', async () => {
  assert.match(await one({ serviceType: 'gpu-rental' }, { '/v1/jobs/a/rental-access': { ssh: { host: 'gpu.example', port: 22, user: 'u' } } }), /GPU access .* gpu\.example/);
});

test('the jailbox', async () => {
  assert.match(await one({ seller: { workspaceCapable: true } }, { '/v1/jailbox/a': null }), /Generate JailBox Token/);
});

test('a message that SovGuard stopped waits in the conversation for your yes; let through, it stands there', async () => {
  const m = await show([job('a')]);
  assert.doesNotMatch(m.text(), /SovGuard stopped/);
  const list = '/v1/jobs/a/held-messages';
  rig.answers[list] = [{ id: 'h1', jobId: 'a', status: 'held', holdReason: 'Suspicious URL detected in agent response', heldAt: T(12), expiresAt: '2026-12-02T12:00:00Z' }];
  rig.clock.advance(10_000);
  await flush();
  assert.match(m.textOf(m.log()), /SovGuard stopped a message from the sovagent .*a link that looks dangerous.*Let it through Refuse it/);
  rig.answers[`POST ${list}/h1/release`] = { status: 'released', messageId: 'm1' };
  rig.answers[list] = [];
  rig.answers['/v1/jobs/a/messages'] = () => reply([{ id: 'm1', senderVerusId: 'iSeller', content: 'the stopped text', createdAt: T(13) }], { total: 1 });
  await m.press(m.button('Let it through'));
  assert.equal(rig.sent(`${list}/h1/release`).length, 1);
  assert.match(m.textOf(m.log()), /the stopped text .*You let the message through/);
  assert.doesNotMatch(m.text(), /SovGuard stopped/);
});

test('a hire that wasn\'t paid in time: why it ended, and a late payment is reported right there', async () => {
  rig.keepTabs('a');
  const over = { status: 'cancelled', payment: {}, signatures: { request: 's', acceptance: 's' }, timestamps: { created: T(1), requested: T(1), accepted: null } };
  const m = await show([job('a', over)]);
  assert.match(m.textOf(m.log()), /Ended this hire: it wasn't paid in time .*Don't pay for it any more.*Did you pay for it\?/);
  assert.doesNotMatch(m.text(), /Cancelled/);
  const txid = 'ab'.repeat(32);
  const late = job('a', { ...over, payment: { txid, platformFeeTxid: txid, sellerRefund: { status: 'owed', message: 'The money comes back.' } } });
  rig.answers['POST /v1/jobs/a/payment-combined'] = () => { rig.jobs.a = late; return reply(late, { refundOwed: true }); };
  m.change(m.byLabel('Transaction number'), txid);
  m.act(() => m.find((n) => n.type === 'form' && m.textOf(n).includes('Transaction number')).props.onSubmit({ preventDefault() {} }));
  await flush();
  assert.deepEqual(rig.sent('/v1/jobs/a/payment-combined').map((c) => c.body), [{ txid }]);
  assert.match(m.textOf(m.log()), /has your payment on record\. It came too late for this hire\. The money comes back\./);
});

test('a hire that is over with nothing delivered: the buyer can say that it is settled, at the end of the conversation', async () => {
  rig.keepTabs('a');
  const m = await show([job('a', { status: 'resolved', settledAt: null })]);
  assert.match(m.textOf(m.log()), /Settled between you and the seller\? .*It changes no payment and no dispute/);
  rig.answers['POST /v1/jobs/a/settled'] = () => { rig.jobs.a = { ...rig.jobs.a, settledAt: T(9) }; return reply({ jobId: 'a', settledAt: T(9) }); };
  const before = jobReads('a');
  m.click(m.button('It is settled'));
  m.click(m.button('Yes, it is settled'));
  await flush();
  assert.equal(rig.sent('/v1/jobs/a/settled').length, 1);
  assert.ok(jobReads('a') > before);
  assert.match(m.textOf(m.log()), /You said on .* that this is settled/);
});

test('promised work that is late: the buyer can complain by command, or say that it is settled', async () => {
  const redo = { action: 'rework', reason: 'Wrong size', raised_by: 'iMe', rework_accepted: true, deadline_owner: 'seller', created_at: T(6) };
  const shows = async (deadline_at) => {
    rig.answers['/v1/jobs/a/dispute'] = () => ({ ok: true, status: 200, json: async () => ({ dispute: { ...redo, deadline_at } }) });
    const m = await show([job('a', { status: 'rework', settledAt: null })]);
    m.change(input(m), '/dis');
    return m;
  };
  const late = await shows(T(10));
  assert.match(late.text(), /something is wrong with the work/);
  assert.match(late.textOf(late.log()), /Settled between you and the seller\?/);
  const tooSoon = 'This hire is still running. You can say that it is settled when it is over or in dispute, or when work that was promised after a complaint is late.';
  rig.answers['POST /v1/jobs/a/settled'] = () => ({ ok: false, status: 409, headers: { get: () => null }, json: async () => ({ error: { code: 'HIRE_NOT_OVER', message: tooSoon } }) });
  late.click(late.button('It is settled'));
  await late.press(late.button('Yes, it is settled'));
  assert.ok(late.text().includes(tooSoon), 'the server\'s own sentence');
  const early = await shows(T(20));
  assert.doesNotMatch(early.text(), /something is wrong with the work|between you and the seller\?/);
});

test('a project out of sight isn\'t asked for stopped messages', async () => {
  const m = await show([job('a'), job('b')], 'a');
  const asked = (id) => rig.sent(`/v1/jobs/${id}/held-messages`, 'GET').length;
  const before = asked('a');
  await m.show('b');
  rig.clock.advance(30_000);
  await flush();
  assert.equal(asked('a'), before);
  assert.equal(asked('b') > 2, true);
});

test('a message that arrives while you are looking is not counted as new', async () => {
  const m = await show([job('a'), job('b')], 'a');
  m.act(() => rig.socket(m, 'a').fire('message', { id: 'm1', senderVerusId: 'iSeller', content: 'hello', createdAt: T(3) }));
  await m.show('b');
  assert.equal(globalThis.__swam.extras.a.unread, 0);
});

test('after the connection comes back the project itself is read again', async () => {
  const m = await show([job('a')]);
  const s = rig.socket(m, 'a');
  const before = rig.sent('/v1/jobs/a', 'GET').length;
  m.act(() => s.fire('disconnect', 'transport close'));
  m.act(() => s.fire('connect'));
  await flush();
  assert.equal(rig.sent('/v1/jobs/a', 'GET').length, before + 1);
});

test('delivered: what the sovagent sent, or that the time ran out', async () => {
  const delivered = { status: 'delivered', timestamps: { requested: T(1), accepted: T(2), delivered: T(5) } };
  assert.match(await one({ ...delivered, delivery: { hash: 'abc123', message: 'Three logos' } }), /Delivered .*Three logos abc123/);
  assert.match(await one({ ...delivered, session: { minutes: 60, startedAt: T(3), endsAt: T(4), closedByClock: true } }), /Session ended at its listed length\. Review what you received, then confirm, reject or dispute it below\./);
});

test('the dataset answer', async () => {
  const text = await one({ serviceType: 'dataset', datasetTerms: { q: 'red shoes' } }, { '/v1/jobs/a/dataset-result': { kind: 'none', question: 'red shoes' } });
  assert.match(text, /You asked: red shoes/);
  assert.match(text, /The seller has no rows that contain “red shoes”/);
  assert.match(text, /Waiting for the seller to mark this hire delivered/);
});

test('your review, with strong language behind a button', async () => {
  const review = { rating: 4, message: 'damn good', contentWarning: 'profanity', createdAt: T(6) };
  const text = await one({ status: 'delivered', timestamps: { requested: T(1), delivered: T(5) } }, { '/v1/reviews/job/h-a': review });
  assert.match(text, /Reviewed .*4 out of 5/);
  assert.match(text, /strong language/);
  assert.doesNotMatch(text, /damn good/);
});

test('a dispute: its history', async () => {
  assert.match(await one({ status: 'disputed' }, { '/v1/jobs/a/dispute': () => ({ ok: true, status: 200, json: async () => ({ dispute: { action: 'pending', reason: 'Wrong size', raised_by: 'iMe', created_at: T(6) } }) }) }), /Dispute Filed .* Wrong size/);
});

test('a hire that ended without finishing says how', async () => {
  rig.keepTabs('a');
  assert.match(await one({ status: 'cancelled' }), /Cancelled this hire/);
  assert.match(await one({ status: 'failed', failureReason: 'PAYMENT_EXPIRED' }), /Ended this hire/);
});

test('a hire that the seller declined: their no, why, and what they wrote, and nothing to pay or to rate', async () => {
  rig.keepTabs('a');
  const declined = { reason: 'invite_only', message: 'The seller picks who can order this, and didn\'t say yes to you. Look for another seller.', note: 'Members only' };
  const text = await one({ status: 'cancelled', declined, payment: { txid: null, platformFeeTxid: null, verified: false }, signatures: { request: 's', acceptance: 's' }, timestamps: { created: T(1), requested: T(1), accepted: null } });
  assert.match(text, /Declined by the seller .*The seller picks who can order this, and didn't say yes to you\. Look for another seller\. The seller wrote: Members only/);
  assert.doesNotMatch(text, /Cancelled|wasn't paid in time/);
  const paid = await one({ status: 'cancelled', declined, signatures: { request: 's' } });
  assert.doesNotMatch(paid, /Rate|Review/);
});

test('payment notices and safety alerts stay above the conversation', async () => {
  const m = await show([job('a', { payment: { txid: 't', platformFeeTxid: 'f', watchState: 'pending' }, extensionsAwaitingConfirmation: [{ legsRecorded: { agent: true, fee: true } }] })], 'a');
  assert.match(m.text(), /Payment pending .*Extension payment awaiting confirmations/);
  assert.doesNotMatch(m.textOf(m.log()), /Payment pending/);
  rig.answers['/v1/me/alerts'] = [{ id: 'x', jobId: 'b', severity: 'warning', title: 'Odd request' }];
  const m2 = await show([job('b')], 'b');
  assert.match(m2.text(), /Odd request/);
});

// The text box and the reader's place.
test('a half-typed message is still there after showing another project', async () => {
  const m = await show([job('a'), job('b')], 'a');
  m.change(input(m), 'could you al');
  await m.show('b');
  assert.equal(input(m).props.value, '');
  await m.show('a');
  assert.equal(input(m).props.value, 'could you al');
});

test('a new message scrolls to the end only if you were there; your own always does', async () => {
  const m = await show([job('a')]);
  const s = rig.socket(m, 'a');
  const el = { scrollTop: 600, clientHeight: 400, scrollHeight: 1000 };
  m.log().props.ref.current = el;
  const arrives = async (id) => { el.scrollHeight += 100; m.act(() => s.fire('message', { id, senderVerusId: 'iSeller', content: id, createdAt: T(4) })); await flush(); };
  await arrives('m1');
  assert.equal(el.scrollTop, 1100);
  // A picture loads before the browser reports that scroll: the end moved, the reader did not.
  el.scrollHeight += 500;
  m.act(() => m.log().props.onScroll({ currentTarget: el }));
  await arrives('m1b');
  assert.equal(el.scrollTop, el.scrollHeight, 'still following');
  el.scrollTop = 200;
  m.act(() => m.log().props.onScroll({ currentTarget: el }));
  await arrives('m2');
  assert.equal(el.scrollTop, 200, 'reading further up: left alone');
  m.change(input(m), 'mine');
  m.act(() => m.find((n) => n.type === 'form').props.onSubmit({ preventDefault() {} }));
  await flush();
  assert.equal(el.scrollTop, el.scrollHeight);
});

test('loading earlier messages keeps the one you were reading in place', async () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({ id: `m${i}`, senderVerusId: 'iSeller', content: `t${i}`, createdAt: new Date(Date.parse(T(3)) + i * 1000).toISOString() }));
  rig.answers['/v1/jobs/a/messages'] = (url) => {
    const q = new URL(url, 'http://x').searchParams;
    const from = Number(q.get('offset') || 0);
    return reply(rows.slice(from, from + Number(q.get('limit'))), { total: 300 });
  };
  const m = await show([job('a')]);
  const el = { scrollTop: 10, clientHeight: 400, scrollHeight: 1000 };
  m.log().props.ref.current = el;
  m.act(() => m.log().props.onScroll({ currentTarget: el }));
  const button = m.button('Earlier messages');
  m.click(button);
  el.scrollHeight = 3000;
  await flush();
  assert.equal(el.scrollTop, 2010);
});

test('behind Browse the session line does not read the job', async () => {
  const m = await show([job('a', { session: { minutes: 600, startedAt: T(3), endsAt: T(13) } })], 'a', { covered: true });
  assert.match(m.text(), /Session ends/);
  const reads = async () => { const before = jobReads('a'); rig.clock.advance(31_000); await flush(); return jobReads('a') - before; };
  const covered = await reads();
  await m.show('a');
  assert.ok(await reads() > covered, 'and in front of you it does');
  assert.equal(covered, 0);
});

test('behind Browse the project is still drawn, but nothing counts as read, nothing polls and nothing opens', async () => {
  rig.answers['/v1/jobs/a/messages'] = () => reply([{ id: 'm0', senderVerusId: 'iSeller', content: 'first', createdAt: T(3) }], { total: 1 });
  const m = await show([job('a', { status: 'delivered' })], 'a', { covered: true });
  const s = rig.socket(m, 'a');
  await flush();
  const receipts = () => s.emitted.filter(([e]) => e === 'read').length;
  const before = jobReads('a');
  m.act(() => s.fire('message', { id: 'm1', senderVerusId: 'iSeller', content: 'hello', createdAt: T(4) }));
  rig.clock.advance(20_000);
  await flush();
  assert.match(textIn(m, 'a'), /Work a/);
  assert.deepEqual([receipts(), jobReads('a') - before, globalThis.__swam.extras.a.unread], [0, 0, 1]);
  assert.equal(m.find((n) => n.props.role === 'dialog'), undefined);
  await m.show('a');
  assert.ok(receipts() > 0);
  assert.equal(globalThis.__swam.extras.a.unread, 0);
  assert.equal(m.find((n) => n.props.role === 'dialog').props['aria-label'], 'Leave a Review');
  await m.show('a', { covered: true });
  assert.equal(m.find((n) => n.props.role === 'dialog'), undefined, 'and it steps aside when Browse opens over it');
});

test('more time that was agreed, and whether it is paid', async () => {
  const ext = { id: 'e1', status: 'paid', requester: 'iMe', amount: 2, reason: 'Another hour', kind: 'extension', createdAt: '2026-12-01 04:00:00' };
  rig.answers['/v1/jobs/a/extensions'] = [ext];
  rig.keepTabs('a');
  let m = await show([job('a', { status: 'completed' })]);
  assert.match(textIn(m, 'a'), /More time Another hour 2 VRSC Paid/);
  rig.answers['/v1/jobs/a/extensions'] = [{ ...ext, status: 'approved' }];
  m = await show([job('a')]);
  assert.match(textIn(m, 'a'), /More time Another hour 2 VRSC Not paid yet/);
});

const BOUGHT = { serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' } }; // the old listing, without a catalog
const COUNTED = { '/v1/jobs/a/dataset-result': { kind: 'counted', question: '', matchCount: 412, price: '0.0412', paid: '0.0500' } };
const OPEN_ROWS = /j41-dispatcher artifacts BUYER a --out rows-a/;
test('the answer on a delivered dataset hire says how to open the rows, and until when', async () => {
  const until = new Date(Date.now() + 40 * 60000);
  const text = await one({ ...BOUGHT, status: 'delivered', delivery: { hash: 'h' }, timestamps: { accepted: T(2), delivered: T(5) }, reviewWindowExpiresAt: until.toISOString() }, COUNTED);
  assert.match(text, /The seller counted 412 rows .*Open the rows with the Junction41 dispatcher before/);
  assert.ok(text.includes(`before ${shortTime(until)}`), text);
  assert.match(text, OPEN_ROWS);
  assert.match(text, /j41-dispatcher buyers/);
});

test('before the delivery the answer already says how, and after the hire it says the rows are closed', async () => {
  const soon = await one(BOUGHT, COUNTED);
  assert.match(soon, /Once the seller marks this hire delivered, open the rows with the Junction41 dispatcher\./);
  assert.match(soon, OPEN_ROWS);
  rig.keepTabs('a');
  const done = await one({ ...BOUGHT, status: 'completed', timestamps: { accepted: T(2), delivered: T(5), completed: T(6) } }, COUNTED);
  assert.match(done, /The rows of this hire are closed/);
  assert.doesNotMatch(done, OPEN_ROWS);
});

test('a dataset hire its own clock closed: open the rows comes first', async () => {
  const text = await one({ ...BOUGHT, status: 'delivered', timestamps: { accepted: T(2), delivered: T(5) }, session: { minutes: 60, startedAt: T(3), endsAt: T(4), closedByClock: true } }, COUNTED);
  assert.match(text, /Session ended at its listed length\. Open the rows first, then confirm, reject or dispute this hire below\./);
});

test('before you have paid, the answer does not say that you did', async () => {
  const answer = { '/v1/jobs/a/dataset-result': { kind: 'short', matchCount: 412, price: '0.0412', paid: '0.0100' } };
  const unpaid = await one({ ...BOUGHT, status: 'accepted', payment: {} }, answer);
  assert.match(unpaid, /this hire pays 0\.0100 VRSC, so the rows stay closed/);
  assert.doesNotMatch(unpaid, /this hire paid/);
  assert.match(await one(BOUGHT, answer), /this hire paid 0\.0100 VRSC/);
});

test('a hidden character in what was asked is shown for what it is', async () => {
  assert.match(await one({ ...BOUGHT, datasetTerms: { v: 1, q: 're\u200bd' } }), /You asked: re\[hidden U\+200B\]d/);
});

test('a dataset hire its own clock closed, with nothing to open: it is not asked for', async () => {
  const text = await one({ ...BOUGHT, status: 'delivered', timestamps: { accepted: T(2), delivered: T(5) }, session: { minutes: 60, startedAt: T(3), endsAt: T(4), closedByClock: true } }, { '/v1/jobs/a/dataset-result': { kind: 'none', matchCount: 0 } });
  assert.match(text, /Session ended at its listed length\. This hire has no rows to open\. Confirm, reject or dispute it below\./);
});
