// A number that the rules have is typed nowhere else: pages take it from rules/defaults.json, so both change together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadModule } from '../test-utils/loadModule.js';
import rules from '../rules/defaults.json' with { type: 'json' };

const SRC = new URL('../', import.meta.url);
const files = fs.readdirSync(SRC, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !/\.test\.js$|^test-utils/.test(f)).map((f) => [f, fs.readFileSync(new URL(f, SRC), 'utf8')]);
const found = (what) => files.flatMap(([f, code]) => [...code.matchAll(what)].map((m) => `${f}: ${m[0]}`)).sort();

/** The rules don't have these. The server's own limits, as rules/api.json has them. */
const SERVERS = [
  'components/DeliveryPanel.jsx: maxLength={2000}', // POST /v1/jobs/:id/deliver
  'components/HireModal.jsx: maxLength={1000}', // the note with an order
  'components/JobActions.jsx: maxLength={1000}', 'components/chat/ChatActionBar.jsx: maxLength={1000}', // POST /v1/jobs/:id/extensions
  'components/PostBountyModal.jsx: maxLength={200}', // the title; title and text together are counted with the SDK's HIRE_TEXT_MAX
  'components/datasets/DatasetHireFields.jsx: maxLength={200}', 'components/wanted/WantedBoard.jsx: maxLength={80}', 'pages/GetIdPage.jsx: maxLength={32}',
  'components/AlertBanner.jsx: maxLength={2000}', // POST /v1/alerts/:id/report
  'components/SayNo.jsx: maxLength={200}', // POST /v1/jobs/:id/decline
].sort();

test('how long a text may be: the number of the rules, or one that only the server has', () => {
  assert.deepEqual(found(/maxLength=\{\d+\}/g), SERVERS);
});

test('the platform fee is counted with the number of the rules', async () => {
  assert.deepEqual(found(/\* ?1?0?\.05\b|(?:FeeRate|FEE_RATE) = 0/g), []);
  const { FEE_RATE, MOST } = await loadModule('utils/ruleNumbers.js');
  const of = (name) => rules.junction41[name].value;
  assert.equal(FEE_RATE, of('fee') / 100);
  assert.deepEqual(MOST, { order: of('order-text'), review: of('review-text'), reason: of('reason-text'), message: of('message') });
});
