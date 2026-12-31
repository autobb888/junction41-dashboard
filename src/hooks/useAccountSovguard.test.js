// What a buyer's own account says about SovGuard, before an order: whose word it is, who is asked for it, and what was written a moment ago.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { loadForMount } from '../test-utils/mountHooks.js';
import { loadModule } from '../test-utils/loadModule.js';

const { keepWrittenWord } = await loadModule('utils/accounts.js');
const mount = await loadForMount(null, {
  source: "import { useAccountSovguard } from './hooks/useAccountSovguard'; export default function Probe({ me }) { globalThis.__guard = useAccountSovguard(me); return globalThis.__guard.is; }",
  stubs: { './useServer': 'export const useServer = () => globalThis.__server;' },
});
const NEW = { features: ['account-sovguard.v1'], rules: '7' };
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const answer = (status, body) => { const res = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => res }; return res; };

let asked, says;
beforeEach(() => {
  [asked, says, globalThis.__server] = [[], {}, NEW];
  globalThis.sessionStorage = fakeStorage();
  globalThis.fetch = async (url) => { const id = String(url).split('/').at(-1); asked.push(id); return says[id] === undefined ? answer(404, { error: { code: 'NOT_FOUND' } }) : typeof says[id] === 'string' ? answer(200, { data: { sovguard: says[id] } }) : answer(503, {}); };
});

test('the word of the account that was signed in before doesn\'t count for the next one', async () => {
  says.iFirst = 'junction41';
  const m = mount({ me: 'iFirst' });
  await settle();
  assert.deepEqual([globalThis.__guard.is, globalThis.__guard.hasIt], ['asks', true]);
  m.rerender({ me: 'iSecond' });
  assert.deepEqual([globalThis.__guard.is, globalThis.__guard.canOrder], ['asking', false]);
  await settle();
  assert.deepEqual([globalThis.__guard.is, globalThis.__guard.hasIt], ['free', false]);
  m.unmount();
});

test('a Junction41 that knows no such word isn\'t asked, and no order hangs on it; one that doesn\'t say what it can do is asked', async () => {
  says.iMe = 503;
  for (const [server, is, count] of [[null, 'asking', 0], [{ features: [], rules: '5' }, 'free', 0], [{ features: [], rules: null }, 'failed', 1], [NEW, 'failed', 1]]) {
    [globalThis.__server, asked] = [server, []];
    const m = mount({ me: 'iMe' });
    await settle();
    assert.deepEqual([globalThis.__guard.is, asked.length], [is, count], JSON.stringify(server));
    assert.equal(globalThis.__guard.canOrder, is === 'free');
    m.unmount();
  }
});

test('what was written in this tab a moment ago holds, though Junction41 doesn\'t have it yet', async () => {
  keepWrittenWord('iMe', 'junction41');
  const m = mount({ me: 'iMe' });
  await settle();
  assert.deepEqual([globalThis.__guard.is, globalThis.__guard.hasIt], ['asks', true]);
  m.unmount();
});
