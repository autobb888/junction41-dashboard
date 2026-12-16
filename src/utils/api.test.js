// Task 9 fix round 1 (I-1): apiFetch's 429 sleep-and-retry can be turned off per call. The per-identity authenticity
// loader turns it off, so a rate limit shows the card's "unavailable" state at once instead of holding it for up to
// two Retry-After sleeps (about two minutes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { Buffer } from 'node:buffer';

const SRC = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
async function loadApi() {
  const out = await esbuild.build({
    entryPoints: [path.join(SRC, 'utils/api.js')], bundle: true, write: false, format: 'esm', platform: 'node',
    define: { 'import.meta.env': '{"VITE_API_URL":""}' },
  });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
}
const r429 = () => new Response('{}', { status: 429, headers: { 'retry-after': '0' } });

test('a 429 is retried by default, and not at all with retry429: false', async () => {
  const { apiFetch } = await loadApi();
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => { calls.push({ url, opts }); return r429(); };
  try {
    const res = await apiFetch('/v1/identity/iA/authenticity', { retry429: false });
    assert.equal(res.status, 429);
    assert.equal(calls.length, 1, 'no retry');
    assert.equal('retry429' in calls[0].opts, false, 'the option is not passed to fetch');
    calls.length = 0;
    await apiFetch('/v1/services/categories');
    assert.equal(calls.length, 3, 'the default still retries twice');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a read with a signal of its own waits for nobody and is waited for by nobody; the others still share one', async () => {
  const { apiFetch } = await loadApi();
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = (url, { signal } = {}) => new Promise((answer, reject) => {
    calls.push({ signal, answer: (body) => answer(new Response(body)) });
    signal?.addEventListener('abort', () => reject(signal.reason));
  });
  try {
    const URL_ = '/v1/datasets/sales/iA/1/keyreq/iB';
    const limit = new AbortController();
    const [shared, alsoShared, stuck, later] = [apiFetch(URL_), apiFetch(URL_), apiFetch(URL_, { signal: limit.signal }), apiFetch(URL_, { signal: new AbortController().signal })];
    assert.equal(calls.length, 3, 'the two without a signal are one request');
    assert.equal(calls[1].signal, limit.signal);
    calls[2].answer('fresh');
    assert.equal(await (await later).text(), 'fresh', 'not held up by the stuck ones');
    limit.abort(new Error('too long'));
    await assert.rejects(stuck, /too long/);
    calls[0].answer('shared');
    assert.deepEqual([await (await shared).text(), await (await alsoShared).text()], ['shared', 'shared'], "not ended by somebody else's signal");
  } finally {
    globalThis.fetch = realFetch;
  }
});
