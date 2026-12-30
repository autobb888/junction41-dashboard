// What a seller promises, read from the bytes of the offer and in the SDK's words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';
import { OFFER, onChain } from '../test-utils/orders.js';

const { isOtherOffer, NOTHING_BACK, offerOf, promisesOf } = await loadModule('utils/promises.js');
/** A listing as GET /v1/services/:id gives it. */
const listing = (offer, over) => {
  const { termsHash, service } = onChain(offer);
  return { id: 's1', serviceType: 'agent', offer: { id: service, text: JSON.stringify(offer), sha256: termsHash, block: 9 }, ...over };
};
const lines = (l, edition = '0') => promisesOf(l, offerOf(l), edition)?.lines ?? null;
const RULE = "(Junction41's rule)";

test('what the seller wrote is their promise, and the rest is said to be a rule', () => {
  const said = lines(listing({ ...OFFER, terms: { refundPercent: 50, complainHours: 48 } }));
  assert.equal(said[0], 'Money back: at least 50% if you are right or if nothing is delivered. You are right when the seller agrees.');
  assert.ok(said.includes('You can complain up to 48 hours after a delivery.'));
  assert.ok(said.some((l) => l.startsWith('You can send the work back 3 times') && l.endsWith(RULE)));
});

test('"nothing back" stands first and without softer words', () => {
  const l = listing({ ...OFFER, terms: { refundPercent: 0 } });
  assert.equal(lines(l)[0], 'No money back, even if nothing is delivered.');
  assert.equal(NOTHING_BACK, lines(l)[0]);
  assert.equal(promisesOf(l, offerOf(l), '0').nothingBack, true);
  assert.equal(promisesOf(listing(OFFER), offerOf(listing(OFFER)), '0').nothingBack, false);
});

test('a listing that is no offer promises nothing: every line is a rule, by its kind', () => {
  for (const serviceType of ['agent', 'gpu-rental', 'api-endpoint', 'dataset', undefined]) {
    const said = lines({ id: 's1', serviceType, offer: null });
    assert.ok(said.length > 1 && said.every((l) => l.endsWith(RULE)), `${serviceType}: ${said}`);
  }
  assert.ok(lines({ id: 's1', serviceType: 'gpu-rental' }).some((l) => l.startsWith('You can complain as long as the rented time runs.')));
  assert.equal(lines({ id: 's1', serviceType: 'something-new' }), null);
});

test('the words come from the bytes: a text that is not that of the hash, or no offer, is not shown', () => {
  const right = listing({ ...OFFER, terms: { refundPercent: 100 } });
  const other = listing({ ...OFFER, terms: { refundPercent: 0 } });
  assert.equal(lines({ ...right, offer: { ...right.offer, sha256: other.offer.sha256 } }), null);
  assert.equal(lines(listing({ ...OFFER, status: 'maybe' })), null);
  assert.equal(lines({ ...right, offer: { ...right.offer, text: undefined } }), null);
});

test('an edition that this page does not know: only what the seller wrote', () => {
  const l = listing({ ...OFFER, terms: { rework: 1 } });
  for (const edition of [null, '2031-01-01']) assert.deepEqual(lines(l, edition), ['You can send the work back once without paying more.', "Everything else: Junction41's rules."]);
  assert.deepEqual(lines({ serviceType: 'agent' }, '2031-01-01'), ["Junction41's rules."]);
});

test('the facts of an order give the same offer as the listing', () => {
  const l = listing({ ...OFFER, terms: { refundPercent: 100 } });
  const facts = onChain({ ...OFFER, terms: { refundPercent: 100 } });
  assert.deepEqual(offerOf(facts), offerOf(l));
  assert.equal(isOtherOffer(offerOf(l), offerOf(facts)), false);
  assert.equal(isOtherOffer(offerOf(l), offerOf(onChain(OFFER))), true);
  assert.equal(isOtherOffer(offerOf(l), null), true);
  assert.equal(isOtherOffer(null, null), false);
  assert.equal(offerOf(onChain({ name: 'Haikus' })), null);
});

test('that a seller hires helpers stands in what it promises only where a buyer could allow it, and never where an order is signed', () => {
  const offer = { ...OFFER, agent: { ...OFFER.agent, helpers: { perHire: '3', perDay: '10' } } };
  const about = (over) => (lines(listing(offer, over)) ?? []).filter((l) => /helper/i.test(l));
  const [says, ...more] = about({ reads: ['helpers-1', 'hire-1', 'job-4'] });
  assert.match(says, /^If you allow it: the seller may give parts of your task to other sovagents as helpers, and pays them: at most 3 VRSC(TEST)? for all helpers of your hire together, and at most 10 a day over all hires of this listing\.$/);
  assert.deepEqual(more, []);
  for (const reads of [undefined, null, [], ['hire-1', 'job-4'], ['helpers-1', 'hire-1']]) assert.deepEqual(about({ reads }), [], JSON.stringify(reads));
  const facts = { ...onChain(offer), reads: ['helpers-1', 'hire-1', 'job-4'] };
  assert.ok(!promisesOf(null, offerOf(facts), '0').lines.some((l) => /helper/i.test(l)));
});
