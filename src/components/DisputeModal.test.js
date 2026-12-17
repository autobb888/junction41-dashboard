import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForRender } from '../test-utils/renderStatic.js';
import { saleJob } from '../test-utils/saleJobs.js';
import { reworkAcceptRefused, hirePaymentUnsettled, reworkRefusalNote, REWORK_ACCEPT_REFUSED_NOTE } from '../utils/reworkAccept.js';

// J41 Task 5b item 9: the seller is told (notification job.dispute.rework_accept_refused) when
// the buyer's rework-accept was refused because the hire payment hasn't settled. The dashboard
// has no notification list, so the seller's rework view shows it, from the durable record the
// backend keeps on the dispute (disputes.rework_accept_refused_cycle, mig 099), under the same
// rule the resolver uses (backend reworkRefusedOnUnsettledHire): this cycle, hire still unsettled.
const SERVER_NOTICE = "The buyer tried to accept your rework offer, but the job's original payment hasn't settled, so the rework can't start.";

const offer = (extra = {}) => ({ action: 'rework', rework_accepted: null, reason: 'Broken output', response: 'I will redo it', rework_cost: 2, dispute_cycle: 1, rework_accept_refused_cycle: 1, ...extra });
const jobWith = (payment) => ({ id: 'job-1', jobHash: 'h', currency: 'VRSCTEST', status: 'disputed', payment });
const LATE = { watchState: 'late', hireDead: false };

test('hirePaymentUnsettled mirrors the backend rule', () => {
  assert.equal(hirePaymentUnsettled({ watchState: 'late' }), true);
  assert.equal(hirePaymentUnsettled({ watchState: 'missing' }), true);
  assert.equal(hirePaymentUnsettled({ watchState: 'dead' }), true);
  assert.equal(hirePaymentUnsettled({ watchState: null, hireDead: true }), true);
  assert.equal(hirePaymentUnsettled({ watchState: 'pending', hireDead: false }), false);
  assert.equal(hirePaymentUnsettled({ watchState: null, hireDead: false }), false);
  assert.equal(hirePaymentUnsettled(undefined), false);
});

test('reworkAcceptRefused: an open offer, refused in THIS cycle, on a hire still unsettled', () => {
  assert.equal(reworkAcceptRefused(jobWith(LATE), offer()), true);
  assert.equal(reworkAcceptRefused(jobWith(LATE), offer({ dispute_cycle: 2, rework_accept_refused_cycle: 2 })), true);
  // A refusal from an earlier cycle of a reopened dispute does not count.
  assert.equal(reworkAcceptRefused(jobWith(LATE), offer({ dispute_cycle: 2, rework_accept_refused_cycle: 1 })), false);
  assert.equal(reworkAcceptRefused(jobWith(LATE), offer({ rework_accept_refused_cycle: null })), false);
  // The hire settled since: the buyer can accept again, so the seller is waiting on the buyer.
  assert.equal(reworkAcceptRefused(jobWith({ watchState: 'pending', hireDead: false }), offer()), false);
  // The offer is no longer open.
  assert.equal(reworkAcceptRefused(jobWith(LATE), offer({ rework_accepted: false })), false);
  assert.equal(reworkAcceptRefused(jobWith(LATE), offer({ action: 'refund' })), false);
  assert.equal(reworkAcceptRefused(jobWith(LATE), null), false);
  // A missing cycle reads as 1, as the backend's disputeCycleOf does.
  assert.equal(reworkAcceptRefused(jobWith(LATE), offer({ dispute_cycle: undefined })), true);
});

// Item 15: the backend now sends the text itself (dispute.rework_accept_refused_message, null when
// the rule doesn't apply). The local rule and copy are only the fallback for an older backend
// that sends no such field.
const FROM_SERVER = 'Server text: the rework cannot start yet.';

test('reworkRefusalNote: the server field wins; the local rule only when the field is absent', () => {
  // Field present: rendered as sent, whatever the local rule would say.
  assert.equal(reworkRefusalNote(jobWith({ watchState: null, hireDead: false }), offer({ rework_accept_refused_message: FROM_SERVER })), FROM_SERVER);
  assert.equal(reworkRefusalNote(jobWith(LATE), offer({ rework_accept_refused_message: null })), null);
  assert.equal(reworkRefusalNote(jobWith(LATE), offer({ rework_accept_refused_message: '' })), null);
  // A field that is present but not a string is not rendered (an object would crash React).
  for (const bad of [42, true, { message: FROM_SERVER }, [FROM_SERVER]]) {
    assert.equal(reworkRefusalNote(jobWith(LATE), offer({ rework_accept_refused_message: bad })), null, JSON.stringify(bad));
  }
  // Field absent (older backend): the local rule and copy.
  assert.equal(reworkRefusalNote(jobWith(LATE), offer()), REWORK_ACCEPT_REFUSED_NOTE);
  assert.equal(reworkRefusalNote(jobWith({ watchState: 'pending', hireDead: false }), offer()), null);
  assert.equal(reworkRefusalNote(jobWith(LATE), null), null);
});

test('the seller rework view shows the refusal with the server notice text', async () => {
  const render = await loadForRender('components/DisputeModal.jsx', {
    stubs: { 'context/AuthContext': "export function useAuth() { return { user: { identityName: 'seller', verusId: 'iSeller' } }; }" },
  });
  const props = (job, dispute, role = 'seller') => ({ job, dispute, role, onClose() {}, onAction() {} });
  const esc = (s) => s.replace(/'/g, '&#x27;');

  const refused = render(props(jobWith(LATE), offer()));
  assert.ok(refused.includes(esc(SERVER_NOTICE)), 'notice text shown');
  assert.match(refused, /Rework Could Not Start/);
  assert.doesNotMatch(refused, /Waiting for buyer to respond to your rework offer/);

  const settled = render(props(jobWith({ watchState: null, hireDead: false }), offer()));
  assert.ok(!settled.includes(esc(SERVER_NOTICE)));
  assert.match(settled, /Waiting for buyer to respond to your rework offer/);

  const earlierCycle = render(props(jobWith(LATE), offer({ dispute_cycle: 2, rework_accept_refused_cycle: 1 })));
  assert.ok(!earlierCycle.includes(esc(SERVER_NOTICE)));

  // New backend: its text is rendered; its null means no note, even where the old rule says yes.
  const served = render(props(jobWith({ watchState: null, hireDead: false }), offer({ rework_accept_refused_message: FROM_SERVER })));
  assert.ok(served.includes(esc(FROM_SERVER)), 'server text shown');
  assert.match(served, /Rework Could Not Start/);
  assert.doesNotMatch(served, /Waiting for buyer to respond/);
  const servedNull = render(props(jobWith(LATE), offer({ rework_accept_refused_message: null })));
  assert.ok(!servedNull.includes(esc(SERVER_NOTICE)));
  assert.match(servedNull, /Waiting for buyer to respond to your rework offer/);

  // The buyer sees the offer to accept, not the seller notice.
  const buyer = render(props(jobWith(LATE), offer(), 'buyer'));
  assert.ok(!buyer.includes(esc(SERVER_NOTICE)));
  assert.match(buyer, /Accept Rework/);
  assert.equal(REWORK_ACCEPT_REFUSED_NOTE, SERVER_NOTICE);
});

test('filing asks about what was bought: the data of a dataset, or the work', async () => {
  const render = await loadForRender('components/DisputeModal.jsx', {
    stubs: { 'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iMe' } }; }" },
  });
  const asks = (job) => /Describe the issue with [^.<]*\./.exec(render({ job, dispute: null, role: 'buyer', onClose() {}, onAction() {} }))[0];
  assert.equal(asks(saleJob('released')), 'Describe the issue with the data.');
  assert.equal(asks({ ...jobWith(null), status: 'delivered' }), 'Describe the issue with the delivered work.');
});
