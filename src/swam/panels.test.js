// The windows over the swam manager: the frame they share, the map, and Look inside (spec 2026-12-15 §9.1).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount, h } from '../test-utils/mountHooks.js';
import { A_SKILL, saleJob } from '../test-utils/saleJobs.js';
import { mapLayout } from './mapLayout.js';
import { projectFromJob } from './project.js';

const STUBS = {
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
  '/ResolvedId': 'export default function ResolvedId(p) { return p.address; }',
  'context/IdentityContext': "export function useDisplayName(v) { return v === 'iSeller' ? 'sovagent-a.agentplatform@' : v; }",
  '/AuthenticityCard': "export default function AuthenticityCard(p) { return 'Authenticity of ' + p.identity + ' as ' + p.role; }",
  'context/AuthContext': 'export const useAuth = () => ({ user: globalThis.__me ?? { verusId: \'iMe\' } });',
  'utils/api': 'export async function apiFetch(url) { return globalThis.__api(url); }',
};
const job = (over = {}) => ({
  id: 'job-1', jobHash: 'hash-of-the-job', status: 'completed', serviceType: 'agent', serviceId: 'svc-9', buyerVerusId: 'iMe', sellerVerusId: 'iSeller',
  description: 'Logo ideas', amount: 2, currency: 'VRSC', payment: { txid: 'a'.repeat(64), platformFeeTxid: 'b'.repeat(64) }, seller: {}, timestamps: {}, ...over,
});
const project = (n = 0) => {
  const p = projectFromJob(job());
  p.root.children = Array.from({ length: n }, (_, i) => ({ ...p.root, id: `c${i}`, name: `child-${i}@`, kind: 'compute', talkable: false, state: i % 2 ? 'finished' : 'working' }));
  return p;
};

let mounted, keys, urls, dialogs;
beforeEach(() => {
  mounted = []; keys = []; urls = []; dialogs = [];
  globalThis.document = {
    activeElement: null, querySelectorAll: () => dialogs,
    addEventListener: (ev, fn) => { if (ev === 'keydown') keys.push(fn); }, removeEventListener: (ev, fn) => { keys = keys.filter((k) => k !== fn); },
  };
  globalThis.fetch = async (url) => { urls.push(url); return { ok: true, json: async () => ({ data: { createdAt: '2026-12-02T10:00:00Z', signatureVerified: true } }) }; };
  globalThis.__api = async (url) => { urls.push(url); return { ok: false, status: 404, json: async () => ({}) }; };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
async function mount(file, props) {
  const m = (await loadForMount(`swam/${file}.jsx`, { stubs: STUBS }))(props);
  mounted.push(m);
  await flush();
  return m;
}
const press = (key) => keys.forEach((fn) => fn({ key, preventDefault() {} }));

test('a panel is a named dialog; Escape, the backdrop and Close each close it once', async () => {
  let closed = 0;
  const m = await mount('Panel', { title: 'Map', onClose: () => { closed += 1; }, children: h('p', {}, 'inside') });
  const dialog = m.byLabel('Map');
  assert.deepEqual([dialog.props.role, dialog.props['aria-modal']], ['dialog', 'true']);
  press('Escape');
  assert.equal(closed, 1);
  m.click(m.byLabel('Close Map'));
  assert.equal(closed, 2);
  const backdrop = m.find((n) => n.props.className?.includes('swam-backdrop'));
  backdrop.props.onMouseDown({ target: backdrop, currentTarget: backdrop });
  assert.equal(closed, 3);
  backdrop.props.onMouseDown({ target: dialog, currentTarget: backdrop });
  press('a');
  assert.equal(closed, 3);
});

test('Escape belongs to the window on top of the panel (sign-in, hiring)', async () => {
  let closed = 0;
  const m = await mount('Panel', { title: 'Browse', size: 'large', onClose: () => { closed += 1; } });
  const el = {};
  m.byLabel('Browse').props.ref.current = el;
  dialogs = [el, { hire: true }];
  press('Escape');
  assert.equal(closed, 0);
  dialogs = [el];
  press('Escape');
  assert.equal(closed, 1);
});

test('the map has room for every node', () => {
  for (const n of [0, 1, 12]) {
    const l = mapLayout(project(n));
    assert.equal(l.children.length, n);
    const ys = l.children.map((c) => c.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 44, `${n}: ${ys}`);
    for (const p of [l.you, l.root, ...l.children]) assert.ok(p.y >= 22 && p.y <= l.height - 22 && p.x >= 0 && p.x <= 100, `${n}: ${JSON.stringify(p)} of ${l.height}`);
    assert.ok(l.you.x < l.root.x);
    assert.ok(l.children.every((c) => c.x > l.root.x));
  }
});

test('the map draws you, the sovagent and everything it hired; pressing one opens it', async () => {
  const seen = [];
  const m = await mount('MapPanel', { project: project(2), onNode: (id) => seen.push(id), onClose() {} });
  assert.match(m.text(), /You .*sovagent-a\.agentplatform@.*child-0@ .*child-1/);
  m.click(m.button('sovagent-a.agentplatform@'));
  m.click(m.button('child-1'));
  assert.deepEqual(seen, ['job-1', 'c1']);
  assert.match(m.text(), /child-0@ SovCompute, working .*child-1@ SovCompute, finished/);
});

test('Look inside: what is on Junction41’s record, and nothing that signs it', async () => {
  const p = project();
  const m = await mount('LookInsidePanel', { project: p, node: p.root, onClose() {} });
  const text = m.text();
  for (const part of ["On Junction41's record", 'sovagent-a.agentplatform@', 'SovAgent', '2 VRSC', 'job-1', 'hash-of-the-job', 'a'.repeat(64), 'b'.repeat(64), 'Authenticity of iSeller as seller', 'Seller signed a deletion claim']) assert.ok(text.includes(part), part);
  assert.equal(m.find((n) => n.type === 'a' && n.props.href === '/inbox') !== undefined, true);
  assert.ok(urls.length > 0 && urls.every((u) => !u.includes('/witness')), urls.join());
  assert.doesNotMatch(text, /[Ss]hown by/);
});

test('Look inside: who can read it, in the words for whoever is signed in', async () => {
  const p = projectFromJob(job({ serviceType: 'dataset', sale: { kind: 'rows', stage: 'hired' }, sealed: { v: 2, sovguard: { toBuyer: null, toSeller: null } } }));
  const says = async (me) => { globalThis.__me = { verusId: me }; return (await mount('LookInsidePanel', { project: p, node: p.root, onClose() {} })).text(); };
  try {
    assert.match(await says(p.root.verusId), /Who can read it Junction41 doesn't get the order or what you send/);
    assert.match(await says('iMe'), /Who can read it Junction41 doesn't get your order or what you buy/);
  } finally { delete globalThis.__me; }
});

test('Look inside: a payment that is not made yet is said so; a deletion claim is only asked for once the hire is complete', async () => {
  const p = projectFromJob(job({ status: 'accepted', payment: {} }));
  const m = await mount('LookInsidePanel', { project: p, node: p.root, onClose() {} });
  assert.match(m.text(), /Paid to the sovagent Not yet .*Junction41's fee Not yet/);
  assert.deepEqual(urls, []);
});

test('Look inside a dataset hire: the dataset by name and id, what you asked for, and how many rows', async () => {
  const listed = async (url) => { urls.push(url); return { ok: true, status: 200, json: async () => ({ data: { seller: 'iSeller', datasetId: 'orchard-2026', title: 'Orchard harvest', pricing: { currency: 'VRSC', amount: '0.0001' }, serviceId: 'svc-9' } }) }; };
  const hire = (datasetId) => projectFromJob(job({ serviceType: 'dataset', amount: 0.05, datasetTerms: { v: 2, datasetId, where: [{ field: 'color', op: 'eq', value: 'red' }] }, sale: { buy: 'rows', rows: 1214 } }));
  globalThis.__api = listed;
  let p = hire('orchard-2026');
  let m = await mount('LookInsidePanel', { project: p, node: p.root, onClose() {} });
  assert.ok(urls.includes('/v1/datasets/iSeller/orchard-2026'), urls.join());
  assert.match(m.text(), /Dataset Orchard harvest .*Dataset ID orchard-2026 .*You asked for color is red .*Rows 1,214 /);

  globalThis.__api = async () => ({ ok: false, status: 404, json: async () => ({}) });
  p = hire('old-set');
  m = await mount('LookInsidePanel', { project: p, node: p.root, onClose() {} });
  assert.match(m.text(), /Dataset No longer for sale.* Dataset ID old-set /, 'the id is in the hire itself');

  p = project();
  m = await mount('LookInsidePanel', { project: p, node: p.root, onClose() {} });
  assert.doesNotMatch(m.text(), /Dataset|You asked for/);
});

test('an order for a dataset has the name of its stage on the map and in Look inside', async () => {
  const p = projectFromJob(saleJob('hired'));
  assert.match((await mount('MapPanel', { project: p, onNode() {}, onClose() {} })).text(), /SovData, being prepared/);
  assert.match((await mount('LookInsidePanel', { project: p, node: p.root, onClose() {} })).text(), /State Being prepared/);
  const skill = projectFromJob(saleJob('hired', A_SKILL));
  assert.match((await mount('MapPanel', { project: skill, onNode() {}, onClose() {} })).text(), /Skill, being prepared/);
  const inside = (await mount('LookInsidePanel', { project: skill, node: skill.root, onClose() {} })).text();
  assert.match(inside, /Kind Skill .*Skill ID orchard-2026 .*You asked for the whole skill/);
  assert.doesNotMatch(inside, /Data|dataset/);
});
