// 90 days after a job ended Junction41 removes what was written in it (the backend's worker/text-retention.ts). The job page,
// the job list, the dispute and the swam manager say so in place of the text and the conversation, and still show the job.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';
import { loadForRender } from '../test-utils/renderStatic.js';
import { datasetTerms, NOW, saleJob } from '../test-utils/saleJobs.js';
import { flush as settle } from '../test-utils/swamRig.js';
import { hireWords } from '../utils/datasetAnswer.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Navigate() { return null; }
    export function useParams() { return { id: 'j1' }; }
    export function useSearchParams() { return [new URLSearchParams(), () => {}]; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': 'export function useAuth() { return { user: { verusId: \'iMe\', identityName: \'me\' } }; }',
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  '/ReviewModal': none, '/JobActions': none, '/JobStepper': none, '/JobSessionLine': none, '/AuthenticityCard': none, '/DeletionAttestationView': none,
  '/Chat': "export default function Chat() { return 'CHAT'; }",
  '/ResolvedId': 'export default function ResolvedId(p) { return p.address; }',
  '/WorkspacePanel': none, '/GpuRentalAccess': none, '/AlertBanner': none, '/StrongLanguage': none, '/DisputeModal': none, '/DeliveryPanel': none,
  '/CompletePhoneSign': none, '/ActionPhoneSign': none, '/Skeleton': 'export function SkeletonList() { return null; } export function EmptyState() { return null; }',
  '/usePageTitle': 'export default function usePageTitle() {}',
  'lucide-react': ['Terminal', 'AlertTriangle', 'MessageSquare', 'RefreshCw', 'DollarSign', 'X', 'CheckCircle', 'Clock', 'Lock', 'LockOpen'].map((n) => `export function ${n}() { return null; }`).join(' '),
};
const GONE = 'Removed 90 days after the job ended';
const REMOVED = { description: '', textsRemovedAt: '2026-12-01T00:00:00Z' };
const work = (over = {}) => ({
  id: 'j1', jobHash: 'hash1', status: 'completed', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', description: 'Write my speech', textsRemovedAt: null, amount: 5, currency: 'VRSC',
  timestamps: { created: '2026-08-01T00:00:00Z', requested: '2026-08-01T00:00:00Z' }, signatures: {}, payment: { txid: 'tx-of-the-payment', verified: true }, ...over,
});

let mounted, clock, server, dispute;
beforeEach(() => {
  mounted = []; dispute = null;
  clock = installFakeTimers(NOW);
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.fetch = async (url) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    const body = path === '/v1/jobs/j1' ? { data: server } : path.startsWith('/v1/me/jobs') ? { data: [server] } : /dispute/.test(path) && dispute ? { dispute } : null;
    return { ok: body !== null, status: body ? 200 : 404, headers: { get: () => null }, json: async () => body ?? { data: null } };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });
async function open(file, job, props = {}) {
  server = job;
  const m = (await loadForMount(file, { stubs: STUBS }))(props);
  mounted.push(m);
  await settle();
  return m.text().replace(/\s+/g, ' ');
}
const times = (text) => text.split(GONE).length - 1;

test('the job page says it in place of the text and of the conversation, and keeps the rest', async () => {
  const before = await open('pages/JobDetailPage.jsx', work());
  assert.match(before, /Write my speech.*CHAT/);
  assert.equal(times(before), 0);
  const text = await open('pages/JobDetailPage.jsx', work(REMOVED));
  assert.equal(times(text), 2, text);
  assert.match(text, /Conversation Removed 90 days after the job ended/);
  assert.doesNotMatch(text, /CHAT/);
  assert.match(text, /tx-of-the-paymen/);
});

test('so does the job list', async () => {
  assert.equal(times(await open('pages/JobsPage.jsx', work())), 0);
  assert.equal(times(await open('pages/JobsPage.jsx', work(REMOVED))), 1);
});

test('an order of a dataset does not say that every row was bought once its question is gone', async () => {
  const terms = { ...datasetTerms(JSON.parse(saleJob('released').datasetTerms.canonical)), where: [], canonical: '' };
  assert.equal(hireWords(saleJob('released', { ...REMOVED, datasetTerms: terms })), GONE);
  const old = await open('pages/JobDetailPage.jsx', work({ ...REMOVED, serviceType: 'dataset', datasetTerms: { v: 1, canonical: '', hash: 'h' } }));
  assert.match(old, /You asked: Removed 90 days after the job ended/);
});

test('and a dispute, for its reason', async () => {
  dispute = { id: 'd1', action: 'rejected', reason: '', response: '', raised_by: 'iMe', created_at: '2026-08-02T00:00:00Z', resolved_at: '2026-08-03T00:00:00Z' };
  assert.equal(times(await open('components/DisputeTimeline.jsx', null, { jobId: 'j1', job: work(REMOVED) })), 1);
  assert.equal(times(await open('components/DisputeTimeline.jsx', null, { jobId: 'j1', job: work() })), 0);
});

test('and so does the window of a dispute, for its reason and its answer', async () => {
  const shown = (over, job) => loadForRender('components/DisputeModal.jsx', { stubs: STUBS }).then((render) => render({ job, role: 'buyer', onClose() {}, onAction() {},
    dispute: { id: 'd1', reason: '', response: '', raised_by: 'iMe', dispute_cycle: 1, resolved_at: '2026-08-03T00:00:00Z', ...over } }));
  for (const over of [{ action: 'rejected' }, { action: 'refund', refund_percent: 100 }, { action: 'rework', rework_accepted: false }, { action: 'rework', rework_accepted: true }]) {
    const text = await shown(over, work({ ...REMOVED, status: 'resolved' }));
    assert.equal(times(text), 2, `${JSON.stringify(over)} ${text}`);
    assert.doesNotMatch(text, /No response provided|No details provided/);
  }
  assert.equal(times(await shown({ action: 'pending', raised_by: 'iMe' }, work({ ...REMOVED, status: 'resolved' }))), 1);
  // There never was an answer.
  assert.match(await shown({ action: 'rejected', response: null }, work(REMOVED)), /No response provided/);
  assert.equal(times(await shown({ action: 'rejected', reason: 'Broken', response: 'It works' }, work())), 0);
});
