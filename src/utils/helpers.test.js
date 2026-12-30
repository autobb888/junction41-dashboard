// What a hire says of helpers: from what its buyer signed, and never from anything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idOf } from '../test-utils/phone.js';
import { hireLine, saysHelpers } from '../test-utils/hireLine.js';
import { loadModule } from '../test-utils/loadModule.js';
import { isSameSums } from './sameSums.js';

const { areAllowed, helperIn, helpersOf } = await loadModule('utils/helpers.js');
const SUMS = { perHire: '3', perDay: '10' };

test('yes and no come out of the signed line, the sums out of the listing that it names', () => {
  assert.deepEqual(helpersOf(saysHelpers({ helpers: true })), { isAllowed: true, sums: SUMS });
  assert.deepEqual(helpersOf(saysHelpers({ helpers: false })), { isAllowed: false, sums: SUMS });
  assert.deepEqual([true, false].map((helpers) => areAllowed(saysHelpers({ helpers }))), [true, false]);
});

test('what Junction41 says beside the line changes nothing', () => {
  const no = saysHelpers({ helpers: false });
  assert.deepEqual(helpersOf({ ...no, terms: { ...no.terms, helpers: { perHire: '99', perDay: '99' } } }), { isAllowed: false, sums: SUMS });
  const [yes, other] = [saysHelpers({ helpers: true }), saysHelpers({ helpers: true, sums: { perHire: '99', perDay: '99' } })];
  assert.deepEqual(helpersOf({ ...yes, terms: other.terms }), { isAllowed: true, sums: null }, "another listing than the signed one isn't believed");
  assert.deepEqual(helpersOf({ hire: yes.hire }), { isAllowed: true, sums: null });
});

test('nothing is said where there was nothing to allow, or where there is no line that this page can read', () => {
  assert.equal(helpersOf(saysHelpers({ helpers: false, sums: null })), null);
  const broken = saysHelpers({ helpers: true });
  for (const job of [undefined, null, {}, { hire: null }, { hire: { text: null } }, { hire: { text: 'J41-JOB|v:2|x' } }, { ...broken, hire: { text: `${broken.hire.text}x` } }, { hire: { text: hireLine({ helpers: false }) } }]) {
    assert.deepEqual([helpersOf(job), areAllowed(job)], [null, false], JSON.stringify(job)?.slice(0, 60));
  }
});

test('two sums are the same only if both are', () => {
  assert.ok(isSameSums(SUMS, { perDay: '10', perHire: '3' }));
  assert.ok(isSameSums(null, null));
  for (const other of [null, undefined, { ...SUMS, perHire: '4' }, { ...SUMS, perDay: '11' }]) assert.ok(!isSameSums(SUMS, other), JSON.stringify(other));
});

test("the sentences of a seller's program that name a helper, and no other message", () => {
  const id = idOf('a helper');
  const named = helperIn(`I'm giving a part of this to helper 12: two words.x@ (${id}), with its listing "x", for 2 VRSCTEST. I pay that, you don't.`);
  assert.equal(named, null, 'no name as the program writes one');
  const gives = `I'm giving a part of this to helper 12: linguist.x@ (${id}), with its listing "a: b", for 2 VRSCTEST. I pay that, you don't.`;
  const { before, words, after, ...who } = helperIn(gives);
  assert.deepEqual([before + words + after, who], [gives, { account: id, name: 'linguist.x@' }]);
  assert.equal(helperIn(`Helper 1 wasn't hired after all, and got nothing from me: ${id}, with its listing "x".`).name, id);
  for (const other of ['', 'Hello.', `Pay ${id}.`, `To helper 1: ask ${id} for it.`, `helper 1: ${id}`, `Helper: ${id}, with its listing "x"`, `One line.\nhelper 1: ${id}, with its listing "x"`]) assert.equal(helperIn(other), null, other);
});

test('a message that somebody made to stop the page is read in no time', () => {
  const long = 'helper 1 '.repeat(40_000);
  const from = performance.now();
  assert.equal(helperIn(long), null);
  assert.ok(performance.now() - from < 200);
});
