// What a dispute waits for, until when, and what follows. The words are held to what the backend does at the deadline
// (src/dispute/resolver-core.ts): a free offer that nobody took closes the dispute, a priced one counts as no answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedWords, isOwnOffer, nextWords, owesRefund, refundState, statusWords, workIsLate } from './disputeNext.js';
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
  assert.equal(nextWords(job(DELIVERED), dispute(), 'buyer'), `The sovagent has until ${until} to answer. If it doesn't, the dispute stays open until it does, or until you take it back.`);
  assert.equal(nextWords(job(DELIVERED), dispute(), 'seller'), `Answer by ${until}. If you don't, the dispute stays open until you do, and buyers can see a warning beside your name.`);
  assert.match(nextWords(job(), dispute(), 'seller'), /you can be made to owe the buyer the whole amount/);
  const refund = dispute({ action: 'refund', refund_percent: 50 });
  assert.equal(nextWords(job(), refund, 'seller'), `Send it by ${until}. If it isn't on record by then, you can be made to owe the whole amount, and can't be hired until it's sent.`);
  assert.equal(nextWords(job(), refund, 'buyer'), `The sovagent has until ${until} to send it. If it doesn't, it can be made to owe you the whole amount.`);
  const again = dispute({ ...OFFER, rework_accepted: true });
  assert.match(nextWords(job({ status: 'rework' }), again, 'seller'), new RegExp(`^Deliver again by ${until}\\.`));
  assert.match(nextWords(job({ status: 'rework' }), again, 'buyer'), new RegExp(`^The sovagent has until ${until} to deliver again\\.`));
  assert.equal(nextWords(job({ status: 'rework', reworkInvoice: { extensionId: 'e', status: 'approved' } }), again, 'buyer'), null, 'the pay panel says that one');
});

// Work that was promised after a complaint: the seller has a time for it, and once that is over the buyer can complain anew (backend: WORK_IS_LATE).
const REWORK = { status: 'rework', ...DELIVERED };
const promised = (over = {}) => dispute({ ...OFFER, rework_accepted: true, deadline_owner: 'seller', ...over });
const SEALED_AWAY = { sealed: { sovguardAway: { since: GONE } } };

test('promised work that is on its way: from when the buyer can complain, for both sides, also where nothing was paid', () => {
  const until = shortTime(LATER);
  assert.equal(nextWords(job(REWORK), promised(), 'buyer'), `The sovagent has until ${until} to deliver again. If the work isn't there then, you can complain again, and the sovagent can be made to owe you the whole amount.`);
  assert.equal(nextWords(job(REWORK), promised(), 'seller'), `Deliver again by ${until}. If you don't, the buyer can complain again. You can then be made to owe the whole amount, and can't be hired until it's sent.`);
  assert.equal(nextWords(job({ ...REWORK, amount: 0 }), promised(), 'buyer'), `The sovagent has until ${until} to deliver again. If the work isn't there then, you can complain again.`);
  assert.equal(nextWords(job({ ...REWORK, amount: 0 }), promised(), 'seller'), `Deliver again by ${until}. If you don't, the buyer can complain again.`);
  assert.match(nextWords(job(REWORK), promised({ raised_by: 'iSeller' }), 'buyer'), /you can complain yourself, and/, 'it was the seller who had complained');
  assert.match(nextWords(job(REWORK), promised({ raised_by: 'iSeller' }), 'seller'), /the buyer can complain themselves\. You can then/);
});

test('promised work that is late: the buyer can complain now, and nothing closes by itself', () => {
  const ended = `The time to deliver again ended ${shortTime(GONE)}.`;
  for (const held of [null, GONE]) {
    const late = promised({ deadline_at: GONE, resolver_held_at: held });
    assert.equal(nextWords(job(REWORK), late, 'buyer'), `${ended} You can complain again.`);
    assert.equal(nextWords(job(REWORK), late, 'seller'), `${ended} The buyer can complain again. You can still deliver again.`);
  }
  assert.equal(nextWords(job(REWORK), promised({ deadline_at: GONE, raised_by: 'iSeller' }), 'buyer'), `${ended} You can complain yourself.`);
  assert.equal(nextWords(job(REWORK), promised({ deadline_at: GONE, raised_by: 'iSeller' }), 'seller'), `${ended} The buyer can complain themselves. You can still deliver again.`);
  assert.equal(nextWords(job(REWORK), promised({ deadline_at: GONE, deadline_owner: 'buyer' }), 'buyer'), null, 'the time to pay for it: the seller\'s has not begun');
});

test('the work is late only once the seller\'s own time for it is over', () => {
  const late = promised({ deadline_at: GONE });
  assert.equal(workIsLate(job(REWORK), late), true);
  for (const [why, j, d] of [
    ['in time', {}, { deadline_at: LATER }], ['no time is known', {}, { deadline_at: null }], ['the buyer\'s time to pay', {}, { deadline_owner: 'buyer' }],
    ['not paid yet', { reworkInvoice: { extensionId: 'e' } }, {}], ['no yes', {}, { rework_accepted: null }], ['another answer', {}, { action: 'pending' }], ['it is over', {}, { resolved_at: GONE }],
    ['delivered', { status: 'delivered' }, {}], ['in dispute again', { status: 'disputed' }, {}], ['data: what follows comes by itself', { sale: { stage: 'released' } }, {}], ['the same, before its sale can be read', { datasetTerms: { v: 2 } }, {}],
    ['the times stand still', SEALED_AWAY, {}], ['who hired themselves', { buyerVerusId: 'iSeller' }, {}],
  ]) assert.equal(workIsLate(job({ ...REWORK, ...j }), { ...late, ...d }), false, why);
  for (const [j, d] of [[job(REWORK), null], [null, late], [undefined, undefined]]) assert.equal(workIsLate(j, d), false);
});

test('a new complaint about work that never came: what was delivered before speaks for nobody', () => {
  const until = shortTime(LATER);
  const missing = dispute({ outcome: 'work_missing' });
  assert.equal(nextWords(job(DELIVERED), missing, 'buyer'), `The sovagent has until ${until} to answer. If it doesn't, it can be made to owe you the whole amount, because the work that it promised didn't come.`);
  assert.equal(nextWords(job(DELIVERED), missing, 'seller'), `Answer by ${until}. If you don't, you can be made to owe the buyer the whole amount, because the work that you promised didn't come, and can't be hired until it's sent.`);
  const priced = { ...missing, ...OFFER, rework_cost: 2 };
  assert.match(nextWords(job(DELIVERED), priced, 'buyer'), /it counts as no answer\. The work that was promised didn't come, so the sovagent can be made to owe you the whole amount\./);
  assert.match(nextWords(job(DELIVERED), priced, 'seller'), /The work that was promised didn't come, so you can be made to owe the buyer the whole amount\./);
});

test('on a complaint of the seller\'s own the buyer\'s silence ends nothing, before the time and after it', () => {
  const own = (over) => dispute({ raised_by: 'iSeller', ...over });
  for (const what of [{}, DELIVERED]) {
    assert.equal(nextWords(job(what), own(), 'buyer'), `The sovagent has until ${shortTime(LATER)} to answer. If you do nothing, you lose nothing.`);
    assert.equal(nextWords(job(what), own({ deadline_at: GONE }), 'buyer'), `The time to answer ended ${shortTime(GONE)}. If you do nothing, you lose nothing.`);
    assert.equal(nextWords(job(what), own(), 'seller'), `Answer by ${shortTime(LATER)}. Nothing ends by itself, and the buyer can complain too.`);
    assert.equal(nextWords(job(what), own({ deadline_at: GONE }), 'seller'), `The time to answer ended ${shortTime(GONE)}. You can still answer. Nothing ends by itself, and the buyer can complain too.`);
    for (const deadline_at of [LATER, GONE]) for (const rework_cost of [0, 2]) {
      const offer = own({ ...OFFER, rework_cost, deadline_at });
      assert.equal(nextWords(job(what), offer, 'buyer'), 'You can say yes or no to the offer, or complain yourself. If you do nothing, you lose nothing.');
      assert.equal(nextWords(job(what), offer, 'seller'), 'The buyer can say yes or no to your offer, or complain too. If they do nothing, nothing ends by itself.');
      assert.equal(isOwnOffer(job(what), offer), true);
      assert.equal(isOwnOffer(job(what), { ...offer, raised_by: 'iBuyer' }), false);
      assert.equal(isOwnOffer(job(what), { ...offer, rework_accepted: true }), false);
      assert.equal(isOwnOffer(job({ ...what, buyerVerusId: 'iSeller' }), offer), false, 'who hired themselves is both');
    }
  }
});

test('after the time it says so, and that it can still be done', () => {
  const late = nextWords(job(), dispute({ ...OFFER, deadline_at: GONE }), 'buyer');
  assert.equal(late, `The time to accept ended ${shortTime(GONE)}. The dispute will be closed soon. Until then you can still accept.`);
  const held = nextWords(job(), dispute({ deadline_at: GONE, resolver_held_at: GONE }), 'seller');
  assert.equal(held, `The time to answer ended ${shortTime(GONE)}. A person at Junction41 looks at this dispute. Until then you can still answer.`);
  assert.doesNotMatch(nextWords(job(), dispute({ deadline_at: GONE }), 'buyer'), /you can still/, 'the answer is not the buyer\'s to give');
});

test('a free hire with nothing delivered: nothing ends its dispute after the time, and nobody is told that it closes', () => {
  const [free, ended] = [job({ amount: 0 }), shortTime(GONE)];
  const over = dispute({ deadline_at: GONE });
  assert.equal(nextWords(free, over, 'buyer'), `The time to answer ended ${ended}. The dispute stays open until the sovagent answers it, or until you take it back.`);
  assert.equal(nextWords(free, over, 'seller'), `The time to answer ended ${ended}. The dispute stays open until you answer it.`);
  const priced = dispute({ ...OFFER, rework_cost: 2, deadline_at: GONE });
  assert.equal(nextWords(free, priced, 'buyer'), `The time to accept ended ${ended}. The dispute stays open until you say yes or no to the offer.`);
  assert.equal(nextWords(free, priced, 'seller'), `The time to accept ended ${ended}. The dispute stays open until the buyer says yes or no to your offer.`);
  assert.match(nextWords(free, dispute({ ...OFFER, deadline_at: GONE }), 'buyer'), /The dispute will be closed soon\. Until then you can still accept\.$/, 'an offer for nothing does close it');
});

test('the seller answered once, and the buyer said no or didn\'t pay: it is said that they haven\'t answered again', () => {
  const again = dispute({ deadline_at: GONE, response_signature: 'sig' });
  assert.equal(nextWords(job(DELIVERED), again, 'buyer'), `The time to answer ended ${shortTime(GONE)}. The sovagent hasn't answered again. The dispute stays open until it does, or until you take it back.`);
  assert.equal(nextWords(job(DELIVERED), again, 'seller'), `The time to answer ended ${shortTime(GONE)}. You haven't answered again. The dispute stays open until you do, and buyers can see a warning beside your name.`);
});

test('work that was delivered and paid for: after the time the dispute stays open, and nobody is told that it closes', () => {
  const over = dispute({ deadline_at: GONE });
  assert.equal(nextWords(job(DELIVERED), over, 'buyer'), `The time to answer ended ${shortTime(GONE)}. The dispute stays open until the sovagent answers it, or until you take it back.`);
  assert.equal(nextWords(job(DELIVERED), over, 'seller'), `The time to answer ended ${shortTime(GONE)}. The dispute stays open until you answer it, and buyers can see a warning beside your name.`);
  // Everything else ends by itself, or a person looks at it.
  for (const [what, d] of [[{}, over], [{ ...DELIVERED, amount: 0 }, over], [DELIVERED, dispute({ deadline_at: GONE, outcome: 'work_missing' })], [DELIVERED, dispute({ ...OFFER, rework_cost: 2, deadline_at: GONE })]]) {
    assert.match(nextWords(job(what), d, 'buyer'), /The dispute will be closed soon\./, JSON.stringify([what, d.action]));
  }
  assert.match(nextWords(job(DELIVERED), { ...over, resolver_held_at: GONE }, 'buyer'), /A person at Junction41 looks at this dispute\./);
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

test('a complaint about something rented is for its seller to answer, and no sentence speaks of a sovagent', () => {
  const rented = (over) => job({ serviceType: 'gpu-rental', ...over });
  const until = shortTime(LATER);
  assert.equal(nextWords(rented(DELIVERED), dispute(), 'buyer'), `The seller has until ${until} to answer. If they don't, the dispute stays open until they do, or until you take it back.`);
  assert.equal(nextWords(rented(DELIVERED), dispute({ action: 'refund' }), 'buyer'), `The seller has until ${until} to send it. If they don't, they can be made to owe you the whole amount.`);
  assert.equal(nextWords(rented({ status: 'defaulted' }), dispute({ refund_owed: 10 }), 'buyer'), "The seller owes you 10 VRSCTEST. They can't be hired until they have sent it.");
  for (const over of [{}, DELIVERED, { amount: 0 }]) for (const deadline_at of [LATER, GONE]) for (const more of [{}, { response_signature: 's' }]) {
    for (const role of ['buyer', 'seller']) assert.doesNotMatch(nextWords(rented(over), dispute({ deadline_at, ...more }), role) ?? '', /sovagent|\b[Ii]t (doesn't|does|can)\b/);
  }
  assert.match(nextWords(job(DELIVERED), dispute(), 'buyer'), /^The sovagent has until .* If it doesn't/, 'work is as it was');
});

test('something rented that was offered again can only be refused, so no sentence says that it can be accepted', () => {
  const until = shortTime(LATER);
  const say = (over, role = 'buyer') => nextWords(job({ serviceType: 'gpu-rental', ...DELIVERED }), dispute({ ...OFFER, ...over }), role);
  assert.match(say(), new RegExp(`^You can say no to the offer until ${until}\\. If you don't, the dispute closes then`));
  assert.match(say({}, 'seller'), new RegExp(`^The buyer can say no to your offer until ${until}\\.`));
  assert.match(say({ raised_by: 'iSeller' }), /^You can say no to the offer, or complain yourself\./);
  for (const role of ['buyer', 'seller']) for (const over of [{ deadline_at: GONE }, { raised_by: 'iSeller' }, { raised_by: 'iSeller', deadline_at: GONE }]) assert.doesNotMatch(say(over, role), /accept|yes or no/);
  assert.match(nextWords(job(DELIVERED), dispute(OFFER), 'buyer'), /^You can accept until/, 'work is as it was');
});
