// The old job addresses, through the real routes: a buyer's links open the swam manager, a seller's keep their page
// (spec 2026-12-15 §9.4). JobActions and the marketplace cards are stand-ins; everything that decides is real.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { flush, job, reply, STUBS, swamRig } from '../test-utils/swamRig.js';

const ENTRY = `
  import { createElement } from 'react';
  import { MemoryRouter, useLocation } from 'react-router-dom';
  import { AppRoutes } from './App';
  import { SwamProvider } from './swam/SwamContext';
  function Where() { const l = useLocation(); globalThis.__at = l.pathname + l.search; return null; }
  export default function Site({ path }) {
    return createElement(MemoryRouter, { initialEntries: [path] }, createElement(SwamProvider, null, createElement(AppRoutes), createElement(Where)));
  }`;
const REST = { ...STUBS };
delete REST['react-router-dom'];
const none = 'export default function Stub() { return null; }';
const SITE_STUBS = {
  ...REST,
  'context/AuthContext': "const user = { verusId: 'iMe', identityName: 'me' }; export function useAuth() { return { user, loading: false, requireAuth() {}, setShowAuthModal() {} }; } export function AuthProvider(p) { return p.children; }",
  '/Toast': 'export function useToast() { return () => {}; } export function ToastProvider(p) { return p.children; }',
  'context/IdentityContext': "export function useDisplayName(v) { return v; } export function useIdentity() { return { names: {}, resolveName: () => null }; } export function IdentityProvider(p) { return p.children; }",
  '/JobActions': 'export default function JobActions(p) { if (p.autoOpenPayment) globalThis.__paid.push(p.job.id); return null; }',
  '/Chat': none, '/BellMenu': none, '/AccountMenu': none, '/StreetSignLogo': none, '/AuthenticityCard': none, recharts: 'const none = () => null; export { none as Area, none as AreaChart, none as Bar, none as BarChart, none as CartesianGrid, none as Cell, none as Legend, none as Line, none as LineChart, none as Pie, none as PieChart, none as ResponsiveContainer, none as Tooltip, none as XAxis, none as YAxis };',
};
const rig = swamRig();
beforeEach(() => { rig.start(); globalThis.__paid = []; globalThis.sessionStorage = globalThis.window.localStorage; Object.assign(globalThis.window, { scrollTo() {}, innerWidth: 1200 }); });
afterEach(rig.stop);

let mount;
async function visit(path, jobs, counts = { asBuyer: { in_progress: 1 }, asSeller: {} }) {
  for (const j of jobs) rig.jobs[j.id] = j;
  const mine = jobs.filter((j) => j.buyerVerusId === 'iMe');
  rig.answers['/v1/me/jobs'] = (url) => reply(/role=buyer/.test(url) ? mine : jobs, counts);
  mount ||= await loadForMount(null, { source: ENTRY, stubs: SITE_STUBS });
  const m = mount({ path });
  rig.mounted.push(m);
  for (let i = 0; i < 4; i++) await flush();
  return m;
}
const sold = (id) => job(id, { buyerVerusId: 'iOther', sellerVerusId: 'iMe' });

test("a buyer's job link opens that project in the swam manager", async () => {
  const m = await visit('/jobs/a', [job('a'), job('b')]);
  assert.equal(globalThis.__at, '/swam/a');
  assert.match(m.textOf(m.byLabel('Conversation')), /Work a/);
});

// The sovagent is paid and the fee is not: nothing opens that payment by itself, only the link.
const feeDue = () => job('a', { status: 'accepted', payment: { txid: 'aaaa1111bbbb2222' } });
test('a link that asks to pay opens the payment there', async () => {
  await visit('/jobs/a', [feeDue(), job('b')]);
  assert.deepEqual(globalThis.__paid, []);
  await visit('/jobs/a?action=pay', [feeDue(), job('b')]);
  assert.equal(globalThis.__at, '/swam/a');
  assert.deepEqual([...new Set(globalThis.__paid)], ['a']);
});

test("a seller's job link keeps the job page", async () => {
  const m = await visit('/jobs/s', [sold('s')], { asBuyer: {}, asSeller: { in_progress: 1 } });
  assert.equal(globalThis.__at, '/jobs/s');
  assert.ok(m.find((n) => n.props.id === 'main-content'));
  assert.match(m.text(), /Work s/);
});

test('the Jobs list stays for someone who sells, and is History for someone who only buys', async () => {
  const m = await visit('/jobs', [sold('s'), job('a')], { asBuyer: { in_progress: 1 }, asSeller: { in_progress: 1 } });
  assert.equal(globalThis.__at, '/jobs');
  assert.match(m.text(), /1 as buyer/);
  m.unmount();
  const b = await visit('/jobs', [job('a')]);
  assert.equal(globalThis.__at, '/swam/history');
  assert.match(b.text(), /History/);
});

test('the Jobs list that could not be read says so and goes nowhere', async () => {
  rig.answers['/v1/me/jobs'] = () => ({ ok: false, status: 500, json: async () => ({ error: { message: 'Down for a moment' } }) });
  mount ||= await loadForMount(null, { source: ENTRY, stubs: SITE_STUBS });
  const m = mount({ path: '/jobs' });
  rig.mounted.push(m);
  await flush();
  assert.equal(globalThis.__at, '/jobs');
  assert.match(m.text(), /Couldn't load your jobs\. Try again/);
});

// The contract pages have no other test that goes through App.jsx: with their two routes dropped, every test still passed.
test('/contracts opens your contracts, and a press on one opens it at its own address', async () => {
  const contract = { id: 'c1', kind: 'data', datasetId: 'orchard-2026', mode: 'pass', state: 'active', buyer: 'iMe', seller: 'iSeller', price: '1.5', currency: 'VRSC', termDays: 30, terms: { unit: 'query' } };
  rig.answers['/v1/contracts'] = [contract];
  rig.answers['/v1/contracts/c1'] = contract;
  const m = await visit('/contracts', []);
  assert.equal(globalThis.__at, '/contracts');
  const row = m.hosts().find((n) => n.type === 'a' && n.props.href === '/contracts/c1');
  assert.ok(row, 'the list shows the contract');
  assert.match(m.textOf(row), /Dataset orchard-2026/);
  m.unmount();
  const one = await visit(row.props.href, []);
  assert.equal(globalThis.__at, '/contracts/c1');
  assert.match(one.text(), /All contracts .*orchard-2026 .*30 days/);
});
