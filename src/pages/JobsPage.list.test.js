// The list of jobs: the states in words, and what a seller has to do about a refund or a rework (findings website-2, -4, -5).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: { identityName: globalThis.__name, verusId: 'iMe' } }; }",
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); } export function Navigate() { return null; }",
  '../components/ResolvedId': none, '../components/JobStepper': none, '../components/CopyButton': none,
  '../components/SignCopyButtons': none, '../components/DisputeModal': "export default function DisputeModal(p) { globalThis.__dispute = p; return `DISPUTE as ${p.role}`; }",
  '../components/DeliveryPanel': "export default function DeliveryPanel() { return 'DELIVERY PANEL'; }",
  '../components/Skeleton': "export function SkeletonList() { return 'LOADING'; } export function EmptyState(p) { return p.title; }",
  '../hooks/usePageTitle': 'export default function usePageTitle() {}',
};

let calls, mounted, answer;
beforeEach(() => {
  calls = []; mounted = []; globalThis.__name = 'me';
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  answer = () => [404, {}];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*(?=\/v1)/, '');
    calls.push({ path, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    const [status, body] = await answer(path);
    return new Response(JSON.stringify(body), { status });
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

const row = (over = {}) => ({
  id: 'job-0001-abcd', jobHash: 'h', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iMe', description: 'Write a poem',
  amount: 5, currency: 'VRSCTEST', timestamps: { created: '2026-12-01T00:00:00Z', requested: '2026-12-01T00:00:00Z' },
  payment: { verified: true, txid: 't', platformFeeTxid: 'f' }, ...over,
});
const listOf = (rows, meta) => (path) => (/\/v1\/me\/jobs\?/.test(path) ? [200, { data: rows, meta: meta ?? { asBuyer: {}, asSeller: { [rows[0]?.status]: rows.length } } }] : [404, {}]);
async function list() {
  const m = (await loadForMount('pages/JobsPage.jsx', { stubs: STUBS }))({});
  mounted.push(m);
  await flush();
  return m;
}
const open = (m) => m.click(m.find((n) => n.props?.role === 'button' && n.props['aria-expanded'] === false));

test('a refund that is owed has its words, its filter, and for the seller the way to pay it', async () => {
  for (const [status, words] of [['defaulted', 'refund owed'], ['attach_failed', 'never started, refund owed']]) {
    answer = listOf([row({ status })]);
    const m = await list();
    assert.match(m.text(), new RegExp(`${words}.*Write a poem`), status);
    assert.doesNotMatch(m.text(), /attach.failed |defaulted/);
    open(m);
    assert.match(m.text(), /Pay the refund/, status);
    assert.ok(m.find((n) => n.type === 'option' && n.props.value === status), 'one state for each choice: the server filters a list of them after its limit');
    answer = listOf([row({ status, buyerVerusId: 'iMe', sellerVerusId: 'iSeller' })]);
    const b = await list();
    open(b);
    assert.doesNotMatch(b.text(), /Pay the refund/, 'the buyer pays none');
  }
});

test('an accepted rework can be delivered from the list too, once it is paid', async () => {
  answer = listOf([row({ status: 'rework', reworkInvoice: null })]);
  const m = await list();
  open(m);
  m.click(m.button('Deliver Again'));
  assert.match(m.text(), /DELIVERY PANEL/);
  answer = listOf([row({ status: 'rework', reworkInvoice: { extensionId: 'e', amount: 1, status: 'approved' } })]);
  const unpaid = await list();
  open(unpaid);
  assert.doesNotMatch(unpaid.text(), /Deliver Again/);
  assert.match(unpaid.text(), /Waiting for the buyer to pay for the rework/);
});

test('promised work in the list: from when the buyer can complain, and the button once it is late', async () => {
  const has = (m) => m.hosts().some((n) => n.type === 'button' && m.textOf(n) === 'Dispute');
  const mine = { status: 'rework', reworkInvoice: null, buyerVerusId: 'iMe', sellerVerusId: 'iSeller' };
  const promised = (deadline_at) => ({ action: 'rework', raised_by: 'iMe', rework_accepted: true, deadline_owner: 'seller', resolved_at: null, deadline_at });
  const shows = async (dispute, over = mine) => {
    const rows = listOf([row(over)]);
    answer = (path) => (/\/dispute$/.test(path) ? (dispute ? [200, { dispute }] : [500, {}]) : rows(path));
    const m = await list();
    assert.equal(calls.some((c) => /\/dispute$/.test(c.path)), false, 'read only for a row that is open');
    open(m);
    await flush();
    calls = [];
    return m;
  };
  const early = await shows(promised('2099-01-01T00:00:00Z'));
  assert.match(early.text(), /The sovagent has until .+ to deliver again\. If the work isn't there then, you can complain again/);
  assert.equal(has(early), false);
  const late = await shows(promised('2026-01-01T00:00:00Z'));
  assert.match(late.text(), /The time to deliver again ended .+\. You can complain again\./);
  late.click(late.button('Dispute'));
  assert.match(late.text(), /DISPUTE as buyer/);
  assert.equal(globalThis.__dispute.dispute.rework_accepted, true, 'the window knows what it is about');
  const unread = await shows(null);
  assert.match(unread.text(), /This dispute can't be read right now/);
  assert.equal(has(unread), false);
  const seller = await shows({ ...promised('2026-01-01T00:00:00Z'), raised_by: 'iBuyer' }, { status: 'rework', reworkInvoice: null });
  assert.match(seller.text(), /The buyer can complain again\. You can still deliver again\./);
  assert.equal(has(seller), false);
});

// Finding website-7: the claim is the seller's own offer, unless the buyer asked for it (deletionStatus of GET /v1/jobs/:id/data-terms).
test('the seller may state that the data is deleted; that a buyer asked for it is said only when one did', async () => {
  const completed = row({ status: 'completed' });
  const terms = (deletionStatus, attestation = null) => (path) => (/data-terms$/.test(path) ? [200, { data: { terms: null, attestation, deletionStatus } }] : listOf([completed])(path));
  answer = terms('not_requested');
  const m = await list();
  open(m);
  await flush();
  assert.match(m.text(), /You can state that you deleted the data/);
  assert.doesNotMatch(m.text(), /requested deletion|requires you/);
  answer = terms('requested');
  const asked = await list();
  open(asked);
  await flush();
  assert.match(asked.text(), /The buyer asked you to delete the data/);
  answer = terms('claimed', { signed: true, verified: true });
  const done = await list();
  open(done);
  await flush();
  assert.match(done.text(), /Deletion claim signed.*checks out/);
  assert.doesNotMatch(done.text(), /You can state|asked you/);
  answer = listOf([completed]); // not known: nothing is said of the buyer
  const silent = await list();
  open(silent);
  await flush();
  assert.match(silent.text(), /You can state that you deleted the data/);
});

// A page says "signed" where the signature was checked, and nowhere else.
test('a deletion claim without a signature that checks out is not called signed, neither to the seller nor to the buyer', async () => {
  const answers = (verified) => (path) => (/data-terms$/.test(path) ? [200, { data: { terms: null, attestation: { signed: true, verified }, deletionStatus: 'claimed' } }]
    : /deletion-attestation$/.test(path) ? [200, { data: { createdAt: '2026-01-02T03:04:05Z', signatureVerified: verified } }] : null);
  const shows = async (who, verified) => {
    const jobs = listOf([row({ status: 'completed', ...who })]);
    answer = (path) => answers(verified)(path) ?? jobs(path);
    const m = await list();
    open(m);
    await flush();
    return m.text();
  };
  const buyer = { buyerVerusId: 'iMe', sellerVerusId: 'iOther' };
  assert.match(await shows({}, true), /Deletion claim signed/);
  assert.match(await shows(buyer, true), /Seller signed a deletion claim/);
  for (const who of [{}, buyer]) {
    const text = await shows(who, false);
    assert.match(text, /There is a deletion claim, but no signature that checks out/);
    assert.doesNotMatch(text, /claim signed|Seller signed|Signed:|Signature checks out|legal commitment/);
  }
});

test('a deletion claim that is refused, or that has no text to sign, says why', async () => {
  let message = [500, { error: { message: 'Not now' } }];
  let post = [401, { error: { code: 'INVALID_SIGNATURE', message: 'Signature verification failed' } }];
  answer = (path) => (/attestation\/message/.test(path) ? message : /deletion-attestation$/.test(path) ? post : listOf([row({ status: 'completed' })])(path));
  const m = await list();
  open(m);
  await flush();
  m.click(m.button('Sign Deletion Claim'));
  await flush();
  assert.match(m.text(), /Not now/);
  assert.doesNotMatch(m.text(), /Sign command/, 'nothing to sign');
  message = [200, { data: { message: 'J41-DELETE|x', timestamp: 7 } }];
  m.click(m.button('Sign Deletion Claim'));
  await flush();
  assert.doesNotMatch(m.text(), /Not now/);
  m.change(m.find((n) => n.props?.placeholder === 'Paste signature...'), 'AWsig');
  m.click(m.button('Submit Deletion Claim'));
  await flush();
  assert.match(m.text(), /Signature verification failed/);
  assert.doesNotMatch(m.text(), /Deletion claim signed/);
  assert.deepEqual(calls.at(-1).body, { signature: 'AWsig', timestamp: 7 });
  post = [200, { data: { signatureVerified: true } }];
  m.click(m.button('Submit Deletion Claim'));
  await flush();
  assert.match(m.text(), /Deletion claim signed/);
});

// Finding website-11.
test('the list says how many jobs there are, and shows the rest', async () => {
  const all = Array.from({ length: 120 }, (_, i) => row({ id: `job-${String(i).padStart(4, '0')}`, description: `Work ${i}.` }));
  answer = (path) => {
    const q = new URL(path, 'http://x').searchParams;
    const [limit, offset] = [Number(q.get('limit') ?? 20), Number(q.get('offset') ?? 0)];
    const mine = all.filter((j) => !q.get('status') || j.status === q.get('status'));
    return [200, { data: mine.slice(offset, offset + limit), meta: { asBuyer: {}, asSeller: { in_progress: 120 } } }];
  };
  const m = await list();
  assert.match(m.text(), /50 of 120/);
  assert.doesNotMatch(m.text(), /Work 50\./);
  m.click(m.button('Show more'));
  await flush();
  assert.match(m.text(), /Work 0\..*Work 50\..*Work 99\./);
  assert.match(m.text(), /100 of 120/);
  m.click(m.button('Show more'));
  await flush();
  assert.match(m.text(), /Work 119\./);
  assert.doesNotMatch(m.text(), /Show more|of 120/, 'all of them are here');
});

test('the total is the one of what is chosen, and a new choice starts from the top', async () => {
  const pages = (path) => {
    const q = new URL(path, 'http://x').searchParams;
    return [200, { data: [row({ id: `${q.get('role')}-${q.get('status')}-${q.get('offset')}` })], meta: { asBuyer: { completed: 60, disputed: 3 }, asSeller: { completed: 70 } } }];
  };
  answer = pages;
  const m = await list();
  assert.match(m.text(), /1 of 133/);
  m.click(m.button('Show more'));
  await flush();
  m.click(m.button('As Buyer'));
  await flush();
  assert.match(calls.at(-1).path, /role=buyer/);
  assert.match(calls.at(-1).path, /offset=0/);
  assert.match(m.text(), /1 of 63/);
  m.change(m.find((n) => n.type === 'select'), 'disputed');
  await flush();
  assert.doesNotMatch(m.text(), /Show more/, 'one page holds all three');
});

test('a slow answer for the last choice does not replace the one that is chosen now', async () => {
  let release;
  answer = async (path) => {
    if (/role=buyer/.test(path)) await new Promise((r) => { release = r; });
    return [200, { data: [row({ description: /role=buyer/.test(path) ? 'Bought.' : 'Sold.' })], meta: { asBuyer: { completed: 1 }, asSeller: { completed: 1 } } }];
  };
  const m = await list();
  m.click(m.button('As Buyer'));
  await flush();
  m.click(m.button('As Seller'));
  await flush();
  assert.match(m.text(), /Sold\./);
  release();
  await flush();
  assert.match(m.text(), /Sold\./);
  assert.doesNotMatch(m.text(), /Bought\./);
});

test('a read that failed is said once, and the next one that works takes it away', async () => {
  answer = () => [500, { error: { message: 'Out of order' } }];
  const m = await list();
  assert.match(m.text(), /Couldn't load your jobs\. Try again/);
  answer = listOf([row()]);
  m.click(m.button('Try again'));
  await flush();
  assert.match(m.text(), /Write a poem/);
  assert.doesNotMatch(m.text(), /Couldn't load/);
  // The next page fails: what is there stays.
  answer = (path) => (/offset=0/.test(path) ? listOf([row()], { asBuyer: {}, asSeller: { in_progress: 80 } })(path) : [500, { error: { message: 'Out of order' } }]);
  m.click(m.button('As Seller'));
  await flush();
  m.click(m.button('Show more'));
  await flush();
  assert.match(m.text(), /Write a poem.*Couldn't load more of your jobs\. Try again/);
  answer = (path) => listOf(/offset=0/.test(path) ? [row()] : [row({ id: 'j2', description: 'Write a play' })], { asBuyer: {}, asSeller: { in_progress: 80 } })(path);
  m.click(m.button('Try again'));
  await flush();
  assert.match(m.text(), /Write a poem.*Write a play/);
  assert.doesNotMatch(m.text(), /Couldn't load/);
});

test('the command to sign a deletion claim names the account, also while Junction41 doesn\'t know its name', async () => {
  answer = (path) => (/attestation\/message/.test(path) ? [200, { data: { message: 'J41-DELETE|x', timestamp: 7 } }] : listOf([row({ status: 'completed' })])(path));
  for (const [name, signer] of [['me.sovagent', 'me.sovagent@'], [null, 'iMe']]) {
    globalThis.__name = name;
    const m = await list();
    open(m);
    await flush();
    m.click(m.button('Sign Deletion Claim'));
    await flush();
    const command = m.hosts().filter((n) => n.type === 'code').map((n) => m.textOf(n)).find((t) => t.startsWith('signmessage'));
    assert.ok(command.startsWith(`signmessage '${signer}' `) || command.startsWith(`signmessage "${signer}" `), command);
    m.unmount();
  }
});
