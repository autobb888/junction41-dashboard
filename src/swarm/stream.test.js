// One project's conversation in time order: what was said, and the record cards between (spec 2026-12-15 §9.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordCards, streamItems } from './stream.js';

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
