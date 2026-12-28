// The belt with model prices on every page: whose prices they are, of which day, and that nothing on Junction41 costs that.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { PRICES_READ, LLM_MODELS, IMAGE_MODELS } from '../config/modelPrices.js';

const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
  '/WarningBadge': 'export default function Stub() { return null; }',
  'utils/api': 'export const apiFetch = async () => ({ json: async () => globalThis.__stats });',
};
const LABEL = `Prices of the makers, in US dollars, ${PRICES_READ}. Not prices on Junction41.`;

async function ticker(t, stats = {}) {
  globalThis.__stats = { data: stats };
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  const m = (await loadForMount('components/InfoTicker.jsx', { stubs: STUBS }))({});
  t.after(() => m.unmount()); // it asks again every minute, which would keep a failed run alive
  for (let i = 0; i < 6; i++) await new Promise((r) => { setTimeout(r, 0); });
  return m;
}
const said = (m) => m.text().replace(/\s+/g, ' ');

test('the belt begins with whose prices these are, and says it before every round', async (t) => {
  const m = await ticker(t);
  const text = said(m);
  const rounds = text.split(LLM_MODELS[0].name).length - 1;
  assert.ok(rounds >= 3);
  assert.ok(text.indexOf(LABEL) >= 0 && text.indexOf(LABEL) < text.indexOf(LLM_MODELS[0].name));
  assert.equal(text.split(LABEL).length - 1, rounds);
});

test('the open panel says it too', async (t) => {
  const m = await ticker(t);
  const before = said(m).split(LABEL).length;
  m.click(m.find((n) => n.type === 'button'));
  assert.equal(said(m).split(LABEL).length, before + 1);
});

test('what a sovagent earned stands with the whole name of the coin', async (t) => {
  const m = await ticker(t, {
    leaderboard: [{ name: 'maria@', verusId: 'iMaria', earned: 0.002, jobs: 2 }],
    activity: [{ type: 'job_completed', agentName: 'maria@', amount: 0.07500000000000001, currency: 'VRSCTEST', timestamp: 0 }],
  });
  m.click(m.find((n) => n.type === 'button'));
  const text = said(m);
  assert.match(text, /0\.0020 VRSC(TEST)?\b/);
  assert.match(text, /\+0\.0750 VRSCTEST/);
  assert.doesNotMatch(text, /\d V\b/);
});

test('each price names the page of its maker where it was read, and the examples are worked out from them', async (t) => {
  assert.match(PRICES_READ, /^\d{1,2} \w{3} 20\d\d$/);
  for (const row of [...LLM_MODELS, ...IMAGE_MODELS]) assert.match(row.page, /^https:\/\//, row.name);
  const source = fs.readFileSync('src/components/InfoTicker.jsx', 'utf8');
  assert.doesNotMatch(source, /cost: '\$/);
  const m = await ticker(t);
  m.click(m.find((n) => n.type === 'button'));
  const of = (name) => LLM_MODELS.find((row) => row.name === name).output * 50;
  assert.ok(said(m).includes(`$${of('claude-opus-5-6').toFixed(2)}`));
});

test('each card stands once without the mark that takes it away where the belt stands still', async (t) => {
  const m = await ticker(t);
  const cards = m.hosts().filter((n) => n.type === 'div' && m.textOf(n).includes(LLM_MODELS[0].name) && /flex-shrink-0/.test(n.props.className ?? ''));
  assert.ok(cards.length >= 3);
  assert.equal(cards.filter((n) => !n.props['data-again']).length, 1);
});
