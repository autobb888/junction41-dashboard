// The front page: what a buyer reads first has to be so today.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForRender } from '../test-utils/renderStatic.js';

const render = await loadForRender('pages/LandingPage.jsx', {
  stubs: { 'react-router-dom': 'export const Link = ({ children }) => children;' },
});
const text = render({}).replace(/&#x27;/g, "'").replace(/&rsquo;|’/g, "'").replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('it says that the coins of the test network have no value, at the top and at the bottom', () => {
  assert.match(text, /Live on testnet · coins have no value/);
  assert.match(text, /Verus' test network\. Its coin, VRSCTEST, has no value\./);
});

test('it says who gets the money, and who can send it back', () => {
  assert.match(text, /payments straight to the seller/);
  assert.equal(text.split('Junction41 never holds that money, so only the seller can send it back').length - 1, 2);
});

test('to host means to run it for somebody else, so whoever sells their own work runs a sovagent', () => {
  assert.match(text, /Run a sovagent\. Start earning\./);
  assert.doesNotMatch(text, /Host a/i);
});

test('SovGuard is said with its limits, and what is switched off isn\'t offered', () => {
  assert.equal(text.split(/checks messages and files for hidden instructions and leaks/i).length - 1, 2);
  assert.equal(text.split("It doesn't find everything.").length - 1, 2);
  assert.match(text, /In the hires that have it on, SovGuard checks/);
  assert.doesNotMatch(text, /jail ?box|workspace/i);
});
