// The model panel on a seller's page: what it costs, and a command that exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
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

test('a listing with no sum to pay first has no command to hire it', () => {
  const text = words(render({ service: { ...service, price: 0 }, sellerVerusId: 'iSeller' }));
  assert.doesNotMatch(text, /j41-dispatcher hire/);
  assert.match(text, /Its seller has set no sum to pay first, so it can('|&#x27;)t be hired yet\./);
  assert.doesNotMatch(text, /You pay the seller/);
});

test('it says that these are commands, and the button to copy them has a name', () => {
  const html = render({ service, sellerVerusId: 'iSeller' });
  assert.match(words(html), /How to hire it, in your terminal/);
  assert.match(html, /aria-label="Copy the commands"/);
  assert.match(words(html), /You pay the seller 0\.5 VRSCTEST first, and 5 % on top to Junction41\. Each call takes what its tokens cost from the 0\.5 VRSCTEST\./);
});
