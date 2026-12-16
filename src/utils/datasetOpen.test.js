// When the rows of a dataset hire can be opened, and with which command. The rows are served by the seller, from the
// delivery until the hire's review window ends; confirming the hire ends the window (backend: setCompleted).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliveryWords, openRowsCommand, rowsNow } from './datasetOpen.js';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const job = (status, reviewWindowExpiresAt, datasetTerms = { v: 2, datasetId: 'orchard-2026' }) => ({ id: 'j1', status, serviceType: 'dataset', reviewWindowExpiresAt, datasetTerms });
const now = (status, until, answer = { kind: 'counted' }, terms) => rowsNow(job(status, until, terms), answer, NOW);

test('the rows open with the delivery and close when the window ends', () => {
  for (const status of ['requested', 'accepted', 'in_progress', 'rework']) assert.deepEqual(now(status, null), { state: 'soon' }, status);
  assert.deepEqual(now('delivered', '2026-12-16T12:40:00Z'), { state: 'open', until: new Date('2026-12-16T12:40:00Z') });
  assert.deepEqual(now('disputed', '2026-12-16T12:40:00Z').state, 'open', 'a dispute leaves the window as it was');
  assert.deepEqual(now('delivered', null), { state: 'open', until: null }, 'no time in the job: no time is said');
  assert.deepEqual(now('delivered', '2026-12-16T11:59:59Z'), { state: 'closed' });
});

test('confirming closes the rows, whatever time the job still carries', () => {
  assert.deepEqual(now('completed', null), { state: 'closed' });
  assert.deepEqual(now('completed', '2026-12-16T12:40:00Z'), { state: 'closed' });
});

test('a hire that never delivered, and an answer with no rows to open, say nothing', () => {
  for (const status of ['cancelled', 'failed', 'paused', 'disputed']) assert.equal(now(status, null), null, status);
  assert.equal(now('delivered', '2026-12-16T12:40:00Z', { kind: 'none' }), null);
  assert.equal(now('delivered', '2026-12-16T12:40:00Z', { kind: 'short' }, { q: 'red' }), null, 'one listed price that did not cover them: they stayed closed');
  assert.equal(now('delivered', '2026-12-16T12:40:00Z', { kind: 'short' }).state, 'open', 'sold by the row: the first ones open');
  for (const answer of [null, { kind: 'unread' }]) assert.equal(now('delivered', '2026-12-16T12:40:00Z', answer).state, 'open', 'a count that cannot be read hides nothing');
});

test('the command names this hire, and writes each hire to its own folder', () => {
  assert.equal(openRowsCommand('3f2a9c10-77aa-4c1e-9d11-000000000001'), 'j41-dispatcher artifacts BUYER 3f2a9c10-77aa-4c1e-9d11-000000000001 --out rows-3f2a9c10');
});

test('what a delivered hire asks of the buyer holds for its count: rows, none, or a count nobody has read', () => {
  const says = (answer, terms, over) => deliveryWords({ ...job('delivered', '2026-12-16T12:40:00Z', terms), ...over }, answer, NOW);
  for (const [answer, terms] of [[{ kind: 'counted' }], [{ kind: 'short' }]]) {
    const { label, ready, before } = says(answer, terms);
    assert.equal(label, 'Open the rows, then confirm or dispute');
    assert.match(ready, /^The rows are ready/);
    assert.match(before, /Confirm only once you have opened the rows/);
  }
  for (const [answer, terms, over] of [[{ kind: 'none' }], [{ kind: 'short' }, { q: 'red' }], [{ kind: 'counted' }, undefined, { reviewWindowExpiresAt: '2026-12-16T11:59:59Z' }]]) {
    const { label, ready, before, ended } = says(answer, terms, over);
    assert.equal(label, 'Confirm or dispute the delivery');
    assert.match(ready, /no rows to open/);
    assert.match(ended, /no rows to open/);
    assert.equal(before, null);
  }
  for (const answer of [undefined, null, { kind: 'unread' }]) {
    const words = says(answer);
    assert.equal(words.label, 'Open any rows, then confirm or dispute');
    for (const text of Object.values(words)) assert.match(text, /any rows/i, 'true either way');
  }
  assert.equal(deliveryWords({ status: 'delivered', serviceType: 'agent' }, undefined, NOW), null, 'other work');
});
