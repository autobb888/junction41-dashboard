// Stage 1E task 5: the contracts list in the hooks stand-in. Records only; a list of 0 and of 50 rows.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const STUBS = {
  'react-router-dom': 'import { createElement } from "react"; export function Link(p) { return createElement("a", { href: p.to }, p.children); }',
  'context/AuthContext': "const auth = { user: { verusId: 'iBuyer' } }; export function useAuth() { return auth; }",
  'utils/api': 'export function apiFetch(url) { return globalThis.__api(url); }',
  'hooks/usePageTitle': 'export default function usePageTitle() {}',
};
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
let mounted; let urls;
beforeEach(() => { mounted = []; urls = []; });
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });

const row = (i, over = {}) => ({
  id: `c${i}`, buyer: 'iBuyer', seller: 'iSeller', kind: 'model', mode: 'metered_term', termDays: 30, state: 'active',
  price: '1.5', currency: 'VRSC', termStart: '2026-12-01T00:00:00Z', termEnd: '2026-12-31T00:00:00Z', ...over,
});
async function mountList(rows, status = 200) {
  globalThis.__api = async (url) => { urls.push(url); return { ok: status === 200, status, json: async () => (status === 200 ? { data: rows } : { error: { message: 'boom' } }) }; };
  const mount = await loadForMount('pages/Contracts.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  return m;
}
const links = (m) => m.hosts().filter((n) => n.type === 'a' && /^\/contracts\//.test(n.props.href));

test('reads GET /v1/contracts (as buyer first)', async () => {
  await mountList([]);
  assert.match(urls[0], /^\/v1\/contracts\?role=buyer&limit=200$/);
});

test('0 rows: an empty state, no links', async () => {
  const m = await mountList([]);
  assert.match(m.text(), /No contracts/);
  assert.equal(links(m).length, 0);
});

test('200 rows: 50 shown, Show more adds 50, and the 200-most-recent line appears', async () => {
  const m = await mountList(Array.from({ length: 200 }, (_, i) => row(i)));
  assert.equal(links(m).length, 50);
  assert.match(m.text(), /Only the 200 most recent/);
  m.click(m.button(/Show more/));
  await flush();
  assert.equal(links(m).length, 100);
});

test('30 rows: all shown, no Show more, no 200 line', async () => {
  const m = await mountList(Array.from({ length: 30 }, (_, i) => row(i)));
  assert.equal(links(m).length, 30);
  assert.doesNotMatch(m.text(), /Show more|most recent/);
});

test('50 rows: 50 links to the detail page, each with a state label', async () => {
  const m = await mountList(Array.from({ length: 50 }, (_, i) => row(i, { state: i % 2 ? 'ended' : 'active' })));
  assert.equal(links(m).length, 50);
  assert.equal(links(m)[3].props.href, '/contracts/c3');
  assert.match(m.text(), /Active/);
  assert.match(m.text(), /Settling/);
});

test('switching to the sovagent side refetches with role=seller', async () => {
  const m = await mountList([]);
  m.click(m.button(/As sovagent/));
  await flush();
  assert.match(urls[urls.length - 1], /role=seller/);
});

test('an unknown state renders a neutral label, not a crash', async () => {
  const m = await mountList([row(1, { state: 'quantum' })]);
  assert.equal(links(m).length, 1);
  assert.match(m.text(), /Unknown/);
});

test('a data contract names its dataset in the list; a model contract does not', async () => {
  const m = await mountList([
    row(1, { kind: 'data', datasetId: 'orchard-2026', mode: 'pass' }),
    row(2, { kind: 'model', datasetId: null }),
  ]);
  const [data, model] = links(m);
  assert.match(m.textOf(data), /Dataset orchard-2026/);
  assert.doesNotMatch(m.textOf(model), /Dataset/);
});

// Stage 2B Task 1 carry: data contracts come only from catalog records. A dataset listing's services-row
// contractTerms are not an offer, so no page shows a listing's terms (or their hash) as standing access.
test('no page reads a listing\'s contractTerms or termsHash', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(jsx?|tsx?)$/.test(e.name) && !/\.test\./.test(e.name) && !p.includes('test-utils')) files.push(p);
    }
  };
  walk('src');
  const readers = files.filter((f) => /contractTerms|contract_terms|termsHash/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(readers, []);
});

test('a failed load shows an error; the page never says "agent" for a seller, nor sealed or encrypted', async () => {
  const m = await mountList([], 500);
  assert.match(m.text(), /boom|Could not load/);
  const ok = await mountList([row(1)]);
  assert.doesNotMatch(ok.text(), /\bagents?\b|sealed|encrypted/i);
});
