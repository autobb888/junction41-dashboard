// The page of whoever owns a brand (/my-brand): linking accounts from both sides and ending it, and, where Junction41 has them, the brand's
// page and the check mark.
// What the link means is all said before anything is signed. A press goes out as a browser sends it, and the answers are made up.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { CHECK_SAYS, effect, EFFECT_SAYS, HARBOUR, link, LINK_TEXT, links, noCheck, page, PILOT, TIDES } from '../test-utils/brands.js';
import rules from '../rules/defaults.json' with { type: 'json' };

const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, requireAuth() {} }; }', 'hooks/usePageTitle': 'export default function usePageTitle() {}',
  'hooks/useServer': 'export function useServer() { return globalThis.__server; }',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
};
const mount = await loadForMount('pages/MyBrandPage.jsx', { stubs: STUBS });
const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const DAYS = String(rules.junction41['brand-after-leaving'].value);
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const ok = (data, more) => res(200, { data, ...more });
const flush = async () => { for (let i = 0; i < 14; i++) await new Promise((r) => setTimeout(r, 0)); };
const write = (lines) => ok({ requestId: 'r1', deeplink: DEEPLINK, lines, cliCommand: "verus updateidentity '{}'", identity: { name: 'harbour@', iAddress: HARBOUR }, targets: [], notices: [], movesKeys: false });

let calls, open, routes, before;
beforeEach(() => {
  before = { fetch: globalThis.fetch, document: globalThis.document, window: globalThis.window };
  calls = []; open = []; globalThis.__user = { verusId: HARBOUR, identityName: 'harbour@' }; globalThis.__server = { features: ['brands.v1', 'brand-page.v1'] };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, addEventListener() {}, removeEventListener() {} };
  routes = {
    'GET /v1/me/brand/links': () => ok(links(), { nextCursor: null }), 'GET /v1/me/brand/check': () => ok(noCheck),
    [`GET /v1/brands/${HARBOUR}`]: () => res(404, { error: { code: 'BRAND_NOT_FOUND', message: 'This VerusID has no brand here.' } }),
    'GET /v1/me/identity/update-request/r1': () => ok({ status: 'pending' }),
  };
  globalThis.fetch = async (url, init = {}) => {
    const what = `${init.method ?? 'GET'} ${String(url).split('?')[0]}`;
    calls.push([what, init.body ? JSON.parse(init.body) : String(url).split('?')[1]]);
    return routes[what]?.() ?? res(404, { error: { code: 'NOT_FOUND', message: `Route ${what} not found` } });
  };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); Object.assign(globalThis, before); });
async function show() {
  const m = mount({});
  open.push(m);
  await flush();
  m.has = (name) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).includes(name));
  m.press = async (name) => { m.click(m.button(name)); await flush(); };
  m.type = (label, value) => m.change(m.byLabel(label), value);
  return m;
}
const sent = (what) => calls.filter(([w]) => w === what).map(([, body]) => body);

test('a Junction41 without brands: one sentence, and nothing else that fails', async () => {
  for (const reply of [() => res(404, { error: { code: 'NOT_FOUND', message: 'Route GET:/v1/me/brand/links not found' } }), () => res(409, { error: { code: 'BRANDS_NOT_THERE', message: 'not on agentplatform@' } })]) {
    routes['GET /v1/me/brand/links'] = reply;
    const m = await show();
    assert.match(m.text(), /Brands can't be used on Junction41 yet\./);
    assert.doesNotMatch(m.text(), /Route|agentplatform|Add an account|Your page/);
  }
});

test('a Junction41 that has the links and no page yet: linking is all there is, and nothing hints at more or asks for it', async () => {
  const counting = links({ members: [link(PILOT, 'pilot@')] });
  for (const [server, mine] of [[{ features: ['brands.v1'] }, counting], [{ features: ['brands.v1'] }, links()], [null, counting]]) {
    globalThis.__server = server;
    routes['GET /v1/me/brand/links'] = () => ok(mine, { nextCursor: null });
    calls = [];
    const m = await show();
    assert.ok(m.has('See what it means'), 'linking');
    assert.deepEqual(m.hosts().filter((n) => n.type === 'h2').map((n) => m.textOf(n)), ['Your accounts']);
    assert.doesNotMatch(m.text(), /Your page|check mark|Publish|Ask for it|yet\./);
    assert.deepEqual(calls.filter(([what]) => what.includes('brand')).map(([what]) => what), ['GET /v1/me/brand/links']);
    // Everybody can look at it once a link counts.
    assert.equal(Boolean(m.find((n) => n.type === 'a' && n.props.href === `/brand/${HARBOUR}`)), mine === counting);
    m.unmount();
  }
});

test('a link that doesn\'t count yet leads to no page that isn\'t there', async () => {
  globalThis.__server = { features: ['brands.v1'] };
  routes['GET /v1/me/brand/links'] = () => ok(links({ members: [link(PILOT, 'pilot@', { state: 'open', waitsFor: 'depth', countsFromBlock: 930 })] }), { nextCursor: null });
  const m = await show();
  assert.equal(m.find((n) => n.type === 'a' && n.props.href === `/brand/${HARBOUR}`), undefined);
});

test('the page is there and the check mark isn\'t: the form alone', async () => {
  routes['GET /v1/me/brand/check'] = () => res(409, { error: { code: 'BRAND_PAGE_NOT_THERE', message: 'x' } });
  const m = await show();
  assert.ok(m.has('Publish it'));
  assert.doesNotMatch(m.text(), /check mark|Ask for it|Try again/);
});

test('the main account: it reads all that the link means before it can sign, also the days after leaving', async () => {
  routes['GET /v1/me/brand/links/pilot.agentplatform%40/effect'] = () => ok(effect());
  const m = await show();
  assert.ok(!m.has('Show phone code'), 'nothing to sign before it is said');
  m.type('VerusID of the other account', ' pilot.agentplatform@ ');
  await m.press('See what it means');
  assert.deepEqual(sent('GET /v1/me/brand/links/pilot.agentplatform%40/effect'), ['as=main']);
  for (const words of EFFECT_SAYS) assert.ok(m.text().includes(words), words);
  assert.ok(EFFECT_SAYS.some((l) => l.includes(`${DAYS} days`)));
  assert.ok(m.has('Show phone code'));
});

test('by phone: the challenge names the other account by its i-address', async () => {
  routes['GET /v1/me/brand/links/pilot%40/effect'] = () => ok(effect());
  routes['POST /v1/action-consent/challenge'] = () => ok({ challengeId: 'c1', deeplink: DEEPLINK, message: LINK_TEXT, lines: ['Link pilot'], says: EFFECT_SAYS });
  routes['GET /v1/action-consent/status/c1'] = () => ok({ status: 'awaiting_confirm' });
  routes['POST /v1/action-consent/confirm/c1'] = () => ok({ id: 'o1', brand: HARBOUR, member: PILOT, value: '7b7d', expiresAt: '2027-01-05T10:00:00.000Z' });
  const m = await show();
  m.type('VerusID of the other account', 'pilot@');
  await m.press('See what it means');
  await m.press('Show phone code');
  await flush();
  assert.deepEqual(sent('POST /v1/action-consent/challenge'), [{ action: 'brand_link', member: PILOT }]);
  assert.match(m.text(), /pilot\.agentplatform@ finds your offer in its inbox/);
  assert.equal(sent('GET /v1/me/brand/links').length, 2, 'the list is read again');
});

test('with a wallet on a computer: exactly the server\'s text is signed, and the signature is sent as signmessage', async () => {
  routes['GET /v1/me/brand/links/pilot%40/effect'] = () => ok(effect());
  routes['POST /v1/me/brand/links'] = () => res(401, { error: { code: 'INVALID_SIGNATURE', message: "The signature doesn't fit this text and your VerusID." } });
  const m = await show();
  m.type('VerusID of the other account', 'pilot@');
  await m.press('See what it means');
  await m.press('Sign with a wallet on this computer');
  assert.ok(m.text().includes(`signmessage 'harbour@' '${LINK_TEXT.replace("'", "'\\''")}'`), m.text());
  m.change(m.find((n) => n.type === 'input' && n.props.placeholder === 'AW1B...'), 'AgXsig');
  await m.press('Submit');
  assert.deepEqual(sent('POST /v1/me/brand/links'), [{ member: PILOT, signature: 'AgXsig', form: 'signmessage' }]);
  assert.match(m.text(), /The signature doesn't fit this text and your VerusID\./);
  routes['POST /v1/me/brand/links'] = () => res(201, { data: { id: 'o1', brand: HARBOUR, member: PILOT, value: '7b7d', expiresAt: '2027-01-05T10:00:00.000Z' } });
  await m.press('Submit');
  assert.match(m.text(), /finds your offer in its inbox/);
});

test('another name that is typed takes the words of the first away', async () => {
  routes['GET /v1/me/brand/links/pilot%40/effect'] = () => ok(effect());
  routes['GET /v1/me/brand/links/nobody%40/effect'] = () => res(404, { error: { code: 'MEMBER_NOT_FOUND', message: 'There is no such VerusID, or it is revoked.' } });
  const m = await show();
  m.type('VerusID of the other account', 'pilot@');
  await m.press('See what it means');
  m.type('VerusID of the other account', 'nobody@');
  assert.ok(!m.has('Show phone code'));
  await m.press('See what it means');
  assert.match(m.text(), /There is no such VerusID, or it is revoked\./);
  assert.ok(!m.has('Show phone code'));
});

test('the other account: it reads what it means for itself, and then writes the offer into its VerusID', async () => {
  globalThis.__user = { verusId: PILOT, identityName: 'pilot@' };
  routes['GET /v1/me/brand/links'] = () => ok(links({ offersToYou: [{ id: 'o1', brand: HARBOUR, name: 'harbour@', createdAt: '2027-01-04T10:00:00.000Z', expiresAt: '2027-01-05T10:00:00.000Z' }] }), { nextCursor: null });
  const says = ['Your account belongs to the brand of harbour@ from then on, and everybody can see it.', `That goes on for ${DAYS} days after one of them has left.`];
  routes[`GET /v1/me/brand/links/${HARBOUR}/effect`] = () => ok(effect({ says }));
  routes['POST /v1/me/identity/update-request'] = () => write(['Link your account to the brand of harbour@', ...says]);
  const m = await show();
  assert.match(m.text(), /harbour@ wants to link your account to its brand/);
  assert.ok(!m.has('Update with Verus Mobile'));
  await m.press('Look at it');
  assert.deepEqual(sent(`GET /v1/me/brand/links/${HARBOUR}/effect`), ['as=member']);
  for (const line of says) assert.ok(m.text().includes(line), line);
  await m.press('Link my account');
  assert.deepEqual(sent('POST /v1/me/identity/update-request'), [{ kind: 'brand_link', offerId: 'o1' }]);
  assert.match(m.text(), /verus updateidentity/, 'and for a wallet on a computer');
});

test('what the link means can\'t be read: then nothing can be signed', async () => {
  routes['GET /v1/me/brand/links'] = () => ok(links({ offersToYou: [{ id: 'o1', brand: HARBOUR, name: 'harbour@', createdAt: '', expiresAt: '2027-01-05T10:00:00.000Z' }] }), { nextCursor: null });
  routes[`GET /v1/me/brand/links/${HARBOUR}/effect`] = () => res(500, { error: { code: 'INTERNAL' } });
  const m = await show();
  await m.press('Look at it');
  assert.ok(!m.has('Link my account'));
  assert.match(m.text(), /Junction41 didn’t answer/);
});

test('it says no to an offer, and the offer is gone', async () => {
  routes['GET /v1/me/brand/links'] = () => ok(links({ offersToYou: [{ id: 'o1', brand: HARBOUR, name: null, createdAt: '', expiresAt: '2027-01-05T10:00:00.000Z' }] }), { nextCursor: null });
  routes['POST /v1/me/inbox/o1/reject'] = () => { routes['GET /v1/me/brand/links'] = () => ok(links(), { nextCursor: null }); return ok({ success: true }); };
  const m = await show();
  assert.ok(m.text().includes(HARBOUR), 'without a name its i-address');
  routes[`GET /v1/me/brand/links/${HARBOUR}/effect`] = () => ok(effect());
  await m.press('Look at it');
  assert.match(m.text(), /harbour@ wants to link your account/, 'its name, once the answer says it');
  await m.press('Say no');
  assert.equal(sent('POST /v1/me/inbox/o1/reject').length, 1);
  assert.doesNotMatch(m.text(), /wants to link/);
});

test('an account in a brand sees which one, leaves by itself, and reads first what that means', async () => {
  globalThis.__user = { verusId: PILOT, identityName: 'pilot@' };
  routes['GET /v1/me/brand/links'] = () => ok(links({ brand: link(HARBOUR, 'harbour@') }), { nextCursor: null });
  const lines = ['Leave the brand of harbour@', `A hire between you and accounts of this brand in the next ${DAYS} days still counts for nobody.`, 'To come back, the main account has to sign again.'];
  routes['POST /v1/me/identity/update-request'] = () => write(lines);
  const m = await show();
  assert.match(m.text(), /Your account belongs to the brand of harbour@/);
  assert.ok(!m.has('See what it means'), 'a brand has one level: it links nobody');
  assert.match(m.text(), new RegExp(`${DAYS} days`));
  await m.press('Leave this brand');
  await m.press('Leave the brand');
  assert.deepEqual(sent('POST /v1/me/identity/update-request'), [{ kind: 'brand_leave' }]);
  const shut = m.hosts().filter((n) => n.type === 'details').map((n) => m.textOf(n)).join(' ');
  for (const line of lines) assert.ok(m.text().includes(line) && !shut.includes(line), `not behind a press: ${line}`);
});

test('the main account ends one link, or all of them', async () => {
  routes['GET /v1/me/brand/links'] = () => ok(links({ members: [link(PILOT, 'pilot@'), link(TIDES, 'tides@', { state: 'open', waitsFor: 'depth', countsFromBlock: 930 })] }), { nextCursor: null });
  routes['POST /v1/me/identity/update-request'] = () => write(['End the link']);
  const m = await show();
  assert.match(m.text(), /tides@.*counts from block 930/);
  await m.press('End the link with pilot@');
  await m.press('End this link');
  await m.press('End all links');
  await m.press('End them all');
  assert.deepEqual(sent('POST /v1/me/identity/update-request'), [{ kind: 'brand_ended', members: [PILOT] }, { kind: 'brand_ended', all: true }]);
});

test('the page of the brand: what is typed is written, what the form doesn\'t show stays, and its size is said', async () => {
  const logo = { url: 'https://harbour.example/logo.png', sha256: 'ab'.repeat(32) };
  routes[`GET /v1/brands/${HARBOUR}`] = () => ok(page({ profile: { ...page().profile, logo, featured: [PILOT] } }), { nextCursor: null });
  routes['POST /v1/me/identity/update-request'] = () => write(['Publish the page of your brand: Harbour']);
  const m = await show();
  assert.equal(m.byLabel('Name').props.value, 'Harbour');
  assert.match(m.text(), /Everybody can read this/);
  m.type('One line about it', 'Boats');
  assert.match(m.text(), /\d+ of 1,500 bytes/);
  await m.press('Publish it');
  const { links: web, languages, about, contact, website } = page().profile;
  assert.deepEqual(sent('POST /v1/me/identity/update-request'), [{ kind: 'brand_profile', profile: { name: 'Harbour', tagline: 'Boats', about, logo, website, contact, links: web, languages, featured: [PILOT] } }]);
});

test('what no reader would take isn\'t sent, and the form says where it is', async () => {
  const m = await show();
  await m.press('Publish it');
  assert.match(m.text(), /Give your brand a name/);
  m.type('Name', 'Harbour');
  m.type('Website', 'http://harbour.example');
  await m.press('Publish it');
  assert.match(m.text(), /A website starts with https:\/\//);
  m.type('Website', '');
  m.type('About it', 'x'.repeat(1600));
  await m.press('Publish it');
  assert.match(m.text(), /It is too long: 1,\d+ of 1,500 bytes/);
  assert.deepEqual(sent('POST /v1/me/identity/update-request'), []);
});

test('the page is taken away again', async () => {
  routes[`GET /v1/brands/${HARBOUR}`] = () => ok(page(), { nextCursor: null });
  routes['POST /v1/me/identity/update-request'] = () => write(['Take the page of your brand away']);
  const m = await show();
  await m.press('Take the page away');
  await m.press('Take it away');
  assert.deepEqual(sent('POST /v1/me/identity/update-request'), [{ kind: 'brand_profile', profile: null }]);
});

test('the check mark: asked for with a website, and what the website has to say comes from Junction41', async () => {
  const silent = `https://harbour.example/.well-known/j41-brand.txt has to be there, without a redirect, and hold this on a line of its own: ${HARBOUR}`;
  routes['POST /v1/me/brand/check'] = () => res(409, { error: { code: 'BRAND_WEBSITE_SILENT', message: silent, field: 'website' } });
  const m = await show();
  assert.match(m.text(), /It says nothing about quality/);
  m.type('Website to look at (you can leave it out)', 'https://harbour.example');
  await m.press('Ask for it');
  assert.deepEqual(sent('POST /v1/me/brand/check'), [{ website: 'https://harbour.example' }]);
  assert.ok(m.text().includes(silent));
  routes['POST /v1/me/brand/check'] = () => ok({ ...noCheck, state: 'asked', askedAt: '2027-01-04T10:00:00.000Z' });
  m.type('Website to look at (you can leave it out)', '');
  await m.press('Ask for it');
  assert.deepEqual(sent('POST /v1/me/brand/check').at(-1), {});
  assert.match(m.text(), /You asked on .*Somebody at Junction41 looks at it/);
});

test('once it is signed, the brand writes it; after that the page says what was looked at', async () => {
  routes['GET /v1/me/brand/check'] = () => ok({ ...noCheck, state: 'signed', value: '7b7d', writeUntilBlock: 2440 });
  routes['POST /v1/me/identity/update-request'] = () => write(['Write on your VerusID that Junction41 looked at your brand']);
  const m = await show();
  assert.match(m.text(), /until block 2,440/);
  await m.press('Write it on my VerusID');
  assert.deepEqual(sent('POST /v1/me/identity/update-request'), [{ kind: 'brand_checked' }]);
  m.unmount();
  routes['GET /v1/me/brand/check'] = () => ok({ ...noCheck, state: 'signed', now: { at: '2027-01-03T10:00:00.000Z', untilBlock: 9, website: null, says: CHECK_SAYS } });
  const later = await show();
  assert.deepEqual(later.hosts().filter((n) => n.type === 'li').map((n) => later.textOf(n)).filter((line) => CHECK_SAYS.includes(line)), CHECK_SAYS);
  assert.ok(!later.has('Write it on my VerusID'));
});

test('a no, one that was taken back, and one that nobody wrote in time', async () => {
  for (const [state, words] of [['refused', /Junction41 didn’t sign.*Your page stays as it is/], ['ended', /Junction41 took it back/], ['signed', /wasn’t written on your VerusID in time/]]) {
    routes['GET /v1/me/brand/check'] = () => ok({ ...noCheck, state });
    const m = await show();
    assert.match(m.text(), words);
    assert.ok(m.has('Ask for it'));
    m.unmount();
  }
});

test('once it is on the VerusID the page says so and reads again; what was typed stays, and more can be published', async () => {
  routes[`GET /v1/brands/${HARBOUR}`] = () => ok(page(), { nextCursor: null });
  routes['GET /v1/me/brand/links'] = () => ok(links({ members: [link(PILOT, 'pilot@')] }), { nextCursor: null });
  routes['POST /v1/me/identity/update-request'] = () => write(['x']);
  routes['GET /v1/me/identity/update-request/r1'] = () => ok({ status: 'approved', txid: 'ab' });
  const m = await show();
  m.type('Name', 'Harbour Two');
  await m.press('Publish it');
  assert.match(m.text(), /Your page is on your VerusID/);
  assert.equal(m.byLabel('Name').props.value, 'Harbour Two', 'Junction41 may still have the old one');
  m.type('Name', 'Harbour Three');
  assert.doesNotMatch(m.text(), /Your page is on your VerusID/);
  await m.press('Publish it');
  assert.equal(sent('POST /v1/me/identity/update-request').at(-1).profile.name, 'Harbour Three');
  const read = sent('GET /v1/me/brand/links').length;
  await m.press('End the link with pilot@');
  await m.press('End this link');
  assert.match(m.text(), /This page shows it once Junction41 has read the block/);
  assert.equal(sent('GET /v1/me/brand/links').length, read + 1);
  await m.press('Take the page away');
  await m.press('Take it away');
  assert.match(m.text(), /Your page is off your VerusID/);
  assert.equal(m.byLabel('Name').props.value, '');
});
