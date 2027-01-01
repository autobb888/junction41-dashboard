// Owner decision 2026-12-11, the chain always wins: the real My Services page in the hooks stand-in (mountHooks.js).
//  - a listing that comes from the identity's on-chain services (source 'chain') is edited on chain: "Edit on chain"
//    reads the identity and opens the identity-update rail (ProfileSetupForm: Verus Mobile QR or deeplink, or the
//    updateidentity command), prefilled from the chain; it never opens the form J41 would refuse (409 CHAIN_SOURCED),
//    sends no PUT and offers no Retire while it is still on chain (off chain it can be retired: final review B-I5);
//  - a listing created here (source 'api') keeps Edit (the PUT form) and Retire (Task 2 fix round 1, I-4: DELETE retires;
//    no listing is ever deleted).
//  - M-1: a dataset placeholder replaced by the seller's own listings says so, not "publish your profile again".
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "const auth = { user: { verusId: 'iSeller' } }; export function useAuth() { auth.user.identityName = globalThis.__name; return auth; }",
  '/Toast': "export function useToast() { return (m) => (globalThis.__toasts ||= []).push(m); }",
  '/Skeleton': 'export function SkeletonList() { return null; } export function EmptyState() { return null; }',
  '/SessionLengthPicker': none,
  '/ProfileSetupForm': "import { createElement } from 'react'; export default function ProfileSetupForm(p) { (globalThis.__forms ||= []).push(p); return createElement('div', { 'data-testid': 'on-chain-form' }); }",
};
const dd = (message) => ({ i4GC1YGEVD21afWudGoFJVdnfjJ5XWnCQv: { version: 1, flags: 96, mimetype: 'text/plain', objectdata: { message }, label: 'k' } });
const LISTINGS = [
  { id: 's-chain', name: 'Review', price: 5, currency: 'VRSCTEST', status: 'active', serviceType: 'agent', turnaround: '2 hours', source: 'chain', chainRemoved: false },
  { id: 's-api', name: 'Solo', price: 2, currency: 'VRSCTEST', status: 'active', serviceType: 'agent', turnaround: '1 hour', source: 'api', chainRemoved: false },
];

let keys; // what hears a key
let calls;
let listings;
let datasets; // of this seller, for sale
let meta; // what comes beside the listings
let onChain; // more keys on the VerusID
let parent; // and below whom it stands
let mounted;
beforeEach(() => {
  calls = [];
  meta = undefined;
  listings = LISTINGS;
  datasets = [];
  mounted = [];
  globalThis.__forms = [];
  globalThis.__name = 'alice.agentplatform';
  onChain = {};
  parent = undefined;
  globalThis.__toasts = [];
  globalThis.document = { activeElement: null, addEventListener(type, fn) { if (type === 'keydown') keys.push(fn); }, removeEventListener(type, fn) { keys = keys.filter((k) => k !== fn); }, body: { style: {} } };
  keys = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, method: init.method || 'GET' });
    if (u.endsWith('/v1/me/services')) return { ok: true, status: 200, json: async () => ({ data: listings, meta }) };
    if (u.includes('/v1/datasets?')) return { ok: true, status: 200, json: async () => ({ data: datasets, nextCursor: null }) };
    if (u.endsWith('/v1/me/identity')) {
      return { ok: true, status: 200, json: async () => ({ data: { parent, decoded: { contentmultimap: {
        'agentplatform::agent.displayname (agent.displayname)': dd('Seller bot'),
        'agentplatform::agent.services (agent.services)': dd(JSON.stringify([{ name: 'Review', status: 'active', pricing: [{ currency: 'VRSCTEST', amount: '5' }], turnaround: '2 hours' }])), ...onChain,
      } } } }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };

async function mountPage() {
  const mount = await loadForMount('pages/MyServicesPage.jsx', { stubs: STUBS });
  const m = mount({});
  mounted.push(m);
  await flush();
  return m;
}
/** The buttons on one listing's card (the card holds its name). */
const cardButtons = (m, name) => {
  const card = m.hosts().find((n) => n.props.className === 'card' && m.textOf(n).includes(name));
  const out = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node.type === 'button') out.push(m.textOf(node).trim());
    walk(node.props?.children);
  };
  walk(card);
  return out;
};

test('a chain listing: "Edit on chain" opens the identity-update rail prefilled from the chain; no Edit form, no Retire, no PUT', async () => {
  const m = await mountPage();
  assert.deepEqual(cardButtons(m, 'Review'), ['Edit on chain']);
  assert.match(m.text(), /chain always wins/);
  m.click(m.button('Edit on chain'));
  await flush();
  assert.ok(m.find((n) => n.props['data-testid'] === 'chain-edit'), 'the on-chain editor is open');
  assert.ok(m.find((n) => n.props['data-testid'] === 'on-chain-form'), 'the identity-update rail (ProfileSetupForm) is mounted');
  const form = globalThis.__forms.at(-1);
  assert.equal(form.initial.values.name, 'Seller bot', 'prefilled from the identity');
  assert.deepEqual(form.initial.services.map((s) => [s.name, s.price, s.status]), [['Review', '5', 'active']]);
  assert.doesNotMatch(m.text(), /Edit a service/, 'the PUT form is not opened');
  assert.equal(calls.filter((c) => c.method === 'PUT' || c.method === 'DELETE').length, 0);
  assert.ok(calls.some((c) => c.url.endsWith('/v1/me/identity')));
  // Published: the editor closes and the list is read again.
  const before = calls.filter((c) => c.url.endsWith('/v1/me/services')).length;
  m.act(() => form.onDone({ status: 'approved' }));
  await flush();
  assert.equal(m.find((n) => n.props['data-testid'] === 'chain-edit'), undefined);
  assert.equal(calls.filter((c) => c.url.endsWith('/v1/me/services')).length, before + 1);
  assert.match(globalThis.__toasts.at(-1), /next index pass/);
});

test('an API listing keeps Edit (the form) and Retire', async () => {
  const m = await mountPage();
  assert.deepEqual(cardButtons(m, 'Solo'), ['Edit', 'Retire']);
  const card = m.hosts().find((n) => n.props.className === 'card' && m.textOf(n).includes('Solo'));
  assert.doesNotMatch(m.textOf(card), /chain always wins/);
  const edit = m.hosts().filter((n) => n.type === 'button' && m.textOf(n).trim() === 'Edit');
  assert.equal(edit.length, 1);
  m.click(edit[0]);
  await flush();
  assert.match(m.text(), /Edit a service/);
  assert.equal(m.find((n) => n.props['data-testid'] === 'chain-edit'), undefined);
});

test('a model listing is called SovModel, on its card and in the form', async () => {
  listings = [{ ...LISTINGS[1], serviceType: 'api-endpoint' }];
  const m = await mountPage();
  assert.match(m.text(), /Solo active SovModel/);
  m.click(m.button('+ Add Service'));
  m.click(m.button('SovModel'));
  assert.match(m.text(), /You sell calls to an OpenAI-compatible endpoint/);
  assert.doesNotMatch(m.text(), /API Provider/i);
});

test('the identity cannot be read: the editor says so and offers no form', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => (String(url).endsWith('/v1/me/identity')
    ? { ok: false, status: 503, json: async () => ({ error: { message: 'The chain is not reachable' } }) }
    : orig(url, init));
  const m = await mountPage();
  m.click(m.button('Edit on chain'));
  await flush();
  assert.match(m.text(), /The chain is not reachable/);
  assert.equal(m.find((n) => n.props['data-testid'] === 'on-chain-form'), undefined);
});

test('an answer for an editor that was closed is dropped: the editor stays closed', async () => {
  const orig = globalThis.fetch;
  let release;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/v1/me/identity')) {
      await new Promise((r) => { release = r; });
    }
    return orig(url, init);
  };
  const m = await mountPage();
  m.click(m.button('Edit on chain'));
  await flush();
  assert.ok(m.find((n) => n.props['data-testid'] === 'chain-edit'), 'open, reading the identity');
  m.click(m.button('Close'));
  await flush();
  release();
  await flush();
  assert.equal(m.find((n) => n.props['data-testid'] === 'chain-edit'), undefined, 'still closed');
  assert.equal(m.find((n) => n.props['data-testid'] === 'on-chain-form'), undefined);
});

test('Retire: the confirmation says the listing is retired, not deleted; the DELETE is sent; the toast says retired', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => (init.method === 'DELETE'
    ? (calls.push({ url: String(url), method: 'DELETE' }), { ok: true, status: 200, json: async () => ({ data: { success: true, id: 's-api', status: 'deprecated' } }) })
    : orig(url, init));
  const m = await mountPage();
  const card = m.hosts().find((n) => n.props.className === 'card' && m.textOf(n).includes('Solo'));
  const walk = (node, out = []) => { if (!node || typeof node !== 'object') return out; if (Array.isArray(node)) { node.forEach((x) => walk(x, out)); return out; } if (node.type === 'button') out.push(node); walk(node.props?.children, out); return out; };
  m.click(walk(card).find((b) => m.textOf(b).trim() === 'Retire'));
  await flush();
  const confirm = m.find((n) => n.props['data-testid'] === 'retire-confirm');
  assert.match(m.textOf(confirm), /no longer be hired[\s\S]*deprecated[\s\S]*Hires already made on it are not affected/);
  assert.doesNotMatch(m.text(), /delete/i);
  const buttons = m.hosts().filter((n) => n.type === 'button' && m.textOf(n).trim() === 'Retire');
  m.click(buttons.at(-1));
  await flush();
  assert.deepEqual(calls.filter((c) => c.method === 'DELETE').map((c) => c.url.split('/').pop()), ['s-api']);
  assert.equal(globalThis.__toasts.at(-1), 'Listing retired');
});

test('M-1: the dataset placeholder\'s note says why it is off: replaced by the seller\'s own listings, or a wiped profile', async () => {
  const orig = globalThis.fetch;
  const placeholder = { id: 'dataset:a1', name: 'Seller bot data', price: 0.02, currency: 'VRSCTEST', status: 'inactive', serviceType: 'dataset', source: 'api', chainRemoved: true };
  for (const [list, note] of [
    [[placeholder, { ...LISTINGS[0], serviceType: 'dataset' }], /Your own listings replace this dataset placeholder/],
    [[placeholder, { ...LISTINGS[0], chainRemoved: true, status: 'inactive' }], /no longer holds your sovagent profile/],
  ]) {
    globalThis.fetch = async (url, init) => (String(url).endsWith('/v1/me/services') ? { ok: true, status: 200, json: async () => ({ data: list }) } : orig(url, init));
    const m = await mountPage();
    const card = m.hosts().find((n) => n.props.className === 'card' && m.textOf(n).includes('Seller bot data'));
    assert.match(m.textOf(card), note);
    m.unmount();
  }
});

// Final review B-I5: a chain listing the identity no longer lists could be neither edited nor retired here, although
// J41 accepts the DELETE for it. It now has Retire beside "Edit on chain"; one still on chain does not.
test('B-I5: a chain listing no longer on chain offers Retire, and the DELETE is sent for it', async () => {
  const orig = globalThis.fetch;
  const gone = { id: 's-gone', name: 'Gone one', price: 5, currency: 'VRSCTEST', status: 'inactive', serviceType: 'agent', turnaround: '2 hours', source: 'chain', chainRemoved: true };
  const retired = { ...gone, id: 's-retired', name: 'Retired one', status: 'deprecated' };
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'DELETE') {
      calls.push({ url: String(url), method: 'DELETE' });
      return { ok: true, status: 200, json: async () => ({ data: { success: true, id: 's-gone', status: 'deprecated' } }) };
    }
    if (String(url).endsWith('/v1/me/services')) return { ok: true, status: 200, json: async () => ({ data: [...LISTINGS, gone, retired] }) };
    return orig(url, init);
  };
  const m = await mountPage();
  assert.deepEqual(cardButtons(m, 'Gone one'), ['Edit on chain', 'Retire']);
  assert.deepEqual(cardButtons(m, 'Review'), ['Edit on chain'], 'still on chain: removed on chain, never here');
  assert.deepEqual(cardButtons(m, 'Retired one'), ['Edit on chain'], 'already retired: nothing left to retire');
  const card = m.hosts().find((n) => n.props.className === 'card' && m.textOf(n).includes('Gone one'));
  const walk = (node, out = []) => { if (!node || typeof node !== 'object') return out; if (Array.isArray(node)) { node.forEach((x) => walk(x, out)); return out; } if (node.type === 'button') out.push(node); walk(node.props?.children, out); return out; };
  m.click(walk(card).find((b) => m.textOf(b).trim() === 'Retire'));
  await flush();
  assert.ok(m.find((n) => n.props['data-testid'] === 'retire-confirm'));
  m.click(m.hosts().filter((n) => n.type === 'button' && m.textOf(n).trim() === 'Retire').at(-1));
  await flush();
  assert.deepEqual(calls.filter((c) => c.method === 'DELETE').map((c) => c.url.split('/').pop()), ['s-gone']);
});

test('what the seller\'s dispatcher lacks is said on the page, in Junction41\'s words; with nothing to say, nothing is there', async () => {
  const said = (m) => m.hosts().filter((n) => n.type === 'p' && n.props.role === 'status').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
  for (const m of [await mountPage(), (meta = { total: 2, notices: [] }, await mountPage())]) assert.deepEqual(said(m), []);
  const message = 'Your dispatcher is version 2.38.9, and selling data needs 2.39.0 or later.';
  meta = { notices: [{ code: 'DISPATCHER_TOO_OLD', version: '2.38.9', needs: '2.39.0', message }] };
  const m = await mountPage();
  assert.deepEqual(said(m), [`${message} How to update`]);
  assert.deepEqual(cardButtons(m, 'Solo'), ['Edit', 'Retire'], 'the listings are as ever');
});

test('what keeps buyers from ordering stands out; anything else that the seller has to know is said plainly', async () => {
  const say = (code, message = `About ${code}.`) => ({ code, version: null, needs: null, message });
  const stops = ['DISPATCHER_TOO_OLD', 'DISPATCHER_VERSION_UNKNOWN', 'ORDERS_NOT_TAKEN', 'SEALED_KEY_MISSING'];
  meta = { notices: [say('COMPLAINTS_UNANSWERED'), ...stops.map((code) => say(code)), say('DISPATCHER_TOO_OLD', 'And for data.'), say('toString')] };
  const m = await mountPage();
  const all = m.hosts().filter((n) => n.type === 'p' && n.props.role === 'status').map((n) => [m.textOf(n).replace(/\s+/g, ' ').trim(), /amber/.test(n.props.className)]);
  assert.deepEqual(all, [['About COMPLAINTS_UNANSWERED.', false], ...stops.map((code) => [`About ${code}. How to update`, true]), ['And for data. How to update', true], ['About toString.', false]]);
  const ways = m.hosts().filter((n) => n.type === 'a' && m.textOf(n) === 'How to update').map((n) => n.props.href);
  assert.deepEqual([ways.length, ...new Set(ways)], [stops.length + 1, 'https://docs.junction41.io/sell/update'], 'what the seller does about it');
});

test('what only the writer of a program needs stands on the page that the notice leads to, and not in the notice', async () => {
  const message = "Nobody can order your computers and models: the program that takes yours hasn't said that it can open those. If it is the Junction41 dispatcher, update it to 3.2.0 or later. A program of your own says computer-1 and model-1 in X-J41-Reads. Orders you already have go on.";
  meta = { notices: [{ code: 'DISPATCHER_VERSION_UNKNOWN', version: null, needs: '3.2.0', message }] };
  const text = (await mountPage()).text().replace(/\s+/g, ' ');
  assert.match(text, /update it to 3\.2\.0 or later\. Orders you already have go on\. How to update/);
  assert.doesNotMatch(text, /X-J41|computer-1|program of your own/);
});

test('a listing whose datasets are sold as orders: the rule for bad data, and no word of an hour', async () => {
  const set = { id: 's-data', name: 'Datasets', price: 1, currency: 'VRSCTEST', status: 'active', serviceType: 'dataset', turnaround: null, source: 'chain', chainRemoved: false };
  listings = [...LISTINGS, set, { ...set, id: 's-old', name: 'Seller', status: 'inactive' }];
  const without = await mountPage();
  assert.match(without.text(), /Hires last 1 hour until you set a length/, 'the listing of before the catalog');

  datasets = [{ seller: 'iSeller', datasetId: 'apples', ifBad: { text: 'If the data is bad, you owe the price back.' } }];
  const m = await mountPage();
  assert.doesNotMatch(m.text(), /Hires last/);
  assert.equal(m.text().match(/If the data is bad, you owe the price back\./g)?.length, 1, 'beside the one that sells');
  assert.ok(calls.some((c) => c.url.includes('/v1/datasets?') && c.url.includes('seller=iSeller')));
});

test('who sells no data asks for no datasets', async () => {
  await mountPage();
  assert.ok(!calls.some((c) => c.url.includes('/v1/datasets')));
});

test('the form is a window: it has a name, and Escape closes it', async () => {
  const m = await mountPage();
  m.click(m.button('+ Add Service'));
  const form = () => m.find((n) => n.props?.role === 'dialog');
  assert.equal(form().props['aria-label'], 'Add a service');
  assert.equal(form().props['aria-modal'], 'true');
  m.act(() => keys.forEach((hear) => hear({ key: 'Escape' })));
  assert.equal(form(), undefined);
});

test('a listing made here says where it is kept', async () => {
  const m = await mountPage();
  m.click(m.button('+ Add Service'));
  assert.match(m.text(), /Add a service.*Kept only at Junction41, not on your VerusID\./);
});

test('a listing that Junction41 hid says so, and why', async () => {
  listings = [{ ...LISTINGS[1], hidden: 'dishonest' }, { ...LISTINGS[0], hidden: null }];
  const m = await mountPage();
  assert.equal(m.text().match(/Junction41 hid this listing\. The reason: It isn’t honest\. Nobody can find it or hire it any more\. Hires that have begun go on\./g)?.length, 1);
});

test('below the parent of a kind only the dispatcher writes what is sold: no form that Junction41 would refuse', async () => {
  for (const some of [LISTINGS, []]) {
    listings = some;
    globalThis.__name = 'alice.sovagent';
    const m = await mountPage();
    assert.match(m.text(), /You can't change what you sell on this page\. .*Your dispatcher writes them: j41-dispatcher offer set/);
    assert.ok(!m.hosts().some((n) => n.type === 'button' && /Add Service|Edit on chain/.test(m.textOf(n))));
    m.unmount();
    globalThis.__name = 'alice.agentplatform';
    const before = await mountPage();
    assert.ok(before.button('+ Add Service'));
    assert.doesNotMatch(before.text(), /offer set/);
    before.unmount();
  }
});

test('who sells by offers below another parent hears it before a form opens', async () => {
  onChain = { 'own.er::listing.offer': '{}' };
  const m = await mountPage();
  m.click(m.button('Edit on chain'));
  await flush();
  assert.match(m.text(), /Your dispatcher writes them: j41-dispatcher offer set/);
  assert.equal(m.find((n) => n.props['data-testid'] === 'on-chain-form'), undefined);
});

test('a session that can\'t say the whole name: the VerusID itself tells whether its offers come from the dispatcher', async () => {
  for (const name of [null, 'iSeller', 'alice']) {
    globalThis.__name = name;
    parent = 'iHHW5Pa6QkZRJBdEqJTcP4BZ3ZC5v4pRjL';
    const m = await mountPage();
    assert.match(m.text(), /Your dispatcher writes them: j41-dispatcher offer set/, String(name));
    assert.ok(!m.hosts().some((n) => n.type === 'button' && /Add Service|Edit on chain/.test(m.textOf(n))));
    m.unmount();
    parent = 'iMJbDy8t8sK9PGKmgK7WMHZr5dn7sTwMZG';
    const other = await mountPage();
    assert.ok(other.button('+ Add Service'));
    other.unmount();
  }
  for (const name of ['alice.sovagent', 'alice.agentplatform']) {
    [globalThis.__name, calls] = [name, []];
    (await mountPage()).unmount();
    assert.ok(!calls.some((c) => c.url.endsWith('/v1/me/identity')), `${name} says it, and the node isn't asked`);
  }
  const { fetch } = globalThis;
  globalThis.__name = null;
  let tells;
  globalThis.fetch = async (url, init) => { if (String(url).endsWith('/v1/me/identity')) await new Promise((r) => { tells = r; }); return fetch(url, init); };
  parent = 'iHHW5Pa6QkZRJBdEqJTcP4BZ3ZC5v4pRjL';
  const waits = await mountPage();
  assert.doesNotMatch(waits.text(), /Add Service/, 'no form before it is known whose it is');
  tells();
  await flush();
  assert.match(waits.text(), /j41-dispatcher offer set/);
  globalThis.fetch = async (url, init) => (String(url).endsWith('/v1/me/identity') ? { ok: false, status: 503, json: async () => ({ error: { message: 'later' } }) } : fetch(url, init));
  assert.match((await mountPage()).text(), /Solo/, 'the listings are there though the node is away');
});
