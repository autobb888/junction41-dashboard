// Finding website-8: a report on a sovagent goes to Junction41, and the page says that it did, or why not.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = "export function AlertTriangle() { return null; } export const Info = AlertTriangle, XCircle = AlertTriangle, X = AlertTriangle, Flag = AlertTriangle, ChevronDown = AlertTriangle, Lock = AlertTriangle, LockOpen = AlertTriangle;";
let calls, mounted, answer;
beforeEach(() => {
  calls = []; mounted = [];
  globalThis.window = { location: { origin: 'http://x' }, dispatchEvent() {} };
  answer = () => [200, { data: { reported: true } }];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    if (/me\/alerts/.test(path)) return new Response(JSON.stringify({ data: [{ id: 'a1', jobId: 'j1', severity: 'warning', title: 'Asked for a key' }] }));
    calls.push({ path, method: init.method, body: init.body && JSON.parse(init.body), credentials: init.credentials });
    const [status, body] = answer();
    return new Response(JSON.stringify(body), { status });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function reported() {
  const m = (await loadForMount('components/AlertBanner.jsx', { stubs: { 'lucide-react': none } }))({ jobId: 'j1' });
  mounted.push(m);
  await flush();
  m.click(m.byLabel('Report this sovagent'));
  assert.match(m.text(), /Junction41 reads this report/);
  m.change(m.find((n) => n.type === 'input'), ' It asked for my key ');
  m.click(m.button('Submit'));
  await flush();
  return m;
}

test('a report is sent, and the page says so', async () => {
  const m = await reported();
  assert.deepEqual(calls, [{ path: '/v1/alerts/a1/report', method: 'POST', body: { reason: 'It asked for my key' }, credentials: 'include' }]);
  assert.match(m.text(), /Reported to Junction41/);
  assert.equal(m.find((n) => n.type === 'input'), undefined);
  assert.equal(m.find((n) => n.props?.['aria-label'] === 'Report this sovagent'), undefined, 'once is enough');
});

test('a report that is refused says why, and what was typed stays', async () => {
  answer = () => [429, { error: { code: 'REPORT_LIMIT', message: 'Maximum reports per job reached' } }];
  const m = await reported();
  assert.match(m.text(), /Maximum reports per job reached/);
  assert.doesNotMatch(m.text(), /Reported to/);
  assert.equal(m.find((n) => n.type === 'input').props.value, ' It asked for my key ');
  answer = () => { throw new TypeError('fetch failed'); };
  m.click(m.button('Submit'));
  await flush();
  assert.match(m.text(), /Your report wasn't sent\. Try again\./);
});
