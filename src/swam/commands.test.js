// What "/" offers in the text box (spec 2026-12-15 §14.6): only what can be done now.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandsFor, matchCommands } from './commands.js';

const names = (over) => commandsFor({ status: 'in_progress', needs: null, canReview: false, ...over }).map((c) => c.name);
const ALWAYS = ['files', 'map', 'record', 'browse', 'history'];

test('each state offers what can be done in it', () => {
  assert.deepEqual(names(), ['confirm', 'time', 'dispute', 'actions', 'attach', ...ALWAYS]);
  assert.deepEqual(names({ status: 'requested' }), ['actions', 'attach', ...ALWAYS]);
  assert.deepEqual(names({ status: 'delivered', canReview: true }), ['confirm', 'review', 'dispute', 'actions', 'attach', ...ALWAYS]);
  assert.deepEqual(names({ status: 'paused' }), ['dispute', 'actions', ...ALWAYS]);
  assert.deepEqual(names({ status: 'disputed' }), ['dispute', 'actions', 'attach', ...ALWAYS]);
  assert.deepEqual(names({ status: 'rework' }), ['actions', 'attach', ...ALWAYS]);
  assert.deepEqual(names({ status: 'rework', isLate: true }), ['dispute', 'actions', 'attach', ...ALWAYS], 'the work that was promised is late');
  assert.deepEqual(names({ status: 'completed', canReview: true }), ['review', ...ALWAYS]);
  assert.deepEqual(names({ status: 'cancelled' }), ALWAYS);
});

test('more time is offered for a sealed rental that runs, and it is delivered for all of its time; not for work that is delivered', () => {
  const here = { sealed: true, isWritable: true };
  assert.ok(names({ ...here, status: 'delivered', isRental: true }).includes('time'));
  assert.ok(!names({ ...here, status: 'completed', isRental: true }).includes('time'));
  assert.ok(!names({ sealed: true, isWritable: false, status: 'delivered', isRental: true }).includes('time'), 'its words need the key');
  assert.ok(!names({ ...here, status: 'delivered' }).includes('time'));
});

test('once the time to complain is over, neither a dispute nor more time is offered, and the yes still is', () => {
  const over = { sealed: true, isWritable: true, status: 'delivered', isOver: true };
  for (const isRental of [true, false]) assert.deepEqual(['confirm', 'time', 'dispute'].filter((name) => names({ ...over, isRental }).includes(name)), ['confirm']);
});

test('the yes says what it does to something rented that runs, and a dispute about a model is about no work', () => {
  const says = (over) => Object.fromEntries(commandsFor({ status: 'delivered', ...over }).map(({ name, says: words }) => [name, words]));
  assert.equal(says({ isRental: true, ends: { command: 'end the rental now' } }).confirm, 'end the rental now');
  assert.equal(says({ isRental: true }).confirm, 'accept what you got');
  assert.match(says({ isModel: true }).dispute, /wrong with the model$/);
  assert.equal(says({ isModel: true }).confirm, 'accept what you got');
  assert.equal(says({}).confirm, 'accept the work');
});

test('pay is there while a payment waits, whichever payment it is', () => {
  for (const label of ['Pay the sovagent', "Pay Junction41's fee", 'Pay again', 'Pay for more time', 'Pay for the rework', 'Finish paying for more time']) {
    assert.equal(names({ status: 'accepted', needs: { label } })[0], 'pay', label);
  }
  assert.ok(!names({ status: 'delivered', needs: { label: 'Confirm or dispute the delivery' } }).includes('pay'));
  assert.ok(names({ status: 'failed', needs: { label: 'Pay again' } }).includes('actions'), 'what waits on you can always be opened');
});

test('typing after the slash narrows the list; anything else is a message', () => {
  const all = commandsFor({ status: 'in_progress', needs: null, canReview: false });
  const found = (text) => matchCommands(text, all).map((c) => c.name);
  assert.equal(found('/').length, all.length);
  assert.deepEqual(found('/a'), ['actions', 'attach']);
  assert.deepEqual(found('/DIS'), ['dispute']);
  for (const text of ['', 'map', '/home/me/shop', '/map of the harbour', '/nothing', ' /map', '/map\n']) assert.deepEqual(found(text), [], JSON.stringify(text));
});

test('/confirm on a dataset hire says what confirming does to the rows', () => {
  const says = (over) => commandsFor({ status: 'delivered', needs: null, canReview: false, ...over }).find((c) => c.name === 'confirm').says;
  assert.equal(says(), 'accept the work');
  assert.equal(says({ dataset: true }), 'accept the delivery, after opening any rows: it closes them');
  const order = { choices: ['confirm', 'dispute'] };
  assert.equal(says(order), "accept the data, once you have opened it: after that it can't be disputed");
  assert.equal(says({ ...order, sale: { kind: 'package' } }), "accept the skill, once you have opened it: after that it can't be disputed");
  assert.equal(commandsFor({ status: 'delivered', needs: null, ...order, sale: { kind: 'package' } }).find((c) => c.name === 'dispute').says, 'something is wrong with the skill');
});
