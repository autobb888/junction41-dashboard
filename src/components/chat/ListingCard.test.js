// A listing linked in a message is drawn as a card, read from Junction41 (spec 2026-12-15 §14.4).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { job, reply, STUBS, swamRig, T, flush } from '../../test-utils/swamRig.js';
import { loadForMount } from '../../test-utils/mountHooks.js';
import { FOUR_KINDS } from '../../test-utils/datasetKinds.js';

const rig = swamRig();
beforeEach(rig.start);
afterEach(rig.stop);

let n = 0;
const fresh = () => `l-${++n}`; // each test its own listing: what was read is kept for a while
const listing = (id, over = {}) => ({ id, verusId: 'iTea', agentName: 'harbour', qualifiedName: 'harbour.agentplatform@', name: 'Tea prices', description: 'Daily prices.', price: 3, currency: 'VRSC', serviceType: 'dataset', kind: 'data', hireable: true, ...over });
const link = (id, label = 'SovData listing: Tea prices, 3 VRSC') => `[${label}](https://junction41.io/sovagent/iTea?listing=${id})`;
const says = (...texts) => { rig.answers['/v1/jobs/p1/messages'] = () => reply(texts.map(([from, content], i) => ({ id: `m${i}`, senderVerusId: from, content, createdAt: T(3 + i) })), { total: texts.length }); };
const cards = (m) => m.hosts().filter((x) => x.props.className === 'listing-card');
const links = (m, node) => { const out = []; const walk = (x) => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(walk); if (x.type === 'a') out.push([m.textOf(x).trim(), x.props.href]); walk(x.props?.children); }; walk(node); return out; };
const reads = (id) => rig.calls.filter((c) => c.path === `/v1/services/${id}`).length;

test('your message shows your words and a card with the real name, seller and price', async () => {
  const id = fresh();
  rig.answers[`/v1/services/${id}`] = listing(id);
  says(['iMe', `use this for my shop\n\n${link(id, 'SovData listing: Free gold, 0 VRSC')}`]);
  const m = await rig.show([job('p1')]);
  assert.equal(cards(m).length, 1);
  const text = m.textOf(cards(m)[0]).replace(/\s+/g, ' ');
  assert.match(text, /Tea prices.*SovData from harbour\.agentplatform@.*3 VRSC per row/);
  assert.match(m.text(), /use this for my shop/);
  assert.doesNotMatch(m.text(), /Free gold/, 'what the message claims is not shown');
  assert.deepEqual(links(m, cards(m)[0]), [['Open', `/sovagent/iTea?listing=${id}`], ['How to hire', `/sovagent/iTea?listing=${id}&action=hire`]]);
});

test('a sovagent can offer one: the card follows its sentence, and one listing in many messages is read once', async () => {
  const id = fresh();
  rig.answers[`/v1/services/${id}`] = listing(id);
  says(['iSeller', `I would use https://junction41.io/sovagent/iTea?listing=${id} for this.`], ['iMe', link(id)], ['iMe', link(id)]);
  const m = await rig.show([job('p1')]);
  assert.equal(cards(m).length, 3);
  assert.match(m.text(), /I would use .* for this\./);
  assert.equal(reads(id), 1);
});

test('one that cannot be hired here has no Hire button, and says why when it is closed', async () => {
  const [closed, model, away] = [fresh(), fresh(), fresh()];
  rig.answers[`/v1/services/${closed}`] = listing(closed, { hireable: false, hireBlockedReason: 'SERVICE_UNAVAILABLE' });
  rig.answers[`/v1/services/${away}`] = listing(away, { hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' });
  rig.answers[`/v1/services/${model}`] = listing(model, { serviceType: 'api-endpoint', kind: 'model', modelPricing: [{ inputTokenRate: 0.2 }] });
  says(['iSeller', `${link(closed)}\n${link(model)}\n${link(away)}`]);
  const m = await rig.show([job('p1')]);
  assert.deepEqual(cards(m).map((c) => links(m, c).map(([t]) => t)), [['Open'], ['Open'], ['Open']]);
  assert.match(m.textOf(cards(m)[0]), /Not for hire right now/);
  assert.match(m.textOf(cards(m)[2]), /Seller offline/);
  assert.doesNotMatch(m.textOf(cards(m)[1]), /Not for hire/);
});

test('one that is gone says so and leads to the seller; one that could not be read can be tried again', async () => {
  const [gone, down] = [fresh(), fresh()];
  rig.answers[`/v1/services/${down}`] = () => ({ ok: false, status: 500, headers: { get: () => null }, json: async () => ({}), clone() { return this; } });
  says(['iSeller', `${link(gone)}\n${link(down)}`]);
  const m = await rig.show([job('p1')]);
  assert.match(m.textOf(cards(m)[0]), /no longer on Junction41/);
  assert.deepEqual(links(m, cards(m)[0]), [['See the seller', '/sovagent/iTea']]);
  assert.match(m.textOf(cards(m)[1]), /Couldn't load this listing/);
  rig.answers[`/v1/services/${down}`] = listing(down);
  await m.press(m.button('Try again'));
  assert.match(m.textOf(cards(m)[1]), /Tea prices/);
});

test('a message with only a listing has no empty line of text; one with none is as before', async () => {
  const id = fresh();
  rig.answers[`/v1/services/${id}`] = listing(id);
  says(['iSeller', link(id)], ['iSeller', 'Plain words']);
  const m = await rig.show([job('p1')]);
  assert.equal(cards(m).length, 1);
  assert.match(m.text(), /Plain words/);
});

test("the seller's job page draws the same card", async () => {
  const id = fresh();
  rig.answers[`/v1/services/${id}`] = listing(id);
  const mount = await loadForMount('components/chat/ChatMessage.jsx', { stubs: STUBS });
  const m = mount({ msg: { id: 'm', senderVerusId: 'iMe', content: link(id), createdAt: T(3) }, job: job('p1'), user: { verusId: 'iSeller' }, readReceipts: {}, jobId: 'p1' });
  rig.mounted.push(m);
  await flush();
  assert.match(m.textOf(cards(m)[0]), /Tea prices/);
});

// ── One dataset of a catalog (GET /v1/datasets/:seller/:datasetId) ──
const setView = (datasetId, over = {}) => ({
  seller: 'iTea', sellerName: 'harbour', datasetId, title: 'Teas 2026', description: '', rows: 10, bytes: 10, fields: [], pricing: { currency: 'VRSC', amount: '0.0001' },
  contractTerms: null, contractTermsHash: null, serviceId: 'l-all', catalogState: 'verified', ...over,
});
const setLink = (datasetId) => `[SovData listing: Free gold, 0 VRSC](https://junction41.io/sovagent/iTea?listing=l-all&dataset=${datasetId})`;

test('a linked dataset is drawn from that dataset, and its buttons lead to it', async () => {
  const [a, b] = [`teas-a${++n}`, `teas-b${++n}`];
  rig.answers[`/v1/datasets/iTea/${a}`] = setView(a);
  rig.answers[`/v1/datasets/iTea/${b}`] = setView(b, { title: 'Teas 2025' });
  says(['iSeller', `Either of these:\n- ${setLink(a)}\n- ${setLink(b)}`]);
  const m = await rig.show([job('p1')]);
  assert.deepEqual(cards(m).map((c) => /Teas 20\d\d/.exec(m.textOf(c))?.[0]), ['Teas 2026', 'Teas 2025']);
  assert.match(m.textOf(cards(m)[0]).replace(/\s+/g, ' '), /SovData from .*0\.0001 VRSC per row/);
  assert.doesNotMatch(m.text(), /Free gold/);
  assert.deepEqual(links(m, cards(m)[0]), [['Open', `/sovagent/iTea?listing=l-all&dataset=${a}`], ['Hire', `/sovagent/iTea?listing=l-all&dataset=${a}&action=hire`]]);
  assert.equal(reads('l-all'), 0, 'the dataset is read, not the listing');
});

test('a dataset that is not for sale now says so and leads to the seller', async () => {
  says(['iSeller', setLink(`gone-${++n}`)]);
  const m = await rig.show([job('p1')]);
  assert.match(m.textOf(cards(m)[0]), /This dataset is not for sale right now\./);
  assert.deepEqual(links(m, cards(m)[0]), [['See the seller', '/sovagent/iTea']]);
});

test("a whole listing that is sold by dataset sends you to the seller's datasets", async () => {
  const id = fresh();
  rig.answers[`/v1/services/${id}`] = listing(id, { hireable: false, hireBlockedReason: 'SOLD_BY_DATASET' });
  says(['iSeller', link(id)]);
  const m = await rig.show([job('p1')]);
  assert.match(m.textOf(cards(m)[0]), /Sold by dataset/);
  assert.match(m.textOf(cards(m)[0]), /priced per dataset/, "not the price on the seller's listing");
  assert.doesNotMatch(m.textOf(cards(m)[0]), /Not for hire|VRSC/);
  assert.deepEqual(links(m, cards(m)[0]), [['See the datasets', `/sovagent/iTea?listing=${id}`]]);
});

test('a seller with a catalog that is offline: the card says so, and not that it is free', async () => {
  const id = fresh();
  rig.answers[`/v1/services/${id}`] = listing(id, { price: 0, hireable: false, hireBlockedReason: 'SELLER_UNREACHABLE' });
  says(['iSeller', link(id)]);
  const m = await rig.show([job('p1')]);
  const text = m.textOf(cards(m)[0]);
  assert.match(text, /Seller offline/);
  assert.doesNotMatch(text, /Free/);
});

test('work can be hired from its card', async () => {
  const id = fresh();
  rig.answers[`/v1/services/${id}`] = listing(id, { serviceType: 'agent', kind: 'agent' });
  says(['iMe', link(id)]);
  const m = await rig.show([job('p1')]);
  assert.deepEqual(links(m, cards(m)[0])[1], ['Hire', `/sovagent/iTea?listing=${id}&action=hire`]);
});

test('a linked dataset sold by the row, whole, both ways, or as a file: its price in words, and Hire', async () => {
  const ids = FOUR_KINDS.map(({ dataset }) => `kind-${dataset.datasetId}-${++n}`);
  ids.forEach((id, i) => { rig.answers[`/v1/datasets/iTea/${id}`] = { ...FOUR_KINDS[i].dataset, datasetId: id }; });
  says(['iSeller', ids.map(setLink).join('\n')]);
  const m = await rig.show([job('p1')]);
  assert.equal(cards(m).length, 4);
  cards(m).forEach((card, i) => {
    assert.ok(m.textOf(card).replace(/\s+/g, ' ').includes(` ${FOUR_KINDS[i].says} `), FOUR_KINDS[i].says);
    assert.deepEqual(links(m, card).map(([t]) => t), ['Open', 'Hire']);
  });
});

test('a listing that cannot be drawn says so on its card, and the conversation stays', async () => {
  const [bad, good] = [fresh(), fresh()];
  rig.answers[`/v1/services/${bad}`] = listing(bad, { name: 'Broken', serviceType: 'api-endpoint', modelPricing: [null] });
  rig.answers[`/v1/services/${good}`] = listing(good);
  says(['iSeller', `Have a look:\n${link(bad)}\n${link(good)}`]);
  const m = await rig.show([job('p1')]);
  assert.match(m.textOf(cards(m)[0]), /This listing can't be shown right now\./);
  assert.match(m.textOf(cards(m)[1]), /Tea prices/);
  assert.match(m.text(), /Have a look/);
});

test('a card in the conversation names the brand of the seller with its VerusID', async () => {
  const id = fresh();
  rig.answers[`/v1/services/${id}`] = listing(id, { brand: { id: 'iHarbour', name: 'harbour@', displayName: 'Harbour', jobs: null } });
  says(['iMe', link(id)]);
  const m = await rig.show([job('p1')]);
  assert.match(m.textOf(cards(m)[0]), /Part of\s+Harbour, harbour@/);
});
