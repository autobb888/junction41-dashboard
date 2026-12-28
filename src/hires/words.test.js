import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hireWords, monthOf } from './words.js';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const codesIn = (file, pattern) => [...read(file).matchAll(pattern)].map((m) => m[1]);

test('each code that the worker can say has a sentence, plain and with nothing of the code in it', () => {
  const thrown = [
    ...['core.js', 'key.js', 'codes.js', '../utils/talkToWorker.js'].flatMap((file) => codesIn(file, /(?:failure|end)\('([A-Z_]+)'|code: '([A-Z_]+)'/g)),
    ...codesIn('hireWorker.js', /'(no-[a-z]+)'/g), 'WORKER_FAULT', 'FORGOTTEN', 'KEY_ANSWER_WRONG', 'HIRE_KEY_NOT_HERE', 'NOT_FOUND', 'UNREACHABLE', 'RATE_LIMITED', 'CHAIN_SYNCING', 'SEAL_OPEN_FAILED', 'SEAL_SPENDING_KEY',
  ].filter((code) => code && code !== 'STOPPED');
  for (const code of ['SIGNED_OUT', 'OTHER_PERSON', 'KEY_REQUEST_WRONG', 'WORKER_FAILED', 'no-locks']) assert.ok(thrown.includes(code), code);
  for (const code of thrown) {
    const text = hireWords({ code }, 'mia@');
    assert.match(text, /^[A-Z].*\.$/s, code);
    assert.ok(!text.includes(code), code);
  }
  assert.match(hireWords({ code: 'constructor' }, 'mia@'), /constructor/);
});

test('the month of a key', () => {
  assert.deepEqual([0, 11, 12, 299].map(monthOf), ['January 2026', 'December 2026', 'January 2027', 'December 2050']);
});
