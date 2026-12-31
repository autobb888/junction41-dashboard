// What an account says about itself, on this side of the wire.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { loadModule } from '../test-utils/loadModule.js';

const { keepWrittenWord, stricterWord } = await loadModule('utils/accounts.js');
beforeEach(() => { globalThis.sessionStorage = fakeStorage(); });

test('the word that was just written, and the one that Junction41 has: the stricter of the two holds, for this account alone', () => {
  assert.equal(stricterWord('iMe', null), null);
  keepWrittenWord('iMe', 'junction41');
  for (const read of [null, 'none']) assert.equal(stricterWord('iMe', read), 'junction41', String(read));
  assert.equal(stricterWord('iMe', 'unreadable'), 'unreadable', 'as strict, and it has to be said');
  assert.equal(stricterWord('iOther', 'none'), 'none');
  keepWrittenWord('iMe', 'none');
  assert.equal(stricterWord('iMe', 'junction41'), 'junction41', 'the one from before still holds until the block is read');
  assert.equal(stricterWord('iMe', null), 'none');
});

test('once Junction41 has read the block, what it has counts alone: the word can change from elsewhere afterwards', () => {
  keepWrittenWord('iMe', 'junction41');
  assert.equal(stricterWord('iMe', 'junction41'), 'junction41');
  assert.equal(stricterWord('iMe', 'none'), 'none');
});

test('a browser that keeps nothing: what Junction41 has counts', () => {
  globalThis.sessionStorage = fakeStorage(() => true);
  keepWrittenWord('iMe', 'junction41');
  assert.equal(stricterWord('iMe', 'none'), 'none');
});
