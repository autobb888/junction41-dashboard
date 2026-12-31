// More tokens cost what the seller's listing says, and nothing where it says no number. The seller's program, Junction41 and this page have to count alike.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule } from '../test-utils/loadModule.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { ENTRY, OFFER, onChain } from '../test-utils/orders.js';

const { moreTokens } = await loadModule('utils/moreTokens.js');

const offer = (agent, amount = '5') => ({ ...OFFER, price: [{ currency: 'VRSCTEST', amount }], agent: { ...OFFER.agent, ...agent } });
const hire = (listing, more = {}) => {
  const { form, termsHash, value } = onChain(listing);
  return { amount: 5, currency: 'VRSCTEST', terms: { form, sha256: termsHash, text: value }, ...more };
};
// As the dispatcher has them: tokensFor in src/hire-terms.js, tokensForMore in src/token-budget.js.
const round6 = (n) => Math.round(n * 1e6) / 1e6;
const tokensFor = (said, price, paid) => (paid > price ? Math.floor(Number((said * paid / price).toFixed(6))) : said);
const boughtAtTheSeller = ({ said, price, paid, percent, amount }) => Math.floor(round6(tokensFor(said, price, paid) * amount / (paid * (1 + percent / 100))));

test('the price of the listing is for its number of tokens, and more costs its percent on top', () => {
  const more = moreTokens(hire(offer({ tokens: 200000, extensionPercent: 7 })));
  assert.deepEqual([more.tokens, more.percent], [200000, 7]);
  assert.deepEqual([1, 2, 3].map((n) => more.cost(n * 200000)), [5.35, 10.7, 16.05]);
  assert.equal(moreTokens(hire(offer({ tokens: 200000 }))).cost(100000), 2.5);
});

test('for what it says here the seller\'s program gives at least as many tokens, and not many more', () => {
  for (const said of [1, 777, 10000, 123457, 200000]) for (const price of ['0.05', '3.3', '5']) for (const percent of [0, 1, 7, 33]) for (const factor of [1, 1.7]) {
    const paid = Number((Number(price) * factor).toFixed(8));
    const more = moreTokens(hire(offer({ tokens: said, extensionPercent: percent }, price), { amount: paid }));
    for (const times of [1, 2, 3]) {
      const amount = more.cost(said * times);
      const got = boughtAtTheSeller({ said, price: Number(price), paid, percent, amount });
      const mostByRounding = amount === 0.001 ? Infinity : Math.ceil(said * 1.1e-6 / Number(price)); // up to the next millionth
      assert.ok(got >= said * times && got <= said * times + mostByRounding, JSON.stringify({ said, price, percent, paid, times, amount, got }));
    }
  }
});

test('nothing is said where the listing names no number, whatever else Junction41 shows of the hire', () => {
  const old = { pricing: { servicePrice: 5, adjustedPrice: 5.35, agentMarkup: 7, tokenLimit: 20000 } };
  assert.equal(moreTokens(hire(offer({}), old)), null);
  assert.equal(moreTokens(hire(ENTRY, { ...old })), null);
  assert.equal(moreTokens({ amount: 5, currency: 'VRSCTEST', ...old }), null);
  assert.equal(moreTokens(null), null);
  const { terms, ...job } = hire(offer({ tokens: 200000 }));
  assert.equal(moreTokens({ ...job, terms: { ...terms, sha256: 'ab'.repeat(32) } }), null, 'another text than the one that was ordered');
  assert.equal(moreTokens({ ...job, terms: { ...terms, text: undefined, tokens: 200000 } }), null);
  assert.equal(moreTokens(hire(offer({ tokens: 200000 }), { currency: 'vETH' })), null, 'it has no price in this currency');
});

test('a press puts the amount into the field', async () => {
  const mount = await loadForMount('components/MoreTokens.jsx');
  const picked = [];
  const m = mount({ job: hire(offer({ tokens: 200000, extensionPercent: 7 })), onPick: (sum) => picked.push(sum) });
  assert.match(m.text(), /for up to 200,000 tokens of work\. More costs the same for each, and 7% on top:/);
  m.click(m.button('400,000 more: 10.7 VRSCTEST'));
  assert.deepEqual(picked, ['10.7']);
  assert.equal(mount({ job: hire(offer({})), onPick() {} }).text().trim(), '');
});

test('in a sealed hire a press writes the amount into the request for more time, and leaves its words', async () => {
  const mount = await loadForMount(null, { source: "export { MoreTime as default } from './components/hires/StepForms';" });
  const drafts = [];
  const m = mount({ job: hire(offer({ tokens: 200000 })), draft: { text: 'Two more pages.', amount: '' }, onDraft: (next) => drafts.push(next), onGo() {}, onCancel() {} });
  m.click(m.button('200,000 more: 5 VRSCTEST'));
  assert.deepEqual(drafts, [{ text: 'Two more pages.', amount: '5' }]);
});
