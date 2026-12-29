// The page of a brand (/brand/:id): who they are, their accounts and listings, their numbers, and what is wrong with one of them.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { CHECK_SAYS, HARBOUR, LAMP, listing, page, PILOT, TIDES } from '../test-utils/brands.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__user, requireAuth() {} }; }', 'context/AttachContext': 'export function useAttach() { return null; }',
  'context/IdentityContext': 'export function useDisplayName(v) { return v; }', '/AgentAvatar': none, '/ResolvedId': none, 'hooks/usePageTitle': 'export default function usePageTitle() {}',
  'react-router-dom': "import { createElement } from 'react'; export const useNavigate = () => () => {}; export const useLocation = () => ({ pathname: '/' }); export const useParams = () => ({ id: globalThis.__id }); export function Link(p) { return createElement('a', { href: p.to, onClick: p.onClick }, p.children); }",
};
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
const WARNING = [{ kind: 'not_delivered', times: 2, last: '2027-01-03', text: "2 buyers paid and didn't get the work, the last on 3 January", sellerSays: null }];
const PAGE = /^\/v1\/brands\/[^/?]+(\?|$)/, WARNINGS = /^\/v1\/warnings\?/, LIST = /^\/v1\/brands\/[^/]+\/listings/;

let asked, open, routes, before;
beforeEach(() => {
  before = { fetch: globalThis.fetch, document: globalThis.document };
  asked = []; open = []; globalThis.__user = null; globalThis.__id = 'harbour@';
  routes = [[PAGE, () => res(200, { data: page(), nextCursor: null })], [LIST, () => res(200, { data: [listing()], nextCursor: null })], [WARNINGS, () => res(200, { data: [] })], [/^\/v1\/version/, () => res(200, { version: '1', features: [] })]];
  globalThis.fetch = async (url) => { asked.push(String(url)); for (const [re, reply] of routes) if (re.test(url)) return reply(String(url)); return res(404, { error: { code: 'NOT_FOUND', message: `Route GET:${url} not found` } }); };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); Object.assign(globalThis, before); });
const answer = (re, reply) => routes.unshift([re, reply]);
async function show(id) {
  if (id) globalThis.__id = id;
  const m = (await loadForMount('pages/BrandPage.jsx', { stubs: STUBS }))({}); // anew each time: what was read about a seller is kept for a minute
  open.push(m);
  await flush();
  m.says = () => m.text().replace(/\s+/g, ' ');
  m.has = (name) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).includes(name));
  m.section = (name) => { const s = m.find((n) => n.type === 'section' && n.props['aria-label'] === name); return s ? m.textOf(s).replace(/\s+/g, ' ') : null; };
  return m;
}

test('who they are, always with the VerusID, and what they say about themselves', async () => {
  const m = await show();
  assert.match(m.says(), /Harbour harbour@.*Everything for a small port.*We write, count and look after boats\./);
  assert.ok(m.says().includes(HARBOUR), 'the i-address too');
  const web = m.find((n) => n.type === 'a' && n.props.href === 'https://harbour.example/');
  assert.equal(m.textOf(web).trim(), 'harbour.example');
  assert.match(web.props.rel, /noopener/);
  assert.match(m.says(), /help@harbour\.example.*English, Dutch/);
});

test('without a name of its own, or with one that it may not take, only the VerusID', async () => {
  answer(PAGE, () => res(200, { data: page({ profile: { ...page().profile, name: null } }), nextCursor: null }));
  const m = await show();
  assert.equal(m.textOf(m.find((n) => n.type === 'h1')).trim(), 'harbour@');
});

test('without a page: the VerusID, that its accounts belong together, and everything else as always; nothing is said to be missing', async () => {
  answer(/^\/v1\/version/, () => res(200, { version: '1', features: ['brands.v1', 'reports-v1'] }));
  answer(PAGE, () => res(200, { data: page({ profile: null, since: null }), nextCursor: null }));
  const m = await show();
  assert.equal(m.textOf(m.find((n) => n.type === 'h1')).trim(), 'harbour@');
  const article = m.textOf(m.find((n) => n.type === 'article')).replace(/\s+/g, ' ').trim();
  assert.equal(article, `harbour@ ${HARBOUR} The accounts below belong together. Each link was signed from both sides. Report this brand`);
  assert.match(m.section('Numbers'), /214 finished jobs/);
  assert.match(m.section('Accounts'), /harbour@ Main account.*pilot\.agentplatform@/);
  assert.ok(m.section('Listings').includes('Haikus'));
  assert.doesNotMatch(m.says(), /page|undefined|null|Invalid/);
});

test('the numbers with their day, and before the first day that they come', async () => {
  const all = (await show()).section('Numbers');
  assert.match(all, /214 finished jobs sold.*61 buyers.*2 disputes.*9 jobs bought.*Counted on .*2027/);
  assert.match(all, /What they bought with a private payment isn’t counted\./);
  assert.match(all, /Accounts that have left count for the time they belonged to it, and their disputes a while longer\./, 'the sum is more than that of the accounts below');
  answer(PAGE, () => res(200, { data: page({ numbers: null }), nextCursor: null }));
  const m = await show();
  assert.equal(m.section('Numbers').trim(), 'All its accounts together Its numbers come with the next daily count.');
});

test('each account has its own numbers and stars beside those of all together', async () => {
  const m = await show();
  const row = (id) => m.textOf(m.find((n) => n.type === 'li' && n.props['data-account'] === id)).replace(/\s+/g, ' ');
  assert.match(row(HARBOUR), /200 finished jobs sold.*55 buyers.*1 dispute .*0 jobs bought/);
  assert.match(row(HARBOUR), /No public review as of the last daily count/, 'one from today may be there');
  assert.match(row(PILOT), /4\.5.*6.*14 finished jobs sold.*1 buyer .*1 dispute .*9 jobs bought/);
  assert.match(row(TIDES), /Its numbers come with the next daily count\./);
  assert.match(m.section('Accounts'), /from the day it joined\. Its stars are those of all its jobs, as of the last daily count\./);
});

test('a server from before, which sends no numbers for each account, gives the page as it was', async () => {
  const old = page({ main: undefined, numbers: { jobs: 214, buyers: 61, disputes: 2, asOf: '2027-01-04T03:00:00.000Z' } });
  old.members = old.members.map(({ id, name, from, warning }) => ({ id, name, from, warning }));
  answer(PAGE, () => res(200, { data: old, nextCursor: null }));
  const m = await show();
  assert.match(m.section('Numbers'), /214 finished jobs sold/);
  assert.doesNotMatch(m.says(), /bought|undefined|NaN|daily count|No public review/);
});

test('the check mark never stands without what was looked at', async () => {
  assert.doesNotMatch((await show()).says(), /Junction41 looked/);
  const checked = { at: '2027-01-03T09:00:00.000Z', untilBlock: 9, website: 'https://harbour.example', says: CHECK_SAYS };
  answer(PAGE, () => res(200, { data: page({ checked }), nextCursor: null }));
  const m = await show();
  for (const words of CHECK_SAYS) assert.ok(m.section('What Junction41 looked at').includes(words), words);
  answer(PAGE, () => res(200, { data: page({ checked: { ...checked, says: [] } }), nextCursor: null }));
  assert.equal((await show()).section('What Junction41 looked at'), null);
});

test('its accounts of now, and apart from them those that left, only while Junction41 names them', async () => {
  const m = await show();
  assert.match(m.section('Accounts'), /harbour@ Main account.*pilot\.agentplatform@ since .*tides@ since /);
  assert.doesNotMatch(m.section('Accounts'), /lamp@/);
  assert.match(m.section('Accounts that left'), /lamp@ left on /);
  assert.ok(m.find((n) => n.type === 'a' && n.props.href === `/sovagent/${PILOT}`));
  answer(PAGE, () => res(200, { data: page({ formerMembers: [] }), nextCursor: null }));
  assert.equal((await show()).section('Accounts that left'), null);
});

test('more accounts come page by page, each once', async () => {
  answer(PAGE, (url) => (url.includes('cursor=c1') ? res(200, { data: page({ members: [{ id: TIDES, name: 'tides@', from: '2026-12-30T10:00:00.000Z' }, { id: LAMP, name: 'late@', from: '2027-01-02T10:00:00.000Z' }], formerMembers: [] }), nextCursor: null }) : res(200, { data: page({ memberCount: 3 }), nextCursor: 'c1' })));
  const m = await show();
  assert.doesNotMatch(m.section('Accounts'), /late@/);
  m.click(m.button('Show more accounts'));
  await flush();
  assert.equal(m.section('Accounts').match(/tides@/g).length, 1);
  assert.match(m.section('Accounts'), /late@/);
  assert.match(m.section('Accounts that left'), /lamp@/, 'what only the first page says stays');
  assert.equal(m.has('Show more accounts'), false);
});

test('a warning about one of its accounts stands at the top with the name of that account', async () => {
  answer(PAGE, () => res(200, { data: page({ members: page().members.map((m) => (m.id === TIDES ? { ...m, warning: WARNING } : m)) }), nextCursor: null }));
  answer(WARNINGS, () => res(200, { data: [{ account: HARBOUR, warning: [{ ...WARNING[0], text: '1 buyer got data that failed its check, on 1 January' }] }] }));
  const m = await show();
  assert.match(m.section('Warnings about its accounts'), /tides@ ?: 2 buyers paid and didn't get the work, the last on 3 January\./);
  assert.match(m.section('Warnings about its accounts'), /harbour@ ?: 1 buyer got data that failed its check, on 1 January\./);
  assert.match(m.section('Accounts'), /harbour@ Warning ?Main account.*pilot\.agentplatform@ {1,2}since.*tides@ Warning ?since/, 'and each has its badge in the list');
  assert.deepEqual(asked.filter((u) => u.includes('/warnings')), [`/v1/warnings?accounts=${HARBOUR},${LAMP}`], 'the others came with the page, and all that is left is one question');
});

test('a warning that a listing brings is said too; one that can\'t be read is not taken for none', async () => {
  answer(LIST, () => res(200, { data: [listing({ verusId: LAMP, qualifiedName: 'other@', warning: WARNING })], nextCursor: null }));
  answer(WARNINGS, () => res(500, { error: { code: 'INTERNAL' } }));
  const m = await show();
  assert.match(m.section('Warnings about its accounts'), /other@ ?: 2 buyers paid/);
  assert.match(m.says(), /This page couldn't look whether there is a warning about harbour@\./);
});

test('nor where Junction41 doesn\'t know that address yet', async () => {
  answer(WARNINGS, () => res(404, { error: { code: 'NOT_FOUND', message: 'Route not found' } }));
  assert.match((await show()).says(), /This page couldn't look whether there is a warning about harbour@/);
});

test('its listings, by kind where there is more than one, and more of them page by page', async () => {
  const data = listing({ id: 's2', name: 'Tea prices', description: 'Prices of tea.', agentName: 'Tides', verusId: TIDES, kind: 'data', serviceType: 'dataset' });
  answer(LIST, (url) => (url.includes('kind=data') ? res(200, { data: [data], nextCursor: null }) : url.includes('cursor=') ? res(200, { data: [listing({ id: 's3', description: 'Third one' })], nextCursor: null }) : res(200, { data: [listing(), data], nextCursor: 'k1' })));
  const m = await show();
  assert.match(m.section('Listings'), /All.*SovAgents.*SovData/);
  m.click(m.button('Show more listings'));
  await flush();
  assert.match(m.section('Listings'), /Third one/);
  m.click(m.button('SovData'));
  await flush();
  assert.doesNotMatch(m.section('Listings'), /Short poems/);
  assert.ok(asked.some((u) => /listings\?.*kind=data/.test(u)));
  m.unmount();
  answer(LIST, () => res(200, { data: [listing()], nextCursor: null }));
  assert.equal((await show()).has('SovAgents'), false, 'one kind needs no choice');
});

test('a brand that has ended says why, and one that isn\'t there says so', async () => {
  answer(PAGE, () => res(200, { data: page({ state: 'revoked', members: [], numbers: null }), nextCursor: null }));
  assert.match((await show()).says(), /The VerusID of this brand is revoked, so the brand has ended\./);
  answer(PAGE, () => res(200, { data: page({ state: 'part_of_another', members: [], numbers: null }), nextCursor: null }));
  assert.match((await show()).says(), /This account belongs to another brand now, so its own has ended\./);
  answer(PAGE, () => res(404, { error: { code: 'BRAND_NOT_FOUND', message: 'This VerusID has no brand here.' } }));
  const m = await show();
  assert.match(m.says(), /This VerusID has no brand here\./);
  assert.equal(m.has('Try again'), false);
});

test('a Junction41 without brands is said in one sentence, whichever way it says that', async () => {
  for (const [status, error] of [[404, { code: 'NOT_FOUND', message: 'Route GET:/v1/brands/x not found' }], [409, { code: 'BRANDS_NOT_THERE', message: 'brand.link is not on agentplatform@' }], [503, { code: 'BRANDS_NOT_THERE', message: 'x' }]]) {
    answer(PAGE, () => res(status, { error }));
    const m = await show();
    assert.match(m.says(), /Brands can't be used on Junction41 yet\./);
    assert.doesNotMatch(m.says(), /Route|agentplatform/);
    assert.equal(m.has('Try again'), false);
  }
});

test('when it can\'t be read, that is said, and it can be tried again', async () => {
  answer(PAGE, () => { throw new TypeError('Failed to fetch'); });
  const m = await show();
  assert.match(m.says(), /Junction41 didn’t answer/);
  answer(PAGE, () => res(200, { data: page(), nextCursor: null }));
  m.click(m.button('Try again'));
  await flush();
  assert.match(m.says(), /Harbour/);
});

test('whoever owns it finds the way to change it; others can report it where Junction41 takes that', async () => {
  answer(/^\/v1\/version/, () => res(200, { version: '1', features: ['reports-v1'] }));
  const other = await show();
  assert.ok(other.button('Report this brand'));
  assert.equal(other.find((n) => n.type === 'a' && n.props.href === '/my-brand'), undefined);
  globalThis.__user = { verusId: HARBOUR };
  assert.ok((await show()).find((n) => n.type === 'a' && n.props.href === '/my-brand'));
});
