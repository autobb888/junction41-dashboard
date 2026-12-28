import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filesOf, talkOf } from './talk.js';

const at = (n) => `2026-12-28T12:0${n}:00.000Z`;
const message = (no, by, kind, over = {}) => ({ type: 'message', no, at: at(no), by, isMine: by === 'buyer', kind, text: `words ${no}`, files: [], missing: 0, code: null, ...over });
const file = (no, by, ...names) => message(no, by, 'file', { text: '', files: names.map((name, i) => ({ name, type: 'text/plain', size: 5, place: { no, i } })) });
const step = (no, by, event, code = null) => ({ type: 'step', no, at: at(no), by, isMine: by === 'buyer', event, code });
const people = { me: 'iMe', seller: 'iSeller' };
const talk = (items, more = {}) => talkOf({ items, delivery: null, sending: [], ...more }, people);

test('what was said comes as messages of the two, by the number of its place', () => {
  assert.deepEqual(talk([message(1, 'buyer', 'chat'), message(2, 'seller', 'chat')]), [
    { id: 'hire-1', senderVerusId: 'iMe', createdAt: at(1), content: 'words 1', notes: [] },
    { id: 'hire-2', senderVerusId: 'iSeller', createdAt: at(2), content: 'words 2', notes: [] },
  ]);
});

test('files, reasons, steps and what stays shut come as steps, each with who it is from', () => {
  const items = [file(1, 'seller', 'a.txt', 'b.txt'), message(2, 'buyer', 'rejection_reason'), step(3, 'buyer', 'delivery_rejected'), step(4, 'junction41', 'sovguard_away'), { type: 'unread', no: 5, at: at(5), code: 'HIRE_FRAME_SIGNATURE' }];
  const steps = talk(items);
  assert.deepEqual(steps.map((s) => [s.senderVerusId, Boolean(s.system), s.item.no]), [['iSeller', false, 1], ['iMe', false, 2], ['iMe', false, 3], [null, true, 4], [null, true, 5]]);
});

test('what the card of the delivery shows is not there a second time, an older delivery is', () => {
  const items = [file(1, 'seller', 'old.txt'), message(2, 'seller', 'delivery'), file(3, 'seller', 'new.txt'), message(4, 'seller', 'delivery')];
  const delivery = { no: 4, text: 'words 4', files: items[2].files };
  assert.deepEqual(talk(items, { delivery }).map((s) => s.id), ['hire-1', 'hire-2']);
  assert.deepEqual(talk(items, { delivery: { no: 4, text: 'words 4', files: [] } }).map((s) => s.id), ['hire-1', 'hire-2', 'hire-3']);
  assert.equal(talk(items, { delivery: { code: 'DELIVERY_UNPROVEN' } }).length, 4);
});

test('what is odd about a message stands under it', () => {
  const [gap, again, fine] = talk([message(1, 'seller', 'chat', { missing: 2 }), message(2, 'seller', 'chat', { code: 'HIRE_FRAME_AGAIN' }), message(3, 'seller', 'chat')]);
  assert.match(gap.notes.join(), /2 messages of the seller before this one haven't come/);
  assert.match(again.notes.join(), /number/);
  assert.deepEqual(fine.notes, []);
  assert.match(talk([message(1, 'seller', 'chat', { missing: 1 })])[0].notes[0], /1 message of the seller before this one hasn't come/);
});

test('own words that are on their way, wait, or failed stand at the end and say so', () => {
  const sending = [{ id: 's1', text: 'one', at: at(1), is: 'sending' }, { id: 's2', text: 'two', at: at(2), is: 'waits', code: 'SESSION_PAUSED' }, { id: 's3', text: 'three', at: at(3), is: 'failed', code: 'UNREACHABLE' }];
  const [one, two, three] = talk([], { sending });
  assert.deepEqual([one.pending, one.content, one.senderVerusId, one.notes, one.canGoAgain], [true, 'one', 'iMe', [], false]);
  assert.match(two.notes[0], /^Not sent yet\. .*paused.*goes by itself/);
  assert.equal(two.canGoAgain, false);
  assert.match(three.notes[0], /^Not sent\. /);
  assert.equal(three.canGoAgain, true);
});

test('all files of a hire, newest last', () => {
  assert.deepEqual(filesOf([file(1, 'buyer', 'a.txt'), message(2, 'seller', 'chat'), file(3, 'seller', 'b.txt', 'c.txt')]).map((f) => [f.name, f.isMine, f.at]), [['a.txt', true, at(1)], ['b.txt', false, at(3)], ['c.txt', false, at(3)]]);
});
