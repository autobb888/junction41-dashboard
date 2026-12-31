// "Open your data" of a sealed order: whose data it is. What the worker of the hires does is tested in src/hires/sale.test.js, and the whole way in src/swam/openSale.test.js.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { loadForMount } from '../../test-utils/mountHooks.js';
import { saleJob } from '../../test-utils/saleJobs.js';

const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer, refreshUser() {} }; }',
  'hires/hireWorker.js': 'export const askHires = (...asked) => globalThis.__ask(...asked);',
  '/useHireFailed': 'export const useHireFailed = () => () => {};',
};
const RECORD = { datasetId: 'orchard-2026', kind: 'rows', fields: [{ name: 'color', type: 'string' }], rows: 12400, bytes: 3145728, edition: { number: 3, sha256: 'ab'.repeat(32), rowsRoot: '12'.repeat(32) }, fileName: null, mediaType: null };
const CAME = { ok: true, rows: 214, bytes: 62464, failures: [], proof: true, blobs: { jsonl: new Blob(['{}\n']) }, missing: {}, record: RECORD, edition: RECORD.edition, deliveryNumber: 1 };
const real = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let urls, m, come;
beforeEach(async () => {
  urls = new Set();
  globalThis.sessionStorage = fakeStorage();
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, body: {} };
  globalThis.__viewer = { verusId: 'iMe' };
  globalThis.__ask = () => new Promise((resolve) => { come = async () => { resolve(CAME); await settle(); }; });
  URL.createObjectURL = () => { const url = `blob:${urls.size + 1}`; urls.add(url); return url; };
  URL.revokeObjectURL = (url) => { urls.delete(url); };
  m = (await loadForMount('components/datasets/OpenSealedSale.jsx', { stubs: STUBS }))(props());
});
afterEach(() => {
  if (m.mounted) m.unmount();
  Object.assign(URL, { createObjectURL: real.create, revokeObjectURL: real.revoke });
  for (const name of ['sessionStorage', 'document', '__viewer', '__ask']) delete globalThis[name];
});
const props = () => ({ job: { ...saleJob('released'), sealed: { v: 2 } }, canOpen: true, onUpdate() {}, onDispute() {} });
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const isNow = async (viewer) => { globalThis.__viewer = viewer; m.rerender(props()); await settle(); };

test('what is open belongs to who opened it: with another account, or signed out, neither it nor its files are there', async () => {
  for (const next of [null, { verusId: 'iOther' }]) {
    await isNow({ verusId: 'iMe' });
    m.click(m.button('Open your data'));
    await come();
    assert.match(m.text(), /Your data is open/);
    assert.equal(urls.size, 1);
    await isNow(next);
    assert.doesNotMatch(m.text(), /Your data is open|Save as/);
    assert.equal(urls.size, 0);
  }
});

test('and what is still on its way then is dropped when it comes', async () => {
  m.click(m.button('Open your data'));
  await isNow({ verusId: 'iOther' });
  await come();
  assert.doesNotMatch(m.text(), /Your data is open|Save as/);
  assert.equal(urls.size, 0);
});
