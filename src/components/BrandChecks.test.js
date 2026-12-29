// For the operator: who waits for the check mark, what a yes signs, and taking it back.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { HARBOUR, page, PILOT } from '../test-utils/brands.js';
import rules from '../rules/defaults.json' with { type: 'json' };

const mount = await loadForMount('components/BrandChecks.jsx');
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
const row = (over) => ({ id: HARBOUR, name: 'harbour@', displayName: 'Harbour', nameIsReserved: false, website: 'https://harbour.example', members: 2, since: '2026-12-28T10:00:00.000Z', askedAt: '2027-01-03T10:00:00.000Z', ...over });

let calls, bodies, open, routes, before;
beforeEach(() => {
  before = { fetch: globalThis.fetch, document: globalThis.document };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  calls = []; bodies = []; open = [];
  routes = { 'GET /v1/admin/brands/checks': () => res(200, { data: [row(), row({ id: PILOT, name: null, displayName: 'Junction 41', nameIsReserved: true, website: null, members: 1 })] }) };
  globalThis.fetch = async (url, init = {}) => {
    const what = `${init.method ?? 'GET'} ${String(url).split('?')[0]}`;
    calls.push(what);
    if (init.body) bodies.push(JSON.parse(init.body));
    return routes[what]?.() ?? res(404, { error: { code: 'NOT_FOUND', message: `Route ${what} not found` } });
  };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); Object.assign(globalThis, before); });
async function show() {
  const m = mount({});
  open.push(m);
  await flush();
  m.press = async (name) => { m.click(m.button(name)); await flush(); };
  return m;
}

test('who waits, with the VerusID beside the name, the website, and a name that isn\'t theirs to take', async () => {
  const m = await show();
  assert.match(m.text(), /Harbour, harbour@.*https:\/\/harbour\.example.*2 other accounts/);
  assert.match(m.text(), new RegExp(`Junction 41, ${PILOT}.*The name “Junction 41” is one of ours or of a partner, or looks like one\\. Nobody sees it now\\. With your yes everybody does\\. Yes, sign`), 'right beside the button');
  assert.equal(m.text().match(/one of ours/g).length, 1, 'not for the other');
});

test('while no brand can ask for it, there is nothing here', async () => {
  for (const code of ['BRAND_PAGE_NOT_THERE', 'BRANDS_NOT_THERE']) {
    routes['GET /v1/admin/brands/checks'] = () => res(409, { error: { code, message: 'x' } });
    assert.equal((await show()).text().trim(), '');
  }
});

test('a yes says first what Junction41 signs, and only the second press signs', async () => {
  const m = await show();
  await m.press('Yes, sign for harbour@');
  assert.ok(!calls.some((c) => c.startsWith('POST')));
  assert.match(m.text(), /Junction41 looked at who holds this VerusID, not at how good its work is\./);
  assert.ok(m.text().includes(`${rules.junction41['brand-check'].value.toLocaleString('en-US')} blocks`));
  assert.match(m.text(), /at https:\/\/harbour\.example/);
  assert.match(m.text(), /whose page is named “Harbour”/);
  routes[`POST /v1/admin/brands/${HARBOUR}/check`] = () => res(200, { data: { id: HARBOUR, value: '7b7d', height: 1000, until: 526600, writeUntilBlock: 2440 } });
  routes['GET /v1/admin/brands/checks'] = () => res(200, { data: [] });
  await m.press('Sign it');
  assert.deepEqual(calls.filter((c) => c.startsWith('POST')), [`POST /v1/admin/brands/${HARBOUR}/check`]);
  assert.deepEqual(bodies, [{ displayName: 'Harbour' }], 'the yes is to the name that was seen');
  assert.match(m.text(), /Signed for harbour@\. It has to write it on its VerusID until block 2,440/);
  assert.match(m.text(), /Nobody waits/);
});

test('a refusal is said and nothing is lost; a no is sent too', async () => {
  const m = await show();
  routes[`POST /v1/admin/brands/${HARBOUR}/check`] = () => res(409, { error: { code: 'BRAND_KEYS_CHANGED', message: 'The keys of this VerusID have changed since it asked. It has to ask again.' } });
  await m.press('Yes, sign for harbour@');
  await m.press('Sign it');
  assert.match(m.text(), /The keys of this VerusID have changed since it asked/);
  routes[`POST /v1/admin/brands/${HARBOUR}/check/take-back`] = () => res(200, { data: { id: HARBOUR, state: 'refused', endedValue: null } });
  await m.press('No');
  assert.match(m.text(), /Junction41 doesn’t sign for harbour@\./);
  assert.doesNotMatch(m.text(), /brand\.ended/);
});

test('a mark that was given is taken back by its VerusID, and what Junction41 then has to write stands there', async () => {
  routes['GET /v1/brands/harbour%40'] = () => res(200, { data: page(), nextCursor: null });
  routes[`POST /v1/admin/brands/${HARBOUR}/check/take-back`] = () => res(200, { data: { id: HARBOUR, state: 'ended', endedValue: '7b2276223a317d' } });
  const m = await show();
  m.change(m.byLabel('VerusID of the brand'), 'harbour@');
  await m.press('Take the mark back');
  assert.ok(calls.includes(`POST /v1/admin/brands/${HARBOUR}/check/take-back`), 'by its i-address');
  assert.match(m.text(), /The mark of harbour@ is gone here\..*brand\.ended.*7b2276223a317d/);
});

test('a Junction41 without brands has no such part, and one that can\'t say it says so', async () => {
  delete routes['GET /v1/admin/brands/checks'];
  assert.equal((await show()).text().trim(), '');
  routes['GET /v1/admin/brands/checks'] = () => res(500, { error: { code: 'INTERNAL' } });
  assert.match((await show()).text(), /Junction41 didn’t answer/);
});

test('the brand took another name meanwhile: nothing is signed, and the list shows the new one, to be looked at anew', async () => {
  const m = await show();
  await m.press('Yes, sign for harbour@');
  routes[`POST /v1/admin/brands/${HARBOUR}/check`] = () => res(409, { error: { code: 'BRAND_NAME_CHANGED', message: 'The page of this brand has another name than the one that you saw. Look at it again.', field: 'displayName' } });
  routes['GET /v1/admin/brands/checks'] = () => res(200, { data: [row({ displayName: 'Junction41 Help', nameIsReserved: true })] });
  await m.press('Sign it');
  assert.match(m.text(), /another name than the one that you saw/);
  assert.match(m.text(), /Junction41 Help, harbour@/);
  assert.ok(!m.hosts().some((n) => n.type === 'button' && m.textOf(n) === 'Sign it'), 'the first press is needed again');
  await m.press('Yes, sign for harbour@');
  await m.press('Sign it');
  assert.deepEqual(bodies.map((b) => b.displayName), ['Harbour', 'Junction41 Help']);
});

test('a brand without a page has no name, and the yes says so to Junction41', async () => {
  routes['GET /v1/admin/brands/checks'] = () => res(200, { data: [row({ displayName: null })] });
  const m = await show();
  await m.press('Yes, sign for harbour@');
  assert.match(m.text(), /It has no name on a page/);
  await m.press('Sign it');
  assert.deepEqual(bodies, [{ displayName: null }]);
});
