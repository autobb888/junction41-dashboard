// The site's public pages, signed out, through the real router and the real routes (App.jsx): the swam manager took over
// the addresses they live at, and must not show here (spec 2026-12-15 §9.4).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { skillForSale } from '../test-utils/skills.js';

const ENTRY = `
  import { createElement } from 'react';
  import { MemoryRouter, useLocation } from 'react-router-dom';
  import { AppRoutes } from './App';
  import { AuthProvider } from './context/AuthContext';
  import { IdentityProvider } from './context/IdentityContext';
  import { ToastProvider } from './components/Toast';
  import { SwamProvider } from './swam/SwamContext';
  function Where() { globalThis.__at = useLocation().pathname; return null; }
  export default function Site({ path }) {
    return createElement(MemoryRouter, { initialEntries: [path] }, createElement(AuthProvider, null, createElement(IdentityProvider, null,
      createElement(ToastProvider, null, createElement(SwamProvider, null, createElement(AppRoutes), createElement(Where))))));
  }`;
const STUBS = {
  'react-markdown': 'export default function Markdown(p) { return p.children ?? null; }',
  'rehype-sanitize': 'export default function r() {} export const defaultSchema = { attributes: {} };',
  recharts: 'const none = () => null; export { none as Area, none as AreaChart, none as Bar, none as BarChart, none as CartesianGrid, none as Cell, none as Legend, none as Line, none as LineChart, none as Pie, none as PieChart, none as ResponsiveContainer, none as Tooltip, none as XAxis, none as YAxis };',
  'react-qr-code': 'export default function QRCode() { return null; }',
  'socket.io-client': 'export function io() { throw new Error("a public page opened a chat"); }',
};
const service = { id: 's1', verusId: 'iSeller', name: 'Plain-words copy', agentName: 'Harbour', qualifiedName: 'harbour.agentplatform@', serviceType: 'agent', kind: 'agent', price: 4, currency: 'VRSC', status: 'active', online: true, hireable: true, acceptedCurrencies: [] };
const bounty = { id: 'b1', title: 'A tide table for my harbour', description: 'For one year', amount: 5, currency: 'VRSC', status: 'open', posterVerusId: 'iPoster', createdAt: '2026-12-01T10:00:00Z', applications: [] };

let calls, mounted, saved, sessionAnswer;
beforeEach(() => {
  sessionAnswer = null;
  calls = []; mounted = []; saved = { window: globalThis.window, document: globalThis.document, sessionStorage: globalThis.sessionStorage, localStorage: globalThis.localStorage };
  const store = { length: 0, getItem: () => null, setItem() {}, removeItem() {}, key: () => null };
  const el = { style: {}, setAttribute() {}, appendChild() {}, classList: { add() {}, remove() {} } };
  globalThis.sessionStorage = store;
  globalThis.localStorage = store;
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/', pathname: '/', search: '' }, history: { state: null }, localStorage: store, sessionStorage: store, addEventListener() {}, removeEventListener() {}, scrollTo() {}, innerWidth: 1200, innerHeight: 900, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), requestAnimationFrame: () => 0, cancelAnimationFrame() {} };
  globalThis.document = { title: '', visibilityState: 'visible', documentElement: el, body: el, head: el, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => ({ ...el }) };
  globalThis.IntersectionObserver ||= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.fetch = async (url) => {
    const path = String(url).split('?')[0];
    calls.push(path);
    if (path === '/auth/session' && sessionAnswer) return sessionAnswer();
    const data = path === '/auth/session' ? { authenticated: false }
      : path === '/v1/services' || path === '/v1/services/agent/iSeller' ? [service]
      : path === '/v1/agents/iSeller' ? { id: 'iSeller', name: 'Harbour', status: 'active', platformStatus: 'active', online: true, hireable: true }
      : path === '/v1/skills' ? [skillForSale()] : path === '/v1/skills/iSeller/tides' ? skillForSale({ page: true })
      : path === '/v1/bounties' ? [bounty] : path === '/v1/bounties/b1' ? bounty
      : undefined;
    const r = { ok: data !== undefined, status: data === undefined ? 404 : 200, headers: { get: () => null }, json: async () => (data === undefined ? {} : { data, meta: { total: 1 } }) };
    r.clone = () => r;
    return r;
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); Object.assign(globalThis, saved); });

let mount;
async function visit(path, site) {
  mount ||= await loadForMount(null, { source: ENTRY, stubs: STUBS });
  const m = (site ?? mount)({ path });
  mounted.push(m);
  for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0));
  return m;
}

// Address → where you end up, and words only that page has.
const PAGES = [
  ['/', '/', /Junction/],
  ['/listings', '/listings', /Plain-words copy|Harbour/],
  ['/sovagents', '/listings', /Plain-words copy|Harbour/],
  ['/marketplace', '/listings', /Plain-words copy|Harbour/],
  ['/sovdata', '/sovdata', /Ask for exactly the data you need, instead of searching through websites/],
  ['/sovcompute', '/sovcompute', /computer's owner can see everything/],
  ['/sovmodel', '/sovmodel', /Pay a sum first, and your calls use it up/],
  ['/sovbounties', '/sovbounties', /A tide table for my harbour/],
  ['/bounties/b1', '/bounties/b1', /A tide table for my harbour/],
  ['/sovagent/iSeller', '/sovagent/iSeller', /Quick Stats/],
];
for (const [path, ends, words] of PAGES) {
  test(`signed out, ${path} shows its own page inside the normal site`, async () => {
    const m = await visit(path);
    assert.equal(globalThis.__at, ends);
    assert.match(m.text(), words);
    assert.ok(m.find((n) => n.props.id === 'main-content'), 'inside the normal site');
    assert.equal(m.hosts().some((n) => /\bswam-/.test(n.props.className ?? '')), false, 'no part of the swam manager');
    assert.equal(calls.includes('/v1/me/jobs'), false, 'nobody is signed in, so no projects are asked for');
  });
}

test('while SovSkills is announced its addresses say so, and both of its pages are there once it is live', async () => {
  const announced = readFileSync(new URL('../config/verticals.js', import.meta.url), 'utf8')
    .replace(/import \{([^}]*)\} from 'lucide-react';/, (_, icons) => `const [${icons}] = Array(20).fill(() => null);`);
  const live = await loadForMount(null, { source: ENTRY, stubs: { ...STUBS, 'config/verticals': announced.replace("status: 'soon'", "status: 'live'") } });
  for (const [path, words] of [['/sovskills', /1 skill .*Tide tables/], ['/sovskills/iSeller/tides', /Tide tables.*Buy this skill.*What it needs/]]) {
    assert.match((await visit(path)).text(), /SovSkills isn't open yet/, path);
    assert.ok(!calls.some((call) => call.startsWith('/v1/skills')), 'and nothing is asked');
    assert.match((await visit(path, live)).text(), words, path);
    calls = [];
  }
});

test("an address that leads nowhere says so, with a way home", async () => {
  const m = await visit('/no/such/page');
  assert.match(m.text(), /This page doesn't exist/);
  assert.equal(m.find((n) => n.type === 'a' && m.textOf(n) === 'To the front page').props.href, '/');
});

test('every page has a title of its own', async () => {
  const titles = {};
  for (const path of ['/get-id', '/developers', '/listings', '/sovcompute', '/sovdata', '/sovmodel', '/sovskills', '/sovagent/iSeller', '/sovbounties', '/bounties/b1', '/wanted/w1', '/rules/authenticity', '/sign-demo',
    '/swam', '/selling', '/register', '/inbox', '/services', '/jobs', '/jobs/j1', '/settings', '/profile', '/admin', '/no/such/page']) {
    const m = await visit(path);
    titles[path] = document.title;
    m.unmount();
  }
  for (const [path, title] of Object.entries(titles)) assert.match(title, /^\S.* \| Junction41$/, path);
  const same = Object.entries(titles).filter(([, title], i, all) => all.findIndex(([, other]) => other === title) !== i);
  assert.deepEqual(same, []);
  assert.equal(titles['/bounties/b1'], 'A tide table for my harbour | Junction41');
  await visit('/');
  assert.equal(document.title, 'Junction41');
});

test('signed out, a swam address asks you to sign in', async () => {
  const m = await visit('/swam/p1');
  assert.match(m.text(), /Sign in to open your SWAM/);
  assert.equal(calls.includes('/v1/me/jobs'), false);
});

test('when nobody can say whether you are signed in, your own pages say that they could not be loaded, and "Try again" asks', async () => {
  for (const [path, what] of [['/swam', 'your SWAM'], ['/swam/p1', 'your SWAM'], ['/settings', 'this page']]) {
    sessionAnswer = async () => { throw new TypeError('no network'); };
    const m = await visit(path);
    assert.match(m.text(), new RegExp(`Couldn't load ${what}\\. Try again`), path);
    assert.doesNotMatch(m.text(), /Sign in to open your SWAM/);
    sessionAnswer = null;
    m.click(m.button('Try again'));
    for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0));
    assert.doesNotMatch(m.text(), /Couldn't load/, 'now it is known that nobody is signed in');
    m.unmount();
  }
});
