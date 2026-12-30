// What buyers wrote to Junction41 about a warning in their chat, on the admin's page.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = (names) => names.map((n) => `export const ${n} = () => null;`).join(' ');
const STUBS = {
  recharts: none(['AreaChart', 'Area', 'BarChart', 'Bar', 'PieChart', 'Pie', 'Cell', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'LineChart', 'Line', 'Legend']),
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.__api(url, init); }',
  '/Toast': 'const add = () => {}; export function useToast() { return add; }',
  'context/AuthContext': "const user = { verusId: 'iMe' }; export function useAuth() { return { user }; }",
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); } export function useNavigate() { return () => {}; }",
};
const report = (over = {}) => ({ id: 'r1', alertId: 'a1', jobId: 'job-1234567890', reporterVerusId: 'iBuyer', agentVerusId: 'iSeller', alertType: 'suspicious_url', severity: 'critical', reason: 'It wanted me to open a page\nand type my key there.', createdAt: '2026-12-25T09:30:00.000Z', ...over });

let m;
afterEach(() => { if (m?.mounted) m.unmount(); });
async function admin(stats, others = {}, refusal = null) {
  const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
  const answer = async (url) => {
    if (others[url]) return res(200, others[url]);
    if (refusal && String(url).includes('admin-stats')) return res(403, { error: refusal });
    if (String(url).startsWith('/v1/admin/brands')) return res(404, { error: { code: 'NOT_FOUND' } });
    return res(200, String(url).includes('admin-stats') ? { overview: {}, ...stats } : { data: [] });
  };
  globalThis.__api = answer; globalThis.fetch = answer;
  globalThis.window = { location: { origin: 'http://x' }, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  m = (await loadForMount('pages/AdminDashboard.jsx', { stubs: STUBS }))({});
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  return m;
}

test('each report: the buyer\'s own words, the warning, both sides, the hire and when', async () => {
  await admin({ alertReports: [report(), report({ id: 'r2', reason: 'Second one', severity: 'warning', alertType: 'pii_detected' })] });
  assert.match(m.text(), /What Buyers Reported About a Warning/);
  assert.ok(m.find((n) => n.type === 'p' && n.props.children === 'It wanted me to open a page\nand type my key there.'));
  assert.match(m.text(), /suspicious url, critical.*Seller: iSeller.*Buyer: iBuyer.*Hire: job-1234567890/);
  assert.match(m.text(), /pii detected, warning.*Second one|Second one.*pii detected, warning/);
});

test('none, and a server that doesn\'t tell', async () => {
  await admin({ alertReports: [] });
  assert.match(m.text(), /Nobody has reported a warning/);
  m.unmount();
  await admin({});
  assert.doesNotMatch(m.text(), /Reported About a Warning|Nobody has reported/);
});

test('what people reported about wanted data, and the list is read again once a card is hidden', async () => {
  const row = { cardId: 'c1', topic: 'Prices of e-bikes', place: '', columns: ['model'], hidden: false, seller: null, datasetId: null, reason: 'advertising', reports: 2, lastOn: '2026-12-26' };
  const asked = [];
  await admin({ wantedReports: [row] });
  const before = globalThis.__api;
  globalThis.fetch = globalThis.__api = (url, init) => { asked.push([init?.method ?? 'GET', String(url)]); return before(url, init); };
  assert.match(m.text(), /What People Reported About Wanted Data.*Prices of e-bikes.*It is advertising\. 2 reports/);
  m.click(m.button('Hide the card'));
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(asked[0], ['POST', '/v1/admin/wanted/c1/hide']);
  assert.ok(asked.slice(1).some(([method, url]) => method === 'GET' && url.includes('admin-stats')));
  m.unmount();
  await admin({});
  assert.doesNotMatch(m.text(), /Wanted Data/);
});

test('who asked for the check mark of a brand stands in the admin page', async () => {
  await admin({});
  assert.doesNotMatch(m.text(), /Nobody waits|Check Mark/, 'an older Junction41 has none');
  m.unmount();
  await admin({}, { '/v1/admin/brands/checks': { data: [] } });
  assert.match(m.text(), /Brands That Ask For The Check Mark.*Nobody waits/);
});

test('a refusal says why: not on the list, or the wrong network', async () => {
  await admin({}, {}, { code: 'FORBIDDEN', message: 'Admin access denied' });
  assert.match(m.text(), /Your VerusID is not in the admin list/);
  m.unmount();
  await admin({}, {}, { code: 'FORBIDDEN', message: 'Access denied from this network' });
  assert.match(m.text(), /This page can't be opened from this network\. Your VerusID isn't the reason\./);
  assert.doesNotMatch(m.text(), /admin list/);
});
