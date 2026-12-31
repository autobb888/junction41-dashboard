import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';

const { beginningOf, shownOf } = await loadModule('utils/shownLines.js');

const frame = (sender, kind) => JSON.stringify({ h: { v: 2, sender, kind } });
const place = { hash: 'a'.repeat(64), no: 3, storedAt: '2026-12-20T10:00:00.000Z', shownBy: 'iMe', shownAt: '2026-12-21T10:00:00.000Z' };
const line = (sender, kind, content) => shownOf([{ ...place, line: { frame: frame(sender, kind), kf: 'k', content } }])[0].words;

test('the words of each kind, and the order', () => {
  assert.deepEqual(line('seller', 'chat', '{"text":"no JSON here"}'), { by: 'seller', what: 'Message', text: '{"text":"no JSON here"}', amount: '' });
  assert.deepEqual(line('seller', 'delivery', '{"manifest":null,"text":"Done."}'), { by: 'seller', what: 'Delivery', text: 'Done.', amount: '' });
  assert.deepEqual(line('seller', 'budget_reason', '{"amount":"5","breakdown":null,"currency":"VRSC","text":"More."}'), { by: 'seller', what: 'Reason for a higher price', text: 'More.', amount: '5 VRSC' });
  assert.deepEqual(shownOf([{ ...place, hash: null, no: null, order: { text: 'Translate this.', kd: 'k' } }])[0].words, { by: 'buyer', what: 'Order', text: 'Translate this.', amount: '' });
});

test('what can\'t be read is no line of anybody\'s', () => {
  for (const [what, entry] of Object.entries({
    'closed at Junction41': { ...place, line: null }, 'the order closed': { ...place, hash: null, order: null }, 'no line at all': place,
    'no frame': { ...place, line: { frame: 'x', content: 'Hello' } }, 'nobody\'s': { ...place, line: { frame: frame('admin', 'chat'), content: 'Hello' } }, 'a name of the language': { ...place, line: { frame: frame('constructor', 'chat'), content: 'x' } },
    'a list of files': { ...place, line: { frame: frame('seller', 'file'), content: '{"text":"keys"}' } }, 'the private note': { ...place, line: { frame: frame('buyer', 'review_note'), content: 'private' } },
    'a delivery without words': { ...place, line: { frame: frame('seller', 'delivery'), content: '[]' } }, 'no text': { ...place, line: { frame: frame('seller', 'chat'), content: 7 } },
  })) assert.equal(shownOf([entry])[0].words, null, what);
  for (const none of [undefined, null, {}, 'x', [null, 7]]) assert.deepEqual(shownOf(none), []);
});

test('characters that nobody can see are named; lines, tabs and spaces stay', () => {
  assert.equal(line('buyer', 'chat', 'a  b\r\n\tc\u202Etxt\u200B').text, 'a  b\n\tc[hidden U+202E]txt[hidden U+200B]');
});

test('a long one has a beginning, a short one is whole', () => {
  assert.equal(beginningOf('short\ntext'), null);
  assert.equal(beginningOf(Array.from({ length: 12 }, (_, i) => `${i}`).join('\n')).split('\n').length, 10);
  assert.ok(beginningOf('😀'.repeat(2000)).length <= 700);
  assert.ok(!/[\uD800-\uDBFF]$/.test(beginningOf(`x${'😀'.repeat(2000)}`)), 'no half of a character');
});
