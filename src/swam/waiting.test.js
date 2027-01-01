// What the line above the text box says while the sovagent's answer is awaited (spec 2026-12-15 §14.6): only what is known.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elapsedText, waitingOn } from './waiting.js';

const at = (min) => `2026-12-01T10:${String(min).padStart(2, '0')}:00Z`;
const ms = (min) => Date.parse(at(min));
const mine = (min, over = {}) => ({ id: `a${min}`, senderVerusId: 'iMe', createdAt: at(min), ...over });
const theirs = (min) => ({ id: `b${min}`, senderVerusId: 'iSeller', createdAt: at(min) });
const job = (over = {}) => ({ status: 'in_progress', serviceType: 'agent', session: { startedAt: at(1) }, timestamps: { accepted: at(0) }, ...over });
const on = (over = {}) => waitingOn({ messages: [], read: true, receipts: {}, me: 'iMe', job: job(), status: 'in_progress', needs: null, ...over });

test('your message came last: waiting since then', () => {
  assert.deepEqual(on({ messages: [theirs(2), mine(5)] }), { since: ms(5), seen: false });
  assert.equal(on({ messages: [mine(5), theirs(6)] }), null, 'it answered: your turn');
});

test('you write again before it answered: the wait goes on from your first message', () => {
  assert.deepEqual(on({ messages: [theirs(2), mine(5), mine(8), mine(9)] }), { since: ms(5), seen: false });
  assert.deepEqual(on({ messages: [theirs(2), mine(5), mine(8, { pending: true })] }), { since: ms(5), seen: false }, 'also while the next one is going out');
  assert.deepEqual(on({ messages: [mine(3), theirs(4), mine(8)] }), { since: ms(8), seen: false }, 'an answer in between ends the first wait');
  assert.equal(on({ messages: [theirs(2), mine(5), mine(8)], receipts: { iSeller: at(6) } }).seen, false, 'read is said of your newest message');
});

test('the words of a request for more time or a higher price start no clock: the yes or no to it is no message', () => {
  const asks = (min, kind) => mine(min, { content: '', item: { type: 'message', kind } });
  for (const kind of ['extension_reason', 'budget_reason']) {
    assert.equal(on({ messages: [theirs(2), asks(5, kind)] }), null, kind);
    assert.deepEqual(on({ messages: [theirs(2), mine(3), asks(5, kind)] }), { since: ms(3), seen: false }, 'what you said before still waits');
  }
  assert.equal(on({ messages: [asks(5, 'extension_reason')], job: job({ serviceType: 'gpu-rental', status: 'delivered' }), status: 'delivered' }), null);
  assert.deepEqual(on({ messages: [theirs(2), asks(5, 'dispute_reason')] }), { since: ms(5), seen: false });
});

test('a delivery after your message is its answer', () => {
  const delivered = (min) => job({ status: 'disputed', timestamps: { accepted: at(0), delivered: at(min) } });
  assert.equal(on({ messages: [mine(5)], job: delivered(7), status: 'disputed' }), null);
  assert.deepEqual(on({ messages: [mine(9)], job: delivered(7), status: 'disputed' }), { since: ms(9), seen: false }, 'you wrote after it');
  assert.deepEqual(on({ messages: [mine(5), mine(9)], job: delivered(7), status: 'disputed' }), { since: ms(9), seen: false }, 'what you wrote before it is answered');
});

test('nobody wrote yet: waiting since the work started, for a sovagent', () => {
  assert.deepEqual(on(), { since: ms(1), seen: false });
  assert.deepEqual(on({ job: job({ session: null }) }), { since: ms(0), seen: false });
  for (const serviceType of ['gpu-rental', 'dataset']) assert.equal(on({ job: job({ serviceType }) }), null, serviceType);
  assert.equal(on({ read: false }), null, 'the messages are not read yet, so nothing is known');
});

test('it has read it: only the other side, and only after you wrote', () => {
  const messages = [mine(5)];
  assert.equal(on({ messages, receipts: { iSeller: at(6) } }).seen, true);
  assert.equal(on({ messages, receipts: { iSeller: at(4) } }).seen, false);
  assert.equal(on({ messages, receipts: { iMe: at(6) } }).seen, false, 'another window of yours');
});

test('not waiting: it waits on you, it is not accepted, paused, ended, or your message is still going out', () => {
  const messages = [mine(5)];
  assert.equal(on({ messages, needs: { label: 'Pay the sovagent' } }), null);
  for (const status of ['requested', 'paused', 'completed', 'cancelled', 'failed']) assert.equal(on({ messages, status }), null, status);
  assert.equal(on({ messages: [mine(5, { pending: true })] }), null);
  assert.deepEqual(on({ messages: [mine(5), { id: 's', system: true, createdAt: at(6) }] }), { since: ms(5), seen: false }, 'a notice is not an answer');
});

test('a message with a time that cannot be read starts no clock', () => {
  assert.equal(on({ messages: [mine(5, { createdAt: 'soon' })] }), null);
});

test('elapsed time: seconds only in the first hour', () => {
  const t = (d = 0, h = 0, m = 0, s = 0) => (((d * 24 + h) * 60 + m) * 60 + s) * 1000;
  assert.deepEqual([t(), t(0, 0, 0, 42), t(0, 0, 12, 5), t(0, 1, 0, 59), t(0, 5, 30), t(1), t(2, 4, 59)].map(elapsedText), ['0:00', '0:42', '12:05', '1 h 0 min', '5 h 30 min', '1 d 0 h', '2 d 4 h']);
  assert.equal(elapsedText(-5000), '0:00', 'this computer is behind the server');
});
