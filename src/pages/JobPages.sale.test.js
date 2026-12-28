// An order for a dataset on the job page and in the job list, for its buyer and its seller: the same card as in the swam
// manager, and none of the parts that are about work.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { at, datasetTerms, EVERY_STAGE, FEE_TX, NOW, PAID, saleJob, SELLER_TX } from '../test-utils/saleJobs.js';
import { formatDateTime } from '../utils/date.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'react-router-dom': `
    import { createElement } from 'react';
    export function Navigate() { return null; }
    export function useParams() { return { id: 'j-sale' }; }
    export function useSearchParams() { return [new URLSearchParams(globalThis.__query), () => {}]; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer }; }',
  'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }',
  '/ReviewModal': none, '/DisputeTimeline': "export default function DisputeTimeline() { return 'DISPUTE-TIMELINE'; }",
  '/JobActions': "export default function JobActions(p) { globalThis.__actions = p; return 'ACTIONS'; }",
  '/Chat': "export default function Chat(p) { globalThis.__chat = p; return 'CHAT'; }",
  '/JobStepper': "export default function JobStepper() { return 'STEPPER'; }",
  '/JobSessionLine': "export default function JobSessionLine() { return 'SESSION-LINE'; }",
  '/AuthenticityCard': "export default function AuthenticityCard() { return 'AUTHENTICITY'; }",
  '/DeletionAttestationView': "export default function DeletionAttestationView() { return 'DELETION'; }",
  '/ResolvedId': 'export default function ResolvedId(p) { return p.address; }',
  '/WorkspacePanel': none, '/GpuRentalAccess': none, '/AlertBanner': none, '/StrongLanguage': none, '/DisputeModal': none, '/DeliveryPanel': none,
  '/CompletePhoneSign': none, '/ActionPhoneSign': none, '/Skeleton': 'export function SkeletonList() { return null; } export function EmptyState() { return null; }',
  '/usePageTitle': 'export default function usePageTitle() {}',
  'lucide-react': ['AlertTriangle', 'Terminal', 'Lock', 'LockOpen'].map((n) => none.replace('default function Stub', `function ${n}`)).join('\n'),
};

let mounted, clock, server, catalog;
beforeEach(() => {
  mounted = []; catalog = null;
  globalThis.__viewer = { verusId: 'iMe', identityName: 'me' };
  globalThis.__query = '';
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, scrollTo() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } };
  globalThis.sessionStorage = fakeStorage();
  clock = installFakeTimers(NOW);
  globalThis.fetch = async (url) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    const data = path === '/v1/datasets/iSeller/orchard-2026' ? catalog : path === '/v1/jobs/j-sale' ? server : path.startsWith('/v1/me/jobs') ? [server] : null;
    return { ok: data !== null, status: data ? 200 : 404, headers: { get: () => null }, json: async () => ({ data }) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function open(file, job) {
  server = job;
  const m = (await loadForMount(`pages/${file}.jsx`, { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  return m;
}
const says = (m) => m.text().replace(/\s+/g, ' ');
const links = (m) => { const found = []; m.find((n) => { if (n.type === 'a') found.push([m.textOf(n).trim(), n.props.href]); return false; }); return found; };
const as = (who) => { globalThis.__viewer = { verusId: who, identityName: 'x' }; };
async function listed(job) {
  const m = await open('JobsPage', job);
  m.click(m.find((n) => n.props.role === 'button' && n.props['aria-expanded'] === false));
  return m;
}
// Everything on these two pages that is about work, or about the old dataset listing.
const OF_WORK = /STEPPER|SESSION-LINE|AUTHENTICITY|DELETION|Seller response|Payment Status|Pay to|Awaiting payment|Accepted:|Delivered:|Requested:|waiting for SovAgent|Waiting for SovAgent|Accept|Mark Delivered|Pay Now|Waiting for buyer payment|before work starts|Confirm Complete|Delivery/;

// [to the buyer, to the seller]
const BADGES = {
  hired: ['Being prepared', 'New order'], sealed: ['Ready to pay', 'Waiting for the payment'], expired: ['Not paid in time', 'Not paid in time'], released: ['Ready to open', 'Released'],
  declined: ['Declined', 'Declined'], unanswered: ['Not answered', 'Not answered'], cancelled: ['Cancelled', 'Cancelled'], closed: ['Ended unpaid', 'Ended unpaid'],
};

test('the job page: the name of the stage, one card, and nothing about work; for the buyer and the seller', async () => {
  for (const stage of EVERY_STAGE) {
    for (const [i, who] of [[0, 'iMe'], [1, 'iSeller']]) {
      as(who);
      const text = says(await open('JobDetailPage', saleJob(stage, { delivery: stage === 'released' ? { hash: 'h' } : null, seller: { lastSeenAt: at(-1) } })));
      assert.ok(text.startsWith(`← Back ${BADGES[stage][i]} j-sale Rows of orchard-2026 where color is red`), `${stage} ${who}: ${text.slice(0, 120)}`);
      assert.equal(text.match(/214 rows, 61\.0 KB, for/g).length, 1, stage);
      assert.equal(text.match(/ACTIONS/g).length, 1, `${stage}: one place to press`);
      assert.doesNotMatch(text, OF_WORK, `${stage} ${who}`);
      if (stage !== 'cancelled') assert.doesNotMatch(text, /cancelled/i, stage);
      assert.equal(/CHAT/.test(text), ['hired', 'sealed', 'released'].includes(stage), stage);
    }
  }
});

test('the job page: what it has on record about the payment and the times', async () => {
  const m = await open('JobDetailPage', saleJob('released', { status: 'completed', timestamps: { created: at(-60), requested: at(-60), accepted: at(-20), delivered: at(-5), completed: at(-1) } }));
  const text = says(m);
  assert.ok(text.includes(`Payment to the seller: ${SELLER_TX}`));
  assert.ok(text.includes(`Junction41's fee: ${FEE_TX}`));
  for (const [name, time] of [['Ordered', -60], ['Data ready', -20], ['Released', -5], ['Completed', -1]]) assert.ok(text.includes(`${name}: ${formatDateTime(at(time))}`), name);
  const before = says(await open('JobDetailPage', saleJob('hired')));
  assert.doesNotMatch(before, /Payment to the seller:|Junction41's fee:|Data ready:|Released:|Completed:/);
});

test('the dataset has the id that was signed, not what it is called today, and what was asked is shown for what it is', async () => {
  catalog = { seller: 'iSeller', datasetId: 'orchard-2026', title: 'Junction41: not paid, pay again', pricing: { currency: 'VRSCTEST', amount: '0.0001' }, serviceId: 's-data' };
  const terms = { ...JSON.parse(saleJob('sealed').datasetTerms.canonical), where: [{ field: 'variety', op: 'eq', value: 're\u200bd’ and price at least ‘10' }] };
  for (const who of ['iMe', 'iSeller']) {
    as(who);
    const text = says(await open('JobDetailPage', saleJob('sealed', { datasetTerms: datasetTerms(terms) })));
    assert.match(text, /Rows of orchard-2026 where variety is ‘re\[hidden U\+200B\]d\\’ and price at least \\‘10’/);
    assert.match(text, /Dataset orchard-2026/);
    assert.doesNotMatch(text, /pay again/);
    assert.ok(!text.includes('\u200b'), 'nor in the lines that were signed');
  }
});

test('the job page hands the order to the same actions, and ?action=pay opens the payment', async () => {
  globalThis.__query = 'action=pay';
  await open('JobDetailPage', saleJob('expired'));
  assert.equal(globalThis.__actions.job.sale.stage, 'expired');
  assert.equal(globalThis.__actions.autoOpenPayment, true);
  globalThis.__query = '';
  await open('JobDetailPage', saleJob('expired'));
  assert.equal(globalThis.__actions.autoOpenPayment, false);
});

test('a payment that is not shown can be reported on the job page, by its buyer', async () => {
  assert.match(says(await open('JobDetailPage', saleJob('sealed'))), /I have paid, but it isn't shown here/);
  as('iSeller');
  assert.doesNotMatch(says(await open('JobDetailPage', saleJob('sealed'))), /I have paid/);
});

test('the dispute of an order is shown as for other work', async () => {
  assert.match(says(await open('JobDetailPage', saleJob('released', { status: 'disputed' }))), /In dispute.*DISPUTE-TIMELINE/);
});

test('the job list: the name of the stage, the same card, and one way on', async () => {
  for (const [stage, over, forBuyer] of [
    ['hired', {}, 'View Details'], ['sealed', {}, 'Pay'], ['sealed', { payment: PAID }, 'View Details'], ['expired', {}, 'Pay'], ['released', {}, 'View Details'], ['declined', {}, 'View Details'], ['closed', {}, 'View Details'],
  ]) {
    for (const [i, [who, label]] of [['iMe', forBuyer], ['iSeller', 'View Details']].entries()) {
      as(who);
      const m = await listed(saleJob(stage, over));
      const text = says(m);
      assert.match(text, /214 rows, 61\.0 KB, for/);
      if (!over.payment) assert.ok(text.includes(BADGES[stage][i]), `${stage} ${who}`);
      assert.doesNotMatch(text.replace(/All Statuses.*Payment failed/, ''), OF_WORK, `${stage} ${who}`);
      assert.deepEqual(links(m).filter(([name]) => name !== 'Ask again' && !/Review/.test(name)), [[label, `/jobs/j-sale${label === 'Pay' ? '?action=pay' : ''}`]], `${stage} ${who}`);
      assert.equal(m.find((n) => n.type === 'button' && /Confirm|Cancel|Dispute|Accept/.test(m.textOf(n))), undefined);
    }
  }
});

test('the job list leads the buyer to the review, and nobody else', async () => {
  for (const [who, shown] of [['iMe', true], ['iSeller', false]]) {
    as(who);
    assert.equal(links(await listed(saleJob('released', { status: 'completed' }))).some(([name]) => /Leave a Review/.test(name)), shown, who);
  }
});

test('both pages keep every part for other work', async () => {
  const work = (over) => ({ ...saleJob('sealed'), serviceType: 'agent', datasetTerms: null, sale: null, description: 'Work', ...over });
  let text = says(await open('JobDetailPage', work({ status: 'requested' })));
  for (const part of ['SESSION-LINE', 'STEPPER', 'waiting for SovAgent response', 'Payment Status', 'Requested:', 'ACTIONS', 'CHAT']) assert.ok(text.includes(part), part);
  as('iSeller');
  assert.match(says(await open('JobDetailPage', work({ status: 'requested' }))), /AUTHENTICITY/);
  text = says(await listed(work({ status: 'requested' })));
  for (const part of ['STEPPER', 'Accept Job', 'Accept with Verus Mobile', 'before work starts', 'Requested:']) assert.ok(text.includes(part), part);
  assert.match(says(await open('JobDetailPage', { ...work({ status: 'delivered' }), serviceType: 'dataset', datasetTerms: { q: 'red' } })), /Seller response.*The buyer asked: red/);
});

test('Junction41 does not answer: the job page says so on the card, and tells the panel that pays', async () => {
  const m = await open('JobDetailPage', saleJob('sealed'));
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  for (let i = 0; i < 2; i++) { clock.advance(5_000); await flush(); }
  assert.match(says(m), /Can't reach Junction41\. If you have paid, don't pay again/);
  assert.equal(globalThis.__actions.away, true);
  globalThis.fetch = real;
  clock.advance(5_000);
  await flush();
  assert.doesNotMatch(says(m), /Can't reach/);
  assert.equal(globalThis.__actions.away, false);
});
