// What a page reads by itself, for somebody who was away for more than an hour and closed the sign-in window: it says so, with a button that asks again.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = (names) => names.map((n) => `export const ${n} = () => null;`).join(' ');
const STUBS = {
  recharts: none(['AreaChart', 'Area', 'BarChart', 'Bar', 'PieChart', 'Pie', 'Cell', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'ResponsiveContainer', 'LineChart', 'Line', 'Legend']),
  'socket.io-client': 'export function io() {}',
  '/Toast': 'const add = () => {}; export function useToast() { return add; }',
  'context/AuthContext': "const user = { verusId: 'iMe' }; export function useAuth() { return { user }; }",
  'react-router-dom': "import { createElement } from 'react'; export function Link({ to, children, ...rest }) { return createElement('a', { ...rest, href: to }, children); } export function useNavigate() { return () => {}; }",
  'utils/away': 'export const NOT_FRESH = "SESSION_NOT_FRESH"; export const AWAY = "You were away for a while. Scan once to go on."; export const askAnew = () => { globalThis.__anew += 1; }; export const isAway = async (res) => res.status === 403 && (await res.clone().json()).error.code === NOT_FRESH;',
};
const SAYS = /You were away for a while\. Scan once to go on\. Scan to go on/;
const json = (status, body) => new Response(JSON.stringify(body), { status });
let mounted, isAway;
beforeEach(() => {
  [globalThis.__anew, isAway] = [0, true];
  globalThis.window = { location: { origin: 'http://x' }, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
});
afterEach(() => { if (mounted?.mounted) mounted.unmount(); });
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => { setTimeout(r, 0); }); };

for (const [what, file, props, closed, after] of [
  ['the login of a rented computer', 'components/GpuRentalAccess.jsx', { jobId: 'j1' }, { '/v1/jobs/j1/rental-access': { data: { ssh: { host: '192.0.2.7', port: 22, user: 'renter', password: 'pw' } } } }, /192\.0\.2\.7.*renter/],
  ['the command that opens a JailBox', 'components/WorkspacePanel.jsx', { job: { id: 'j1' } }, { '/v1/jailbox/j1': { data: { id: 'w', status: 'pending', mode: 'supervised', permissions: { read: true, write: false }, connectCommand: 'j41-jailbox . --uid u1', pendingApprovals: [] } } }, /j41-jailbox \. --uid u1/],
  ['the page for operators', 'pages/AdminDashboard.jsx', {}, { '/v1/internal/admin-stats': { overview: {}, alertReports: [] } }, /Admin Dashboard|What Buyers Reported/],
]) {
  test(`${what}: closed until they have scanned, and the button asks again`, async () => {
    globalThis.fetch = async (url) => {
      const path = String(url).split('?')[0];
      if (path in closed) return isAway ? json(403, { error: { code: 'SESSION_NOT_FRESH', message: 'You were away for a while. Scan once to go on.' } }) : json(200, closed[path]);
      return path.startsWith('/v1/admin/brands') ? json(404, { error: { code: 'NOT_FOUND' } }) : json(200, { data: [] });
    };
    mounted = (await loadForMount(file, { stubs: STUBS }))(props);
    await settle();
    assert.match(mounted.text(), SAYS);
    assert.doesNotMatch(mounted.text(), /Admin Access Required|Unable to|Generate|Mode/);
    isAway = false;
    mounted.click(mounted.button('Scan to go on'));
    await settle();
    assert.equal(globalThis.__anew, 1);
    assert.match(mounted.text(), after);
    assert.doesNotMatch(mounted.text(), SAYS);
  });
}
