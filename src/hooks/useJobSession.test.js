// One job's data, shared by the job page and the swarm manager. The job page's own tests (JobDetailPage.fetch and
// .review) cover what moved here unchanged; these cover `active` and `initialJob`, which only the swarm manager uses.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';

const PROBE = `
  import { useJobSession } from './hooks/useJobSession';
  export default function Probe({ active, initialJob = null }) {
    const s = useJobSession('j1', { user: { verusId: 'iBuyer' }, active, initialJob });
    globalThis.__session = s;
    return 'status=' + (s.job ? s.job.status : 'none') + ' loading=' + s.loading + ' pay=' + s.autoOpenPayment + ' review=' + s.reviewWindow.shown;
  }`;
const STUBS = { 'utils/api': 'export function apiFetch(url) { return globalThis.__api(url); }' };

const job = (over = {}) => ({ id: 'j1', jobHash: 'h1', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', amount: 1, currency: 'VRSC', payment: {}, timestamps: {}, ...over });
const paid = { txid: 't', platformFeeTxid: 'f', verified: true };

let urls, clock, server, mounted;
beforeEach(() => {
  urls = [];
  mounted = [];
  server = job();
  clock = installFakeTimers(Date.parse('2026-12-15T10:00:00Z'));
  globalThis.__api = async (url) => {
    urls.push(url);
    if (url === '/v1/jobs/j1') return { ok: true, status: 200, json: async () => ({ data: server }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const jobCalls = () => urls.filter((u) => u === '/v1/jobs/j1').length;
async function open(props) {
  const m = (await loadForMount(null, { source: PROBE, stubs: STUBS }))(props);
  mounted.push(m);
  await flush();
  return m;
}

test('in the background with a job already in hand: it shows that job, asks for nothing and runs no timer', async () => {
  for (const over of [{ status: 'delivered' }, { status: 'accepted' }, { status: 'completed', serviceType: 'dataset' }]) {
    const m = await open({ active: false, initialJob: job(over) });
    assert.match(m.text(), new RegExp(`status=${over.status} loading=false`));
    assert.deepEqual(urls, []);
    assert.deepEqual(clock.active(), []);
  }
});

test('coming to the front fetches once, then every 5 s while the job waits on someone', async () => {
  for (const status of ['requested', 'accepted', 'delivered', 'rework']) {
    server = job({ status, payment: paid });
    const m = await open({ active: false, initialJob: server });
    urls = [];
    m.rerender({ active: true, initialJob: server });
    await flush();
    assert.equal(jobCalls(), 1, status);
    assert.deepEqual(clock.active(), [{ ms: 5000 }], status);
    clock.advance(5000);
    await flush();
    assert.equal(jobCalls(), 2, status);
    m.rerender({ active: false, initialJob: server });
    assert.deepEqual(clock.active(), [], `${status}: the timer stops in the background`);
    m.unmount();
  }
});

test('a job that waits on nobody is fetched once and not polled', async () => {
  await open({ active: true, initialJob: job() });
  assert.equal(jobCalls(), 1);
  assert.deepEqual(clock.active(), []);
});

test('in the background an unpaid accepted job does not open its payment; at the front it does', async () => {
  server = job({ status: 'accepted' });
  const m = await open({ active: false, initialJob: server });
  assert.match(m.text(), /pay=false/);
  m.rerender({ active: true, initialJob: server });
  await flush();
  assert.match(m.text(), /pay=true/);
});

test('the payment opens on the job as it is now, never on an old copy that was still unpaid', async () => {
  server = job({ status: 'accepted', payment: { txid: 't', platformFeeTxid: 'f' } });
  const seen = [];
  const m = await open({ active: false, initialJob: job({ status: 'accepted' }) });
  m.rerender({ active: true, initialJob: job({ status: 'accepted' }) });
  seen.push(m.text());
  await flush();
  seen.push(m.text());
  for (const t of seen) assert.match(t, /pay=false/);
});

test('coming back to an accepted job whose payment was closed does not open it again', async () => {
  server = job({ status: 'accepted' });
  const m = await open({ active: true, initialJob: server });
  assert.match(m.text(), /pay=true/);
  m.act(() => globalThis.__session.paymentOpened());
  assert.match(m.text(), /pay=false/);
  m.rerender({ active: false, initialJob: server });
  m.rerender({ active: true, initialJob: server });
  await flush();
  assert.match(m.text(), /pay=false/);
});

test('a paid, finished job opens the review window at the front only', async () => {
  server = job({ status: 'completed', payment: paid });
  const m = await open({ active: false, initialJob: job({ payment: paid }) });
  await globalThis.__session.refresh();
  await flush();
  assert.match(m.text(), /status=completed .*review=false/);
  m.rerender({ active: true, initialJob: job({ payment: paid }) });
  await flush();
  assert.match(m.text(), /review=true/);
});

test('refresh in the background asks for the job once', async () => {
  server = job({ status: 'delivered' });
  const m = await open({ active: false, initialJob: job() });
  await globalThis.__session.refresh();
  await flush();
  assert.equal(jobCalls(), 1);
  assert.match(m.text(), /status=delivered/);
  assert.deepEqual(clock.active(), []);
});
