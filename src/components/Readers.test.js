// Who can read what one writes or uploads: the line with its lock, what a press says, and that it stands at each place where one does.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { loadForRender } from '../test-utils/renderStatic.js';

const sealed = (toBuyer, toSeller) => ({ id: 'j', buyerVerusId: 'iB', sellerVerusId: 'iS', status: 'in_progress', jobHash: 'a1'.repeat(32), sealed: { v: 2, accepted: true, sovguard: { toBuyer, toSeller } } });
const plain = { id: 'j', buyerVerusId: 'iB', sellerVerusId: 'iS', status: 'in_progress', jobHash: 'a1'.repeat(32), payment: {} };
const words = (html) => html.replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replace(/\s+/g, ' ').trim();
const summary = (html) => words(html.match(/<summary>.*?<\/summary>/)?.[0] ?? '');
/** The lock that is drawn, by the name that lucide gives it. */
const drawn = (html) => html.match(/lucide-lock(-[a-z]+)*/)?.[0];

test('the lock that is drawn is closed only where no server of Junction41 can read it, and there is none where nobody can say', async () => {
  const hire = await loadForRender('components/Readers.jsx', { exportName: 'HireReaders' });
  const of = (job) => { const html = hire({ job }); return [html.match(/data-lock="(\w+)"/)?.[1], drawn(html), summary(html)]; };
  assert.deepEqual(of(sealed(null, null)), ['closed', 'lucide-lock', 'No server of Junction41 can read this hire']);
  for (const [job, line] of [[plain, 'Junction41 can read this hire'], [sealed('j41', null), "Junction41's SovGuard reads what comes in to the buyer"], [{ ...plain, serviceType: 'gpu-rental' }, 'Junction41 can read this hire, and has the login to the computer']]) {
    assert.deepEqual(of(job), ['open', 'lucide-lock-open', line]);
  }
  for (const job of [{}, sealed('x', null)]) assert.deepEqual(of(job), [undefined, undefined, "This page can't say who can read this hire"]);
});

test('one press says the rest: who else can read it, how long it stays, and where all of it stands', async () => {
  const html = (await loadForRender('components/Readers.jsx', { exportName: 'HireReaders' }))({ job: plain });
  assert.match(words(html), /^Junction41 can read this hire Junction41 stores .*it has the key, so it can read them.*Who else can read it: The other side of the hire.*90 days after the hire is over.*What Junction41 can see, all of it$/);
  assert.match(html, /<a href="https:\/\/docs\.junction41\.io\/sealed-hires\/what-junction41-can-see" target="_blank" rel="noopener noreferrer">/);
  assert.doesNotMatch(html, /<details[^>]* open/);
  // What stands there without a press is there for data alone.
  const data = (await loadForRender('components/Readers.jsx'))({ kind: 'data' });
  assert.match(words(data.split('</details>')[1]), /^Junction41 reads the question and the messages, and in a dispute the data too/);
});

test('before a hire: this website seals none, and says how one gets one where there is one', async () => {
  const order = await loadForRender('components/Readers.jsx', { exportName: 'OrderReaders' });
  const at = (serviceType) => words(order({ serviceType }));
  assert.match(at('agent'), /^Junction41 can read this hire .*made on this website is never sealed\. For a hire that Junction41 can't read, order with a dispatcher/);
  for (const [type, line] of [['gpu-rental', 'and has the login to the computer'], ['api-endpoint', "not your calls to the seller's own address"], ['dataset', 'Junction41 can read this hire']]) {
    assert.ok(at(type).includes(line), type);
    assert.match(at(type), /made on this website is never sealed\. (?!For a hire)/, type);
  }
});

test('the words of a review: public, or for the seller and Junction41, never "only the seller"', async () => {
  const review = await loadForRender('components/Readers.jsx', { exportName: 'ReviewReaders' });
  const shielded = { payment: { kind: 'shielded' } };
  const line = (job, isPublic) => summary(review({ job, isPublic }));
  const everybody = "Everybody can read this review, Junction41's server too";
  assert.equal(line(plain, false), everybody); // there is no choice, so it stays public
  assert.equal(line({ ...plain, ...shielded }, true), everybody);
  assert.equal(line({ ...plain, ...shielded }, false), 'The seller and Junction41 can read these words');
  assert.equal(line(sealed(null, null), false), everybody);
  assert.equal(review({ job: { ...sealed(null, null), ...shielded }, isPublic: false }), ''); // stars alone
});

// ── Each place where one writes or uploads ────────────────────────────────
const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { verusId: 'iS', identityName: 'seller' } }; }",
  '/Toast': 'export function useToast() { return () => {}; }',
  'react-qr-code': none, 'react-router-dom': 'export function Link() { return null; } export function useNavigate() { return () => {}; }',
  '/ActionPhoneSign': none, '/AuthenticityRulesLine': none, '/ExperimentalDeeplinksNote': none,
};
const chat = { jobId: 'j', jobStatus: 'in_progress', connected: true, send() {}, notifyTyping() {} };
let mounted, before;
beforeEach(() => {
  mounted = [];
  before = { fetch: globalThis.fetch, document: globalThis.document, window: globalThis.window };
  globalThis.fetch = async () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) });
  globalThis.document = { body: { style: {} }, addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); Object.assign(globalThis, before); });

for (const [place, props, readers, writes, opens] of [
  ['components/chat/ChatComposer.jsx', { job: plain, user: { verusId: 'iB' }, chat, draft: '', onDraft() {} }, 'Junction41 can read this hire', 'input'],
  ['components/DeliveryPanel.jsx', { job: plain, isSeller: true }, 'Junction41 can read this hire', 'textarea'],
  ['components/PostBountyModal.jsx', { isOpen: true, onClose() {} }, "Everybody can read this bounty, Junction41's server too", 'textarea'],
  ['components/ReviewModal.jsx', { job: { ...plain, status: 'completed' }, onClose() {} }, "Everybody can read this review, Junction41's server too", 'textarea'],
  ['components/ProfileSetupForm.jsx', { onDone() {} }, "Everybody can read this, Junction41's server too", 'textarea'],
  ['pages/RegisterAgentPage.jsx', {}, "Everybody can read this, Junction41's server too", 'textarea'],
  ['pages/MyServicesPage.jsx', {}, "Everybody can read this, Junction41's server too", 'textarea', 'Add Service'],
  ['components/ApiAccessRequest.jsx', {}, "Junction41 can read what goes through it, but not your calls to the seller's own address", 'input'],
]) {
  test(`${place} says it beside what one writes`, async () => {
    const m = (await loadForMount(place, { stubs: STUBS }))(props);
    mounted.push(m);
    if (opens) await new Promise((r) => setTimeout(r, 20));
    if (opens) m.click(m.hosts().find((n) => n.type === 'button' && m.textOf(n).includes(opens)));
    const lines = m.hosts().filter((n) => n.type === 'summary').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
    assert.equal(lines.filter((line) => line === readers).length, 1, lines.join(' | '));
    assert.ok(m.hosts().some((n) => n.type === writes));
  });
}

test("a model on a seller's page says what Junction41 can read of its use", async () => {
  const html = (await loadForRender('components/ApiEndpointPanel.jsx'))({ service: { id: 's', price: 1, currency: 'VRSCTEST', modelPricing: [] }, sellerVerusId: 'iS' });
  assert.match(summary(html), /not your calls to the seller's own address/);
});
