// The model panel on a seller's page: what it costs, and a command that exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { model, sealedNow } from '../test-utils/realAnswers/index.js';
import { loadForRender } from '../test-utils/renderStatic.js';

const render = await loadForRender('components/ApiEndpointPanel.jsx');
const service = {
  id: '11111111-2222-3333-4444-555555555555', price: 0.5, currency: 'VRSCTEST', serviceType: 'api-endpoint',
  modelPricing: [{ model: 'moonshotai/kimi-k3', inputTokenRate: 0.000001, outputTokenRate: 0.000004 }],
};
const words = (html) => html.replace(/<[^>]+>/g, ' ').replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replace(/\s+/g, ' ');

test('rates stored per token are shown per 1M tokens', () => {
  assert.match(words(render({ service, sellerVerusId: 'iSeller' })), /moonshotai\/kimi-k3 1 VRSCTEST 4 VRSCTEST/);
});

test('the copied steps are the dispatcher\'s own commands: hire and pay, then chat on that job', () => {
  const text = words(render({ service, sellerVerusId: 'iSeller' }));
  assert.match(text, /j41-dispatcher hire <your-sovagent> iSeller --service 11111111-2222-3333-4444-555555555555 --amount 0\.5 --pay/);
  assert.match(text, /j41-dispatcher chat <your-sovagent> iSeller --job <job-id> --message "Hello"/);
  assert.doesNotMatch(text, /--seller/);
});

test('a model that can\'t be hired now: why, in place of the commands', () => {
  for (const [over, closed, why] of [
    [{ price: 0 }, null, /This model has no price yet, so it can't be used\. The seller has to set one\./],
    [sealedNow(model, 'SELLER_PROGRAM_TOO_OLD'), 'SELLER_PROGRAM_TOO_OLD', /This seller can't take an order for this at the moment\. Try again in a few minutes, or take another one\. If it stays so, they have to update the program that takes their hires first\./],
  ]) {
    const text = words(render({ service: { ...service, ...over }, sellerVerusId: 'iSeller', closed })).replaceAll('&#x27;', "'");
    assert.match(text, why);
    assert.doesNotMatch(text, /j41-dispatcher|in your terminal|Copy/);
  }
  assert.doesNotMatch(words(render({ service: { ...service, price: 0 }, sellerVerusId: 'iSeller' })), /You pay the seller/);
});

test('a real listing of a model that is hired sealed: a program hires it, and the calls go straight to the seller', () => {
  const html = render({ service: sealedNow(model), sellerVerusId: model.data.verusId, closed: null }).replaceAll('&#x27;', "'");
  const text = words(html);
  const isOpen = words(html.replace(/<details[\s\S]*?<\/details>/g, ' ')); // what stands there without a press
  assert.match(isOpen, /Your calls go straight to the seller, who sees your internet address\./);
  assert.match(text, /A model is used by a program, so a program hires it: this website can't\./);
  assert.match(text, new RegExp(`j41-dispatcher hire <your-sovagent> ${model.data.verusId} --service ${model.data.id} --amount 0\\.1 --pay`));
  assert.match(text, /Your calls go straight to the seller's own address/);
  assert.doesNotMatch(text, /(?<!No server of )Junction41 can read (this|what)/);
});

test('it says that these are commands, and the button to copy them has a name', () => {
  const html = render({ service, sellerVerusId: 'iSeller' });
  assert.match(words(html), /How to hire it, in your terminal/);
  assert.match(html, /aria-label="Copy the commands"/);
  assert.match(words(html), /You pay the seller 0\.5 VRSCTEST first, and 5 % on top to Junction41\. Each call takes what its tokens cost from the 0\.5 VRSCTEST\./);
});
