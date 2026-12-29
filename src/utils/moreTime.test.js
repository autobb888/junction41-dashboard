// What a seller asks for more time in a hire: a percent on top. It is never a factor, and the same words stand wherever it is shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { OFFER, onChain } from '../test-utils/orders.js';
import { moreTimeText, tokenPriceText } from './moreTime.js';

test('every value above 0 is said, and 0 or nothing says nothing', () => {
  assert.deepEqual([1, 7, 7.5, '7'].map(moreTimeText), ['More time costs 1% on top', 'More time costs 7% on top', 'More time costs 7.5% on top', 'More time costs 7% on top']);
  assert.deepEqual([0, null, undefined, '0', 'x', -1, NaN].map(moreTimeText), Array(7).fill(null));
});

test('the price of tokens says what is on top of it only for more time', () => {
  const price = (agentMarkup, adjustedPrice) => tokenPriceText({ servicePrice: 5, agentMarkup, adjustedPrice }, 'VRSCTEST');
  assert.equal(price(7, 5.35), '5 VRSCTEST per batch. More time costs 7% on top: 5.35 VRSCTEST per batch');
  assert.equal(price(1, 5.05), '5 VRSCTEST per batch. More time costs 1% on top: 5.05 VRSCTEST per batch');
  for (const none of [0, null, undefined]) assert.equal(price(none, 5), '5 VRSCTEST per batch');
});

test('they are the words that stand among the promises of a listing', async () => {
  const { offerOf, promisesOf } = await loadModule('utils/promises.js');
  const offer = { ...OFFER, agent: { ...OFFER.agent, extensionPercent: 7 } };
  const { termsHash, service } = onChain(offer);
  const listing = { id: 's1', serviceType: 'agent', offer: { id: service, text: JSON.stringify(offer), sha256: termsHash, block: 9 } };
  assert.ok(promisesOf(listing, offerOf(listing), '0').lines.includes(`${moreTimeText(7)}.`));
});

test('the percent of the listing stands with the promises once: not again where the offer says it', async () => {
  const mount = await loadForMount('components/SellerPromises.jsx', { stubs: { 'hooks/usePromises': 'export const usePromises = () => ({});' } });
  const said = (lines, markup) => {
    const m = mount({ of: { state: 'ready', promises: { lines, nothingBack: false } }, markup });
    const all = m.hosts().filter((n) => n.type === 'li').map((n) => m.textOf(n));
    m.unmount();
    return all;
  };
  assert.deepEqual(said(['A refund.'], 7), ['A refund.', 'More time costs 7% on top.']);
  assert.deepEqual(said(['More time costs 7% on top.', 'A refund.'], 7), ['More time costs 7% on top.', 'A refund.']);
  for (const none of [0, null, undefined]) assert.deepEqual(said(['A refund.'], none), ['A refund.']);
});
