// What a page reads comes, is refused, or is given up after ten seconds: the page never waits without an end.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readSoon, READ_LIMIT_MS } from './said.js';

const flush = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
const refusal = (status, code) => new Response(JSON.stringify({ error: { code, message: 'No.' } }), { status });

test('an answer and a refusal are told as they come, and a 429 is not waited for', async () => {
  let asked;
  assert.deepEqual(await readSoon((within) => { asked = within; return Response.json({ data: [1], meta: { total: 1 } }); }), { data: [1], meta: { total: 1 } });
  assert.equal(asked.retry429, false);
  assert.deepEqual((await readSoon(() => refusal(429, 'RATE_LIMITED'))).error, { status: 429, code: 'RATE_LIMITED', message: 'No.' });
  assert.equal((await readSoon(async () => { throw new TypeError('no network'); })).error.status, undefined);
});

test('no answer, or one that stops halfway, is given up after the limit', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const gone = (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    for (const ask of [({ signal }) => gone(signal), async ({ signal }) => ({ ok: true, status: 200, json: () => gone(signal) })]) {
      let answer;
      readSoon(ask).then((a) => { answer = a; });
      await flush();
      mock.timers.tick(READ_LIMIT_MS - 1);
      await flush();
      assert.equal(answer, undefined);
      mock.timers.tick(1);
      for (let i = 0; i < 4; i++) await flush();
      assert.ok(answer?.error);
    }
    assert.equal(READ_LIMIT_MS, 10_000);
  } finally { mock.timers.reset(); }
});
