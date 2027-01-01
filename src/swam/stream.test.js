// One project's conversation in time order: what was said, and the record cards between (spec 2026-12-15 §9.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldSteps, recordCards, streamItems } from './stream.js';

const T = (h) => `2026-12-01T${String(h).padStart(2, '0')}:00:00Z`;
const job = (over = {}) => ({ id: 'j1', status: 'in_progress', serviceType: 'agent', payment: {}, session: null, timestamps: { requested: T(1), created: T(0) }, ...over });
const card = (j, type, extra) => recordCards(j, extra).find((c) => c.type === type);
const types = (j, extra) => recordCards(j, extra).map((c) => c.type);

test('hired is always there, at the request time or else the creation time', () => {
  assert.deepEqual(recordCards(job()), [{ id: 'hired', type: 'hired', at: T(1) }]);
  assert.equal(card(job({ timestamps: { created: T(0) } }), 'hired').at, T(0));
});

test('accepted, paid and started', () => {
  const j = job({ timestamps: { requested: T(1), accepted: T(2) }, payment: { txid: 't' }, session: { startedAt: T(3) } });
  assert.deepEqual(recordCards(j).map((c) => [c.type, c.at]), [['hired', T(1)], ['accepted', T(2)], ['paid', T(2)], ['started', T(3)]]);
  assert.ok(card(job({ payment: { platformFeeTxid: 'f' } }), 'paid'), 'one leg is enough');
});

test('machine access: a rental in progress or delivered', () => {
  for (const status of ['in_progress', 'delivered']) assert.equal(card(job({ serviceType: 'gpu-rental', status, timestamps: { accepted: T(2) } }), 'machine').at, T(2));
  assert.equal(card(job({ serviceType: 'gpu-rental', status: 'accepted' }), 'machine'), undefined);
  assert.equal(card(job(), 'machine'), undefined);
});

test('delivered, completed and the dataset answer', () => {
  const j = job({ serviceType: 'dataset', status: 'completed', timestamps: { requested: T(1), delivered: T(4), completed: T(5) } });
  assert.deepEqual(recordCards(j).map((c) => [c.type, c.at]), [['hired', T(1)], ['delivered', T(4)], ['dataset', T(4)], ['completed', T(5)]]);
  assert.equal(card(job({ serviceType: 'dataset' }), 'dataset').at, null, 'not answered yet: at the end');
});

test('a review, whichever way its time is spelled', () => {
  assert.equal(card(job(), 'reviewed', { review: { createdAt: T(6) } }).at, T(6));
  assert.equal(card(job(), 'reviewed', { review: { created_at: T(6) } }).at, T(6));
  assert.equal(card(job(), 'reviewed', { review: {} }).at, null);
  assert.equal(card(job(), 'reviewed'), undefined);
});

test('a dispute or an end has no stored time: last', () => {
  for (const status of ['disputed', 'rework', 'resolved', 'resolved_rejected']) assert.equal(card(job({ status }), 'dispute').at, null, status);
  for (const status of ['cancelled', 'failed']) assert.equal(card(job({ status }), 'ended').at, null, status);
  assert.deepEqual(types(job({ status: 'delivered' })), ['hired']);
  for (const status of ['defaulted', 'attach_failed']) assert.equal(card(job({ status }), 'dispute')?.at, null, status);
});

const keys = (messages, cards) => streamItems(messages, cards).map((i) => i.key);
const msg = (id, createdAt) => ({ id, createdAt });
const at = (id, time) => ({ id, type: id, at: time });

test('messages and cards come out in time order, whatever order they went in', () => {
  const m = [msg('m3', T(3)), msg('m1', T(1))];
  const c = [at('c4', T(4)), at('c2', T(2))];
  assert.deepEqual(keys(m, c), ['m:m1', 'c:c2', 'm:m3', 'c:c4']);
  assert.deepEqual(keys([...m].reverse(), [...c].reverse()), ['m:m1', 'c:c2', 'm:m3', 'c:c4']);
});

test('at the same time the card comes first, and cards keep their own order', () => {
  assert.deepEqual(keys([msg('m', T(2))], [at('accepted', T(2)), at('paid', T(2))]), ['c:accepted', 'c:paid', 'm:m']);
});

test('what has no time goes last; a message with an unreadable time is not dropped', () => {
  assert.deepEqual(keys([msg('bad', 'soon'), msg('m', T(9))], [at('dispute', null)]), ['m:m', 'm:bad', 'c:dispute']);
});

test('times in the three forms the backend sends sort against each other', () => {
  assert.deepEqual(keys([msg('c', '2026-12-01T10:00:01Z'), msg('a', '2026-12-01 10:00:00'), msg('b', '2026-12-01 10:00:00.5+00')], []), ['m:a', 'm:b', 'm:c']);
});

test('an item carries its message or its card', () => {
  const [c, m] = streamItems([msg('m', T(2))], [at('hired', T(1))]);
  assert.equal(c.kind, 'card');
  assert.equal(c.card.type, 'hired');
  assert.equal(m.kind, 'message');
  assert.equal(m.message.id, 'm');
});

test('a message still being sent goes after what has a server time, whatever this computer\'s clock says', () => {
  const sent = { id: 'pending-1', createdAt: T(0), pending: true };
  assert.deepEqual(keys([msg('a', T(3)), sent], [at('hired', T(1)), at('dispute', null)]), ['c:hired', 'm:a', 'm:pending-1', 'c:dispute']);
});

test('the jailbox card: a capable sovagent on a hire that is under way, not a dataset', () => {
  const can = (over) => job({ seller: { workspaceCapable: true }, timestamps: { accepted: T(2) }, ...over });
  for (const status of ['in_progress', 'delivered', 'paused']) assert.equal(card(can({ status }), 'jailbox').at, T(2), status);
  assert.equal(card(can({ status: 'accepted' }), 'jailbox'), undefined);
  assert.equal(card(can({ serviceType: 'dataset' }), 'jailbox'), undefined);
  assert.equal(card(job({ seller: { workspaceCapable: false } }), 'jailbox'), undefined);
});

test('more time: at the time it was asked for, once it was agreed', () => {
  const ext = (over) => ({ id: 'e1', status: 'approved', amount: 2, createdAt: '2026-12-01 04:00:00', kind: 'extension', ...over });
  const cards = (...extensions) => recordCards(job(), { extensions }).filter((c) => c.type === 'more-time');
  assert.deepEqual(cards(ext()), [{ id: 'more-time-e1', type: 'more-time', at: '2026-12-01 04:00:00', extension: ext() }]);
  assert.deepEqual(cards(ext(), ext({ id: 'e2', status: 'paid' })).map((c) => c.id), ['more-time-e1', 'more-time-e2']);
  for (const status of ['pending', 'rejected', 'expired']) assert.deepEqual(cards(ext({ status })), [], status);
  assert.deepEqual(cards(ext({ kind: 'rework' })), []);
  // Of a computer: what it says when no time came of it.
  const ofComputer = (status) => recordCards(job({ serviceType: 'gpu-rental' }), { extensions: [ext({ status })] }).filter((c) => c.type === 'more-time').length;
  assert.deepEqual(['expired', 'stranded', 'closed', 'pending', 'rejected'].map(ofComputer), [1, 1, 1, 0, 0]);
  assert.deepEqual(types(job()).includes('more-time'), false);
});

const folded = (messages, cards) => foldSteps(streamItems(messages, cards)).map((i) => [i.key, (i.more ?? []).map((c) => c.type)]);

test('the first steps of a hire fold into one while nothing was said between them', () => {
  const cards = [at('hired', T(1)), at('accepted', T(2)), at('paid', T(2)), at('started', T(3)), at('delivered', T(5))];
  assert.deepEqual(folded([], cards), [['c:hired', ['accepted', 'paid', 'started']], ['c:delivered', []]]);
  assert.deepEqual(folded([msg('m', '2026-12-01T01:30:00Z')], cards), [['c:hired', []], ['m:m', []], ['c:accepted', ['paid', 'started']], ['c:delivered', []]]);
});

test('folding keeps every item and changes none of them', () => {
  const items = streamItems([msg('m', T(4))], [at('hired', T(1)), at('accepted', T(2)), at('machine', T(2)), at('completed', T(5))]);
  const before = structuredClone(items);
  assert.deepEqual(foldSteps(items).flatMap((i) => [i.key, ...(i.more ?? []).map((c) => `c:${c.id}`)]), items.map((i) => i.key));
  assert.deepEqual(items, before);
});
