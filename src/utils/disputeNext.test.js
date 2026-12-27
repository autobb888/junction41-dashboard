// What a dispute waits for, until when, and what follows. The words are held to what the backend does at the deadline
// (src/dispute/resolver-core.ts): a free offer that nobody took closes the dispute, a priced one counts as no answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedWords, nextWords, owesRefund, refundState, statusWords } from './disputeNext.js';
import { shortTime } from './date.js';

const at = (hours) => new Date(Date.now() + hours * 3600_000).toISOString();
const LATER = at(20);
const GONE = at(-1);
const job = (over = {}) => ({ id: 'j1', status: 'disputed', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', amount: 10, currency: 'VRSCTEST', delivery: null, ...over });
const dispute = (over = {}) => ({ action: 'pending', raised_by: 'iBuyer', deadline_at: LATER, refund_txid: null, rework_accepted: null, ...over });
const DELIVERED = { delivery: { hash: 'ab' } };
const OFFER = { action: 'rework', rework_cost: 0 };

test('a refund is agreed, owed or sent, and only a transaction makes it sent', () => {
  assert.equal(refundState(job(), dispute({ action: 'refund', refund_percent: 50, resolved_at: LATER })), 'agreed');
  assert.equal(refundState(undefined, dispute({ action: 'refund', refund_percent: 50 })), 'agreed');
  assert.equal(refundState(job(), dispute({ action: 'refund', refund_txid: 'ab' })), 'sent');
  for (const status of ['defaulted', 'attach_failed']) {
    assert.equal(owesRefund(job({ status })), true);
    assert.equal(refundState(job({ status }), dispute({ outcome: status, resolved_at: LATER })), 'owed', status);
    assert.equal(refundState(job({ status }), dispute({ action: 'refund', refund_percent: 50 })), 'owed', `${status}, agreed before`);
  }
  assert.equal(refundState(job({ status: 'resolved' }), dispute({ outcome: 'settled', refund_txid: 'ab' })), 'sent');
  for (const d of [dispute(), dispute(OFFER), dispute({ action: 'rejected' }), dispute({ action: 'withdrawn' }), null]) assert.equal(refundState(job(), d), null);
  assert.equal(owesRefund(undefined), false);
});

test('a free rework offer: until when it can be taken, and that nothing is owed after it', () => {
  const buyer = nextWords(job(), dispute(OFFER), 'buyer');
  assert.ok(buyer.includes(`You can accept until ${shortTime(LATER)}.`), buyer);
  assert.match(buyer, /If you don't, the dispute closes then: nothing is owed back to you, and you can't open another one\./);
  const seller = nextWords(job(), dispute(OFFER), 'seller');
  assert.ok(seller.includes(`The buyer can accept until ${shortTime(LATER)}.`), seller);
  assert.match(seller, /If they don't, the dispute closes then, and you owe nothing\./);
});

test('a priced offer closes like a free one only where something was delivered', () => {
  const priced = dispute({ ...OFFER, rework_cost: 2 });
  assert.match(nextWords(job(DELIVERED), priced, 'buyer'), /the dispute closes then: nothing is owed back to you/);
  assert.match(nextWords(job(DELIVERED), priced, 'seller'), /and you owe nothing/);
  assert.match(nextWords(job(), priced, 'buyer'), /If you don't, it counts as no answer\. Nothing was delivered, so the sovagent can be made to owe you the whole amount\./);
  assert.match(nextWords(job(), priced, 'seller'), /it counts as no answer from you\. Nothing was delivered, so you can be made to owe the buyer the whole amount\./);
});

test('no answer yet, a refund that was agreed, and a rework that was taken each name the time and what follows', () => {
  const until = shortTime(LATER);
  assert.equal(nextWords(job(), dispute(), 'buyer'), `The sovagent has until ${until} to answer. If it doesn't, it can be made to owe you the whole amount, because nothing was delivered.`);
  assert.equal(nextWords(job(DELIVERED), dispute(), 'buyer'), `The sovagent has until ${until} to answer. If it doesn't, the dispute closes then and nothing is owed back to you, because work was delivered.`);
  assert.equal(nextWords(job(DELIVERED), dispute(), 'seller'), `Answer by ${until}. If you don't, the dispute closes then and you owe nothing, because you delivered.`);
  assert.match(nextWords(job(), dispute(), 'seller'), /you can be made to owe the buyer the whole amount/);
  const refund = dispute({ action: 'refund', refund_percent: 50 });
  assert.equal(nextWords(job(), refund, 'seller'), `Send it by ${until}. If it isn't on record by then, you can be made to owe the whole amount, and can't be hired until it's sent.`);
  assert.equal(nextWords(job(), refund, 'buyer'), `The sovagent has until ${until} to send it. If it doesn't, it can be made to owe you the whole amount.`);
  const again = dispute({ ...OFFER, rework_accepted: true });
  assert.match(nextWords(job({ status: 'rework' }), again, 'seller'), new RegExp(`^Deliver again by ${until}\\.`));
  assert.match(nextWords(job({ status: 'rework' }), again, 'buyer'), new RegExp(`^The sovagent has until ${until} to deliver again\\.`));
  assert.equal(nextWords(job({ status: 'rework', reworkInvoice: { extensionId: 'e', status: 'approved' } }), again, 'buyer'), null, 'the pay panel says that one');
});

test('after the time it says so, and that it can still be done', () => {
  const late = nextWords(job(), dispute({ ...OFFER, deadline_at: GONE }), 'buyer');
  assert.equal(late, `The time to accept ended ${shortTime(GONE)}. The dispute will be closed soon. Until then you can still accept.`);
  const held = nextWords(job(), dispute({ deadline_at: GONE, resolver_held_at: GONE }), 'seller');
  assert.equal(held, `The time to answer ended ${shortTime(GONE)}. A person at Junction41 looks at this dispute. Until then you can still answer.`);
  assert.doesNotMatch(nextWords(job(), dispute({ deadline_at: GONE }), 'buyer'), /you can still/, 'the answer is not the buyer\'s to give');
});

test('nothing is said of a time that is not there, of a free job\'s money, or of an order for data', () => {
  assert.equal(nextWords(job(), dispute({ deadline_at: null }), 'buyer'), null);
  assert.equal(nextWords(job({ amount: 0 }), dispute(), 'buyer'), `The sovagent has until ${shortTime(LATER)} to answer.`);
  assert.equal(nextWords(job({ sale: { stage: 'released' } }), dispute(), 'buyer'), null);
  assert.equal(nextWords(undefined, dispute(), 'buyer'), null);
  for (const status of ['resolved', 'resolved_rejected', 'delivered', 'completed']) assert.equal(nextWords(job({ status }), dispute(), 'buyer'), null, status);
});

test('a debt says who owes how much', () => {
  const owed = dispute({ outcome: 'defaulted', refund_owed: 10, resolved_at: GONE });
  assert.equal(nextWords(job({ status: 'defaulted' }), owed, 'buyer'), "The sovagent owes you 10 VRSCTEST. It can't be hired until it has sent it.");
  assert.equal(nextWords(job({ status: 'attach_failed' }), { ...owed, refund_owed: null }, 'seller'), "You owe the buyer 10 VRSCTEST. You can't be hired until it's on record here.");
});

test('how a dispute was closed without a refund', () => {
  const closed = { resolved_at: GONE, outcome: 'rejected' };
  assert.match(closedWords(dispute({ ...closed, ...OFFER })), /The offer wasn't accepted in time/);
  assert.match(closedWords(dispute(closed)), /It wasn't answered, but work was delivered/);
  for (const d of [dispute(), dispute({ action: 'rejected', ...closed }), dispute({ action: 'withdrawn', resolved_at: GONE, outcome: 'withdrawn' })]) assert.equal(closedWords(d), null);
});

test('the states of a job in words', () => {
  assert.equal(statusWords('defaulted'), 'refund owed');
  assert.equal(statusWords('attach_failed'), 'never started, refund owed');
  assert.equal(statusWords('resolved'), 'refunded', 'only a refund on record makes a job this');
  assert.equal(statusWords('in_progress'), 'in progress');
  assert.equal(statusWords('delivered'), 'delivered');
});

test('a sovagent that somebody runs for its owner: the owner owes the money and sends it, for both sides of the hire', () => {
  const hosted = (over) => job({ runBy: { ownerName: 'mia@' }, ...over });
  const refund = dispute({ action: 'refund', refund_percent: 50 });
  assert.match(nextWords(hosted(), refund, 'buyer'), /^The owner of this sovagent has until .+ to send it\. If they don't, they can be made to owe you the whole amount\.$/);
  assert.match(nextWords(hosted(), refund, 'seller'), /^The owner of this sovagent has until .+ to send it\. If they don't, they can be made to owe the buyer the whole amount\.$/);
  assert.doesNotMatch(nextWords(hosted(), { ...refund, deadline_at: '2020-01-01T00:00:00Z' }, 'seller'), /Until then you can still/);
  const owed = { ...refund, action: 'rejected', refund_owed: 10 };
  assert.equal(nextWords(hosted({ status: 'defaulted' }), owed, 'buyer'), "The owner of this sovagent owes you 10 VRSCTEST. The sovagent can't be hired until it is sent.");
  assert.equal(nextWords(hosted({ status: 'defaulted' }), owed, 'seller'), "The owner of this sovagent owes the buyer 10 VRSCTEST. The sovagent can't be hired until it is sent.");
  assert.match(nextWords(hosted(), dispute(), 'buyer'), /^The sovagent has until/, 'an answer is still the host\'s to give');
});
