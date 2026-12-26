// "Report" on a listing or a skill: one small form, one of four reasons, and only where Junction41 takes reports.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';
import { loadForMount } from '../test-utils/mountHooks.js';

const { WANTED_REPORTS } = await loadModule('sovdata/shared/index.ts');
const STUBS = { 'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, requireAuth() { globalThis.__asked++; } }; }' };
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

let calls, features, answer, mounted, before;
beforeEach(() => {
  before = { document: globalThis.document, fetch: globalThis.fetch };
  calls = []; mounted = []; features = ['reports-v1'];
  globalThis.__user = { verusId: 'iMe' }; globalThis.__asked = 0;
  globalThis.document = { activeElement: null, body: { style: {} }, addEventListener() {}, removeEventListener() {} };
  answer = () => res(200, { data: { reported: true } });
  globalThis.fetch = async (url, init = {}) => {
    if (url === '/v1/version') return res(200, { version: '1', features });
    calls.push([init.method, url, init.body && JSON.parse(init.body)]);
    return answer();
  };
});
afterEach(() => { mounted.forEach((m) => m.mounted && m.unmount()); Object.assign(globalThis, before); });
async function open(file, props) {
  const m = (await loadForMount(file, { stubs: STUBS }))(props);
  mounted.push(m);
  await flush();
  return m;
}
const listing = { kind: 'listing', id: 's1', name: 'Haikus' };
const press = async (m, name) => { m.click(m.button(name)); await flush(); };

test('a listing is reported with one of four reasons, and who can read it stands beside them', async () => {
  const m = await open('components/Report.jsx', listing);
  await press(m, 'Report this listing');
  assert.match(m.text(), /What is wrong with “Haikus”\?.*Nobody else learns that it was you/);
  assert.match(m.text(), /Junction41 reads this report/);
  assert.equal(m.hosts().filter((n) => n.props.type === 'radio').length, WANTED_REPORTS.length);
  await press(m, 'Send the report');
  assert.deepEqual(calls, [], 'without a reason nothing is sent');
  m.act(() => m.byLabel('It is advertising').props.onChange({ target: { checked: true } }));
  await press(m, 'Send the report');
  assert.deepEqual(calls, [['POST', '/v1/reports', { kind: 'listing', id: 's1', reason: 'advertising' }]]);
  assert.match(m.text(), /Junction41 has your report/);
});

test('a refusal is said in the words of Junction41, and can be sent again', async () => {
  answer = () => res(429, { error: { code: 'REPORTS_TODAY', message: 'You can report 10 times a day.' } });
  const m = await open('components/Report.jsx', { kind: 'skill', id: 'iSeller/tides', name: 'Tides' });
  await press(m, 'Report this skill');
  m.act(() => m.byLabel('It isn’t honest').props.onChange({ target: { checked: true } }));
  await press(m, 'Send the report');
  assert.match(m.text(), /You can report 10 times a day\./);
  assert.ok(!m.button('Send the report').props.disabled);
});

test('whoever is signed out is asked to sign in, and an older Junction41 has no such button', async () => {
  globalThis.__user = null;
  const out = await open('components/Report.jsx', listing);
  await press(out, 'Report this listing');
  assert.equal(globalThis.__asked, 1);
  assert.doesNotMatch(out.text(), /What is wrong/);
  features = [];
  assert.equal((await open('components/Report.jsx', listing)).text().trim(), '');
});

test('the operator sees what was reported, and hides a listing for that reason or shows it again; a brand has no such button', async () => {
  const row = (over) => ({ kind: 'listing', id: 's1', name: 'Haikus', seller: 'iSeller', hidden: null, reason: 'dishonest', reports: 2, lastOn: '2026-12-26', ...over });
  let read = 0;
  answer = () => res(200, { data: {} });
  const reports = [row(), row({ kind: 'skill', id: 'iSeller/tides', name: null, hidden: 'unlawful', reports: 1 }), row({ kind: 'brand', id: 'iBrand', name: 'Harbour' })];
  const m = await open('components/ThingReports.jsx', { reports, onChanged: () => { read++; } });
  assert.match(m.text(), /Listing: Haikus.*It isn’t honest\. 2 reports, the last on 2026-12-26\..*iSeller.*Skill: iSeller\/tides.*1 report,.*Brand: Harbour/);
  await press(m, 'Hide it');
  await press(m, 'Show it again');
  assert.deepEqual(calls, [['POST', '/v1/admin/hidden', { kind: 'listing', id: 's1', reason: 'dishonest' }], ['POST', '/v1/admin/hidden', { kind: 'skill', id: 'iSeller/tides', reason: null }]]);
  assert.equal(read, 2);
  assert.equal(m.hosts().filter((n) => n.type === 'button').length, 2);
  assert.match((await open('components/ThingReports.jsx', { reports: [] })).text(), /Nobody has reported a listing, a skill or a brand/);
});
