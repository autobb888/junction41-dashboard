// The one shape every part of the swam manager reads (spec 2026-12-15 §8). In step 1 it is built from a job; in
// step 2 the backend returns it, so nothing outside this file may read a job to decide what a project is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUN_BY } from '../test-utils/runBy.js';
import { allNodes, KIND_LABELS, needsYou, nodeKind, projectFromJob, projectTitle, stateLabel, waitsOnYou } from './project.js';
import { isDone } from './tabs.js';

const job = (over = {}) => ({
  id: 'j1', jobHash: 'h1', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller',
  serviceId: 's1', serviceType: 'agent', description: 'Logo ideas', amount: 2, currency: 'VRSC',
  payment: { txid: 't', platformFeeTxid: 'f', verified: true }, timestamps: { created: '2026-12-01T10:00:00Z' }, ...over,
});
const unpaid = { txid: null, platformFeeTxid: null };

test('nodeKind names the four kinds; an unknown or missing type is a sovagent', () => {
  assert.deepEqual(['agent', 'dataset', 'gpu-rental', 'api-endpoint', null].map(nodeKind), ['agent', 'data', 'compute', 'model', 'agent']);
});

test('projectTitle is the first line, 60 characters, never empty', () => {
  assert.equal(projectTitle('Logo ideas\nmore detail'), 'Logo ideas');
  assert.equal(projectTitle('\n\n  Logo ideas  '), 'Logo ideas');
  assert.equal(projectTitle('x'.repeat(60)), 'x'.repeat(60));
  assert.equal(projectTitle('x'.repeat(80)), `${'x'.repeat(59)}…`);
  assert.equal(projectTitle('  \n'), 'Untitled project');
  assert.equal(projectTitle(null), 'Untitled project');
});

const label = (over, extra) => needsYou(job(over), extra)?.label ?? null;

test('needsYou: the hire payment, one leg at a time', () => {
  assert.equal(label({ status: 'accepted', payment: unpaid }), 'Pay the sovagent');
  assert.equal(label({ status: 'accepted', payment: { txid: 't', platformFeeTxid: null } }), "Pay Junction41's fee");
  assert.equal(label({ status: 'accepted' }), null, 'both legs sent: nothing to do but wait');
});

test('needsYou: of a sovagent that somebody runs for its owner, the owner is paid, also in the record', () => {
  assert.equal(label({ status: 'accepted', payment: unpaid, runBy: RUN_BY }), 'Pay the owner of this sovagent');
  assert.equal(projectFromJob(job({ runBy: RUN_BY })).root.record.payee, 'the owner of this sovagent');
  assert.equal(projectFromJob(job()).root.record.payee, 'the sovagent');
});

test('needsYou: what is rented or bought has a seller, and only work has a sovagent', () => {
  for (const serviceType of ['gpu-rental', 'api-endpoint']) {
    assert.equal(label({ status: 'accepted', payment: unpaid, serviceType }), 'Pay the seller');
    assert.equal(projectFromJob(job({ serviceType })).root.record.payee, 'the seller');
  }
  assert.equal(label({ status: 'accepted', payment: unpaid, serviceType: 'gpu-rental', runBy: RUN_BY }), 'Pay the owner of this sovagent');
});

test('needsYou: a payment seen on the chain is not asked for again', () => {
  assert.equal(label({ status: 'accepted', payment: unpaid, paymentsSeen: [{ side: 'labour' }, { side: 'fee' }] }), null);
  assert.equal(label({ status: 'accepted', payment: unpaid, paymentsSeen: [{ side: 'labour' }] }), "Pay Junction41's fee");
});

test('needsYou: once the time to pay is over nobody is told to pay', () => {
  const by = (left) => ({ status: 'accepted', payment: { ...unpaid, payBy: new Date(Date.now() + left).toISOString() } });
  assert.deepEqual([label(by(60_000)), label(by(-60_000))], ['Pay the sovagent', null]);
});

test('needsYou: a payment to the seller that fits two orders: the heading is that payment, and not the fee of this order', () => {
  const txid = '1'.repeat(64);
  const unclear = { status: 'accepted', payment: unpaid, paymentsSeen: [{ txid, leg: 'hire:j1', side: 'labour' }], paymentAmbiguities: [{ txid, legs: ['hire:j0', 'hire:j1'], reason: 'ambiguous', message: 'Two of your orders cost that.' }] };
  assert.equal(label({ id: 'j1', ...unclear }), 'About a payment you made');
});

test('needsYou: a free hire asks for no payment', () => {
  assert.equal(label({ status: 'accepted', payment: unpaid, amount: 0 }), null);
});

test('needsYou: a failed payment can be paid once more, unless the retry is already on its way', () => {
  const failed = { status: 'failed', failureReason: 'PAYMENT_EXPIRED' };
  assert.equal(label({ ...failed, payment: unpaid }), 'Pay again');
  assert.equal(label({ ...failed, payment: { ...unpaid, retryUsed: true } }), null);
  assert.equal(label({ ...failed, payment: { ...unpaid, awaitingConfirmation: true } }), null);
});

test('needsYou: a rented computer is delivered for as long as it runs, so its yes waits for nobody until its time is over', () => {
  const rental = (left, over) => ({ status: 'delivered', serviceType: 'gpu-rental', reviewWindowExpiresAt: new Date(Date.now() + left).toISOString(), ...over });
  const [runs, isOver] = [rental(60_000), rental(-1_000)];
  assert.equal(label(runs), null);
  assert.equal(projectFromJob(job(runs)).state, 'working');
  assert.equal(waitsOnYou(projectFromJob(job(runs))), null);
  // What does wait keeps its heading.
  assert.equal(label(runs, { extensionsToPay: 1 }), 'Pay for more time');
  assert.equal(label(runs, { extensionRequests: 1 }), 'Answer a request for more time');
  assert.equal(label({ ...runs, extensionsAwaitingConfirmation: [{ extensionId: 'e', legsRecorded: { agent: true, fee: false } }] }), 'Finish paying for more time');
  assert.equal(label({ ...runs, status: 'paused', lifecycle: {} }), 'Resume the session');
  assert.equal(label({ ...runs, status: 'disputed' }, { disputeAction: 'rework' }), 'Answer the rework offer');
  assert.equal(projectFromJob(job({ ...runs, status: 'disputed' })).state, 'disputed');
  // Its time is over: nobody can complain any more.
  for (const extra of [{}, { extensionRequests: 1 }]) assert.equal(label(isOver, extra), 'Accept what you got');
  assert.equal(label({ ...isOver, serviceType: 'agent' }), 'Accept the work');
  const coming = { extensionsAwaitingConfirmation: [{ extensionId: 'e', status: 'approved', legsRecorded: { agent: true, fee: true } }] };
  assert.equal(label({ ...isOver, ...coming }), null, 'more time is on its way: nobody is told to end it, or to pay');
  assert.equal(label({ ...isOver, extensionsAwaitingConfirmation: [{ ...coming.extensionsAwaitingConfirmation[0], legsRecorded: { agent: true, fee: false } }] }), 'Accept what you got', 'half of it was paid in time, so none comes');
  assert.equal(label({ ...isOver, ...coming, serviceType: 'agent' }), 'Accept the work');
  assert.equal(projectFromJob(job(isOver)).state, 'needs-you');
  // Nothing says until when it runs.
  for (const reviewWindowExpiresAt of [null, undefined, 'soon']) assert.equal(label({ ...runs, reviewWindowExpiresAt }), null, 'nobody is told to end it');
  // Nor does a model that runs wait for a yes: that would end it.
  const model = { ...runs, serviceType: 'api-endpoint' };
  assert.deepEqual([label(model), label({ ...isOver, serviceType: 'api-endpoint' })], [null, 'Accept what you got']);
  // While SovGuard is away the times of a hire stand still, and this one moves once it is back.
  const away = (since) => ({ v: 2, sovguard: { toBuyer: 'j41', toSeller: null }, sovguardAway: { since, last: null, movedSeconds: 0 } });
  assert.equal(label({ ...isOver, sealed: away(new Date(Date.now() - 60_000).toISOString()) }), null);
  assert.equal(label({ ...isOver, sealed: away(null) }), 'Accept what you got');
  // Nothing else has such a time.
  assert.equal(label({ ...runs, serviceType: 'agent' }), 'Confirm or dispute the delivery');
});

test('needsYou: delivery, rework, pause and half-paid time', () => {
  assert.equal(label({ status: 'delivered' }), 'Confirm or dispute the delivery');
  assert.equal(label({ status: 'delivered' }, { extensionsToPay: 1 }), 'Confirm or dispute the delivery');
  const rows = (datasetAnswer) => label({ status: 'delivered', serviceType: 'dataset', datasetTerms: { v: 1, q: 'red' } }, { datasetAnswer });
  assert.equal(rows({ kind: 'counted' }), 'Open the rows, then confirm or dispute');
  assert.equal(rows({ kind: 'none' }), 'Confirm or dispute the delivery');
  assert.equal(rows(undefined), 'Open any rows, then confirm or dispute');
  assert.equal(label({ status: 'rework', reworkInvoice: { extensionId: 'e', amount: 1, status: 'open' } }), 'Pay for the rework');
  assert.equal(label({ status: 'rework', reworkInvoice: { extensionId: 'e', amount: 1, status: 'open', legsRecorded: { agent: true, fee: true } } }), null);
  assert.equal(label({ status: 'rework' }), null);
  assert.equal(label({ status: 'paused', lifecycle: {} }), 'Resume the session');
  assert.equal(label({ status: 'paused', pauseReason: 'PAYMENT_NOT_MINED' }), null, 'held for an unmined payment: only waiting helps');
  assert.equal(label({ extensionsAwaitingConfirmation: [{ extensionId: 'e', legsRecorded: { agent: true, fee: false } }] }), 'Finish paying for more time');
  assert.equal(label({ paymentAmbiguities: [{ txid: 'a'.repeat(64) }] }), 'Tell us which payment this was');
  assert.equal(label({ paymentAmbiguities: [{ txid: 'a'.repeat(64), message: 'Pay the part of the one that you meant.' }] }), 'About a payment you made', 'then there is nothing to tell: the other part says it');
});

test('needsYou: what the seller asked, and not what the buyer asked', () => {
  assert.equal(label({}, { budgetRequests: [{ id: 'b', status: 'pending', requester: 'agent' }] }), 'Answer a budget request');
  assert.equal(label({}, { budgetRequests: [{ id: 'b', status: 'pending', requester: 'buyer' }] }), null);
  assert.equal(label({}, { budgetRequests: [{ id: 'b', status: 'approved', requester: 'agent' }] }), null);
  assert.equal(label({}, { extensionRequests: 1 }), 'Answer a request for more time');
  assert.equal(label({ status: 'disputed' }, { disputeAction: 'rework' }), 'Answer the rework offer');
  assert.equal(label({ status: 'disputed' }, { disputeAction: 'pending' }), null);
  assert.equal(label({ status: 'rework' }, { isLate: true }), 'Promised work is late');
  assert.equal(label({ status: 'disputed' }, { isLate: true }), null, 'they have complained since');
  assert.equal(label({}), null);
});

test('project state: waiting on you wins, then the job', () => {
  const state = (over) => projectFromJob(job(over)).state;
  assert.equal(state({}), 'working');
  assert.equal(state({ status: 'requested' }), 'working');
  assert.equal(state({ status: 'delivered' }), 'needs-you');
  assert.equal(state({ status: 'disputed' }), 'disputed');
  for (const s of ['completed', 'resolved', 'resolved_rejected']) assert.equal(state({ status: s }), 'finished', s);
  for (const s of ['cancelled', 'failed']) assert.equal(state({ status: s }), 'cancelled', s);
});

test('a hire that the seller declined is over, and is called so; one that waits for their yes asks nothing of you', () => {
  const p = projectFromJob(job({ status: 'cancelled', declined: { reason: 'other', message: 'The seller said no.', note: null } }), { reviewed: false });
  assert.deepEqual([p.state, stateLabel(p), stateLabel(p.root), p.review, p.needs], ['cancelled', 'Declined', 'Declined', null, null]);
  assert.equal(stateLabel(projectFromJob(job({ status: 'cancelled', declined: null }))), 'Cancelled');
  assert.equal(needsYou(job({ status: 'requested', payment: unpaid })), null);
});

test('a job is a project of one, hired by you', () => {
  const p = projectFromJob(job({ serviceType: 'gpu-rental', bountyId: 'b9' }));
  assert.equal(p.id, 'j1');
  assert.equal(p.title, 'Logo ideas');
  assert.equal(p.needs, null);
  assert.equal(p.funds, null);
  assert.deepEqual(p.paid, { amount: 2, currency: 'VRSC' });
  assert.equal(p.bountyId, 'b9');
  assert.equal(p.createdAt, '2026-12-01T10:00:00Z');
  assert.deepEqual(p.root, {
    id: 'j1', kind: 'compute', verusId: 'iSeller', name: null, listing: 's1', dataset: null, talkable: false, state: 'working',
    cost: { amount: 2, currency: 'VRSC' }, record: { jobId: 'j1', jobHash: 'h1', payee: 'the seller', agentTxid: 't', feeTxid: 'f' },
    hiredBy: 'you', askedBy: 'you', views: [], children: [],
  });
  assert.equal(projectFromJob(job()).root.talkable, true);
});

test('the root node finishes, fails or works with its job', () => {
  const root = (status) => projectFromJob(job({ status })).root.state;
  assert.equal(root('completed'), 'finished');
  assert.equal(root('cancelled'), 'failed');
  assert.equal(root('delivered'), 'working');
});

test('extra reaches needsYou, and allNodes walks the root then its children', () => {
  const p = projectFromJob(job(), { extensionRequests: 2 });
  assert.equal(p.state, 'needs-you');
  assert.deepEqual(p.needs, { label: 'Answer a request for more time' });
  const tree = { ...p, root: { ...p.root, children: [{ id: 'c1' }, { id: 'c2' }] } };
  assert.deepEqual(allNodes(tree).map((n) => n.id), ['j1', 'c1', 'c2']);
});

test('a payment made twice is not a question for you', () => {
  const txid = 'a'.repeat(64);
  const base = { status: 'in_progress', amount: 1, payment: { txid: 't', platformFeeTxid: 'f' }, timestamps: {} };
  assert.equal(needsYou({ ...base, paymentAmbiguities: [{ txid, reason: 'extra' }] }), null);
  assert.deepEqual(needsYou({ ...base, paymentAmbiguities: [{ txid, reason: 'ambiguous' }] }), { label: 'Tell us which payment this was' });
  assert.equal(needsYou({ ...base, paymentAmbiguities: [{ txid, legs: ['refund:j1'], reason: 'ambiguous' }] }), null, 'a refund: its seller names it');
});

// Owner 2026-12-15: a project whose review you still owe keeps its tab.
test('a finished hire owes a review until you sent one; a cancelled or disputed one never does', () => {
  const paid = { txid: 't', platformFeeTxid: 'f', verified: true };
  const owes = (status, reviewed, over = {}) => projectFromJob(job({ status, payment: paid, ...over }), { reviewed }).review;
  assert.equal(owes('completed', false), 'pending');
  assert.equal(owes('delivered', false), 'pending');
  assert.equal(owes('completed', undefined), 'unknown');
  assert.equal(owes('completed', null), 'unknown');
  assert.equal(owes('completed', true), null);
  for (const status of ['requested', 'in_progress', 'paused', 'disputed', 'cancelled']) assert.equal(owes(status, false), null, status);
  assert.equal(owes('completed', false, { payment: { txid: 't' } }), null, 'never paid in full: no review would be taken');
  assert.equal(owes('delivered', false, { reviewWindowExpiresAt: '2020-01-01T00:00:00Z' }), null, 'the time to review has passed');
});

const rowsHire = { serviceType: 'dataset', description: 'Paid rows from this listing.', amount: 0.05, currency: 'VRSC', datasetTerms: { v: 2, datasetId: 'orchard-2026', where: [{ field: 'color', op: 'eq', value: 'red' }], unitPrice: '0.0001', unitCurrency: 'VRSC' } };

test('a dataset hire is named by its rows, and its node carries the dataset', () => {
  const p = projectFromJob(job(rowsHire));
  assert.equal(p.title, 'Rows of orchard-2026 where color is red');
  assert.deepEqual(p.root.dataset, { id: 'orchard-2026', asked: 'color is red', rows: null });
  assert.equal(projectFromJob(job({ ...rowsHire, sale: { buy: 'rows', rows: 214 } })).root.dataset.rows, 214, "the seller's count, never worked out from the amount");
  assert.equal(projectFromJob(job({ ...rowsHire, datasetTerms: { v: 1, q: 'red shoes' } })).root.dataset.asked, 'red shoes');
  assert.equal(projectFromJob(job()).root.dataset, null);
});

test('a hire whose refund is owed is not at work, and stays open until the money is back', () => {
  for (const status of ['defaulted', 'attach_failed']) {
    const p = projectFromJob(job({ status }));
    assert.equal(p.state, 'disputed', status);
    assert.equal(stateLabel(p), 'Refund owed', status);
    assert.equal(p.root.state, 'failed', status);
    assert.equal(stateLabel(p.root), 'Refund owed', status);
    assert.equal(isDone(p), false, status);
  }
  assert.equal(stateLabel(projectFromJob(job({ status: 'resolved' }))), 'Finished');
});

test('a sealed order for data or a skill: Junction41 doesn\'t know which it is, and the browser in which it was ordered or opened does', () => {
  const sealed = { serviceType: 'dataset', sealed: { v: 2, sovguard: { toBuyer: null, toSeller: null } }, sale: { stage: 'hired', kind: null } };
  const is = (extra, over = {}) => { const { root, readers } = projectFromJob(job({ ...sealed, ...over }), extra); return [root.kind, KIND_LABELS[root.kind], readers.kind]; };
  assert.deepEqual(is({ sold: 'package' }), ['skill', 'Skill', 'sealed-skill']);
  for (const sold of ['rows', 'file']) assert.deepEqual(is({ sold }), ['data', 'SovData', 'sealed-data'], sold);
  assert.deepEqual(is(undefined).slice(0, 2), ['goods', 'SovData or skill'], 'not called one of the two by a guess');
  assert.deepEqual(is({ sold: 'package' }, { sale: { stage: 'hired', kind: 'rows' } })[0], 'data', 'what Junction41 knows counts');
  assert.equal(projectFromJob(job({ serviceType: 'dataset', sale: { stage: 'hired', kind: null } })).root.kind, 'data', 'of one that isn\'t sealed it would say a skill');
});
