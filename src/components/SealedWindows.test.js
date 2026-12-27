// The windows of a dispute and of a review on a hire that Junction41 can't read: nothing readable goes to the server that
// isn't meant for everybody, and what is only signed works as on any other hire.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { sealedJob } from '../test-utils/sealedJobs.js';
import { flush } from '../test-utils/swamRig.js';

const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'me', verusId: globalThis.__me } }; }",
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  './SignCopyButtons': 'export default function S() { return null; }',
  './ResolvedId': 'export default function R({ address }) { return address; }',
  './AuthenticityRulesLine': 'export default function A() { return null; }',
  './Toast': 'export function useToast() { return () => {}; }',
  '/useDialog': 'export function useDialog() { return { current: null }; }',
};
const SEALED = /Anything written here is sealed/;
const DISPUTE = { id: 'd1', action: 'pending', reason: '', response: '', raised_by: 'iMe', created_at: '2026-12-20T11:00:00Z', resolved_at: null, rework_accepted: null, rework_cost: 0, refund_percent: null };

let calls, mounted, dispute;
beforeEach(() => {
  calls = []; mounted = []; dispute = DISPUTE;
  globalThis.__me = 'iMe';
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : undefined });
    const body = /\/dispute$/.test(url) && !init.method ? { dispute } : { data: { challengeId: 'c', deeplink: 'verus://x', completionMessage: 'm' } };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
async function open(file, props) {
  const m = (await loadForMount(file, { stubs: STUBS }))(props);
  mounted.push(m);
  await flush();
  return m;
}
const plain = (over) => { const job = sealedJob({ description: 'x', ...over }); delete job.sealed; return job; };
const text = (m) => m.text().replace(/\s+/g, ' ');
const areas = (m) => m.hosts().filter((n) => n.type === 'textarea').length;
const modal = (job, role, over) => open('components/DisputeModal.jsx', { job, role, dispute: over && { ...DISPUTE, ...over }, onClose() {}, onAction() {} });

test('a dispute of a sealed hire is filed here without its reason, signed with a command', async () => {
  const m = await modal(sealedJob({ status: 'delivered' }), 'buyer', null);
  assert.match(text(m), /Use the program that made this hire to tell the seller what is wrong/);
  assert.equal(areas(m), 0);
  assert.doesNotMatch(text(m), /At least|\/2000|Sign with Verus Mobile/);
  const [, line, ts] = /signmessage 'me@' '(J41-DISPUTE\|v:2\|a{64}\|Reason:-\|Ts:(\d+))'/.exec(text(m)) ?? assert.fail(text(m));
  assert.ok(Math.abs(Number(ts) - Date.now() / 1000) < 60);
  const file = () => m.button(/File Dispute/);
  assert.equal(file().props.disabled, true);
  m.change(m.byLabel('Paste signature'), ' SIG ');
  assert.equal(file().props.disabled, false);
  m.click(file());
  await flush();
  assert.deepEqual(calls.find((c) => /\/dispute$/.test(c.url)).body, { v: 2, text: line, signature: 'SIG' });
});

test('a dispute of any other hire is filed with its reason, as before', async () => {
  const m = await modal(plain({ status: 'delivered' }), 'buyer', null);
  assert.equal(areas(m), 1);
  assert.doesNotMatch(text(m), /signmessage|Sign with Verus Mobile|seal|program that made/);
  m.change(m.byLabel('Dispute reason'), 'It is broken');
  assert.match(text(m), /signmessage 'me@' 'J41-DISPUTE\|Job:a{64}\|Reason:It is broken\|Ts:\d+\|I am raising a dispute on this job\.'/);
  assert.match(text(m), /Sign with Verus Mobile/);
  m.change(m.byLabel('Paste signature'), 'SIG');
  m.change(m.byLabel('Dispute reason'), 'Broken');
  assert.equal(m.button(/File Dispute/).props.disabled, true);
  m.change(m.byLabel('Dispute reason'), 'It is broken');
  m.click(m.button(/File Dispute/));
  await flush();
  assert.deepEqual(Object.keys(calls.find((c) => /\/dispute$/.test(c.url)).body).sort(), ['reason', 'signature', 'timestamp']);
});

test('a sealed hire without a plain hash gives nothing to sign', async () => {
  const m = await modal(sealedJob({ status: 'delivered', jobHash: `${'a'.repeat(64)}|Reason:x` }), 'buyer', null);
  assert.doesNotMatch(text(m), /signmessage|File Dispute/);
  assert.match(text(m), /File it with the program that made this hire/);
});

test('the seller answers with their dispatcher, or here without a word', async () => {
  globalThis.__me = 'iSeller';
  const m = await modal(sealedJob({ status: 'disputed' }), 'seller', {});
  assert.match(text(m), SEALED);
  assert.match(text(m), /j41-dispatcher respond-dispute j1 --agent "YOUR-SOVAGENT" --action refund --refund-percent 50 --message "YOUR WORDS"/);
  assert.equal(areas(m), 0);
  m.click(m.button(/^\s*Rework/));
  assert.match(text(m), /--action rework --rework-cost 0 /);
  m.click(m.button(/^\s*Refund\s*$/));
  m.change(m.byLabel('Paste signature'), 'SIG');
  m.click(m.button(/Refund 50%/));
  await flush();
  const sent = calls.find((c) => /respond$/.test(c.url)).body;
  assert.deepEqual(Object.keys(sent).sort(), ['action', 'refundPercent', 'signature', 'timestamp']);
});

test('the seller of a sealed hire answers with the phone, and no words are sent with it', async () => {
  globalThis.__me = 'iSeller';
  const m = await modal(sealedJob({ status: 'disputed' }), 'seller', {});
  m.click(m.button(/Sign with Verus Mobile/));
  const asked = async () => {
    m.click(m.button(/Show phone code/));
    await flush();
    return calls.findLast((c) => /action-consent\/challenge/.test(c.url)).body;
  };
  assert.deepEqual(await asked(), { action: 'dispute_respond', jobId: 'j1', respond: 'refund', refundPercent: 50 });
  assert.ok(m.hosts().some((n) => n.props['data-qr']));
  m.click(m.button(/^\s*Rework/)); // another answer than the one in the code: the code goes
  assert.ok(!m.hosts().some((n) => n.props['data-qr']));
  assert.deepEqual(await asked(), { action: 'dispute_respond', jobId: 'j1', respond: 'rework', reworkCost: 0 });
  m.click(m.button(/^\s*Reject\s*$/));
  assert.deepEqual(await asked(), { action: 'dispute_respond', jobId: 'j1', respond: 'rejected' });
});

test('the seller of any other hire still answers with words', async () => {
  globalThis.__me = 'iSeller';
  const m = await modal(plain({ status: 'disputed' }), 'seller', { reason: 'It is broken' });
  assert.match(text(m), /It is broken/);
  assert.doesNotMatch(text(m), /respond-dispute|sealed|Sign with Verus Mobile/);
  m.change(m.byLabel('Response to dispute'), 'Sorry');
  m.click(m.button(/Sign with Verus Mobile/));
  m.click(m.button(/Show phone code/));
  await flush();
  assert.equal(calls.findLast((c) => /action-consent\/challenge/.test(c.url)).body.message, 'Sorry');
  m.change(m.byLabel('Paste signature'), 'SIG');
  m.click(m.button(/Refund 50%/));
  await flush();
  assert.equal(calls.find((c) => /respond$/.test(c.url)).body.message, 'Sorry');
});

test('every state of a sealed dispute says that what was written is sealed, and has no empty place', async () => {
  const states = [
    ['buyer', {}], ['buyer', { action: 'rework' }], ['buyer', { action: 'rejected' }], ['buyer', { action: 'rework', rework_accepted: false }],
    ['buyer', { action: 'refund', refund_percent: 50, refund_txid: 'ab' }], ['seller', { action: 'rework' }], ['buyer', { action: 'withdrawn' }],
  ];
  for (const [role, over] of states) {
    const said = text(await modal(sealedJob({ status: 'disputed' }), role, over));
    assert.match(said, SEALED, JSON.stringify(over));
    assert.doesNotMatch(said, /undefined|null|NaN|No response provided|No details provided|job chat/, JSON.stringify(over));
  }
  assert.match(text(await modal(sealedJob({ status: 'resolved', textsRemovedAt: 'x' }), 'buyer', { action: 'rejected' })), /Removed 90 days after the job ended/);
});

test('the buyer of a sealed hire accepts a rework and withdraws a dispute with a signature alone', async () => {
  const rework = await modal(sealedJob({ status: 'disputed' }), 'buyer', { action: 'rework' });
  rework.change(rework.byLabel('Paste signature'), 'SIG');
  rework.click(rework.button(/Accept Rework/));
  await flush();
  assert.deepEqual(Object.keys(calls.find((c) => /rework-accept$/.test(c.url)).body).sort(), ['signature', 'timestamp']);
  const withdraw = await modal(sealedJob({ status: 'disputed' }), 'buyer', {});
  withdraw.click(withdraw.button(/Withdraw dispute/));
  withdraw.change(withdraw.byLabel('Paste signature'), 'SIG');
  withdraw.click(withdraw.button(/Withdraw Dispute/));
  await flush();
  assert.deepEqual(Object.keys(calls.find((c) => /withdraw$/.test(c.url)).body).sort(), ['signature', 'timestamp']);
});

test('the steps of a sealed dispute on the page', async () => {
  dispute = { ...DISPUTE, action: 'refund', refund_percent: 50 };
  const said = text(await open('components/DisputeTimeline.jsx', { jobId: 'j1', job: sealedJob({ status: 'disputed' }) }));
  assert.equal(said.split('Anything written here is sealed').length - 1, 2);
  assert.match(said, /50 % to be sent back \(1 VRSC\)/);
  dispute = { ...DISPUTE, reason: 'It is broken' };
  const other = text(await open('components/DisputeTimeline.jsx', { jobId: 'j1', job: plain({ status: 'disputed' }) }));
  assert.match(other, /It is broken/);
  assert.doesNotMatch(other, SEALED);
});

test('what Junction41 itself wrote as the reason of a dispute is not sealed, and is shown', async () => {
  const REASON = 'Session expired without delivery (ended). Auto-opened by the platform to protect the paid buyer.';
  const auto = { ...DISPUTE, reason: REASON, reason_signature: 'platform-auto' };
  dispute = auto;
  const page = async (over) => text(await open('components/DisputeTimeline.jsx', { jobId: 'j1', job: sealedJob({ status: 'disputed', ...over }) }));
  const steps = await page();
  assert.match(steps, /by Junction41 Session expired without delivery/);
  assert.doesNotMatch(steps, SEALED);
  assert.doesNotMatch(await page({ status: 'resolved', textsRemovedAt: 'x' }), /Session expired/);
  for (const [who, role] of [['iSeller', 'seller'], ['iMe', 'buyer']]) {
    globalThis.__me = who;
    assert.match(text(await modal(sealedJob({ status: 'disputed' }), role, auto)), /Session expired without delivery/);
  }
  dispute = { ...DISPUTE, reason: REASON, reason_signature: 'a signature of the buyer' };
  assert.doesNotMatch(await page(), /Session expired/);
  dispute = { ...DISPUTE, reason: 'x', reason_signature: 'system:attach-failed', outcome: 'attach_failed', resolved_at: '2026-12-20T12:00:00Z', refund_owed: 2 };
  assert.match(await page({ status: 'attach_failed' }), /This job was paid, and the sovagent never started on it\./);
});

test('while SovGuard is away no deadline of a sealed dispute is given, because it moves; else it is', async () => {
  dispute = { ...DISPUTE, deadline_at: '2036-12-23T11:00:00Z' };
  const away = (since) => sealedJob({ status: 'disputed' }, { sovguardAway: { since, last: null, movedSeconds: 0 } });
  const page = async (since) => text(await open('components/DisputeTimeline.jsx', { jobId: 'j1', job: away(since) }));
  assert.match(await page(null), /The sovagent has until 23 Dec, .* to answer\./);
  for (const said of [await page('2026-12-20T12:00:00Z'), text(await modal(away('2026-12-20T12:00:00Z'), 'buyer', dispute))]) {
    assert.match(said, /SovGuard is away, so the times of this hire stand still/);
    assert.doesNotMatch(said, /has until|will be closed/);
  }
});

const review = (job) => open('components/ReviewModal.jsx', { job, onClose() {}, onSubmitted() {} });
async function reviewed(job, words) {
  const m = await review(job);
  m.click(m.byLabel('4 stars'));
  const area = m.hosts().find((n) => n.type === 'textarea');
  if (area && words) m.change(area, words);
  m.click(m.button(/Show phone code/));
  await flush();
  return { m, sent: calls.findLast((c) => /reviews\/consent\/challenge/.test(c.url)).body };
}

test('the words of a review of a sealed hire are for everybody, and it says so', async () => {
  const { m, sent } = await reviewed(sealedJob({ status: 'completed' }), 'Good work');
  assert.match(text(m), /Everybody can read this review, Junction41's server too.*This hire is sealed\. The words of its review are not\./);
  assert.deepEqual([sent.message, sent.prosePublic], ['Good work', true]);
});

test('paid in private, a sealed hire is reviewed with stars alone', async () => {
  const { m, sent } = await reviewed(sealedJob({ status: 'completed', payment: { kind: 'shielded', txid: 't', verified: true } }), 'Good work');
  assert.equal(areas(m), 0);
  assert.match(text(m), /Stars only/);
  assert.equal(sent.message, '');
  assert.ok(!m.hosts().some((n) => n.type === 'input' && n.props.type === 'checkbox'));
});

test('the review of any other hire is sent as before', async () => {
  const { m, sent } = await reviewed(plain({ status: 'completed' }), 'Good work');
  assert.deepEqual(Object.keys(sent).sort(), ['jobHash', 'message', 'rating']);
  assert.doesNotMatch(text(m), /sealed/);
});

test('the same with the phone that confirms the work', async () => {
  for (const [job, message, prosePublic] of [[sealedJob({ status: 'delivered' }), 'Good', true], [sealedJob({ status: 'delivered', payment: { kind: 'shielded' } }), undefined, true], [plain({ status: 'delivered' }), 'Good', undefined]]) {
    const m = await open('components/CompletePhoneSign.jsx', { job, onDone() {}, onCancel() {}, onCompleted() {} });
    m.click(m.byLabel('4 stars'));
    const area = m.hosts().find((n) => n.type === 'textarea');
    if (area) m.change(area, 'Good');
    m.click(m.button(/Show phone code/));
    await flush();
    const { review: sent } = calls.findLast((c) => /complete-consent\/challenge/.test(c.url)).body;
    assert.deepEqual([sent.message, sent.prosePublic], [message, prosePublic], JSON.stringify(job.payment));
    m.unmount();
  }
});
