// The request for a later step on the page: what a late answer, an error and a second tab do to the code on the screen.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const PROBE = `
  import { useStepRequest } from './hooks/useStepRequest';
  export default function Probe({ found = null }) {
    globalThis.__step = useStepRequest('j1', { found, onDone: (action) => globalThis.__done.push(action) });
    return null;
  }`;
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => ({ user: {}, refreshUser() {} });',
  'context/AlarmContext': 'export const useAlarm = () => (...a) => globalThis.__alarms.push(a);',
  'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__ask(...a);',
};
const asked = (deeplink = 'verus://1/a', over = {}) => ({ is: 'asked', action: 'dispute', words: 'It is late.', deeplink, lines: [], about: {}, ...over });
const problem = (code) => Object.assign(new Error(code), { code });

let clock, m, calls, answers, seen;
beforeEach(() => {
  clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  [calls, globalThis.__done, globalThis.__alarms] = [[], [], []];
  seen = new Set();
  globalThis.document = { visibilityState: 'visible', addEventListener: (_, f) => seen.add(f), removeEventListener: (_, f) => seen.delete(f) };
  answers = { step: () => asked(), stepAt: () => asked(undefined, { words: undefined }), dropStep: () => ({ is: 'dropped' }) };
  globalThis.__ask = async (type, fields) => { calls.push(type); return answers[type](fields); };
});
afterEach(() => { if (m?.mounted) m.unmount(); clock.restore(); for (const name of ['__ask', '__done', '__alarms', '__step', 'document']) delete globalThis[name]; });
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const later = async (ms) => { clock.advance(ms); await settle(); };
const step = () => globalThis.__step;
const act = async (go) => { m.act(() => { go(step()); }); await settle(); };
async function mount(props = {}) {
  m = (await loadForMount(null, { source: PROBE, stubs: STUBS }))(props);
  await settle();
}

test('what an older look still brings is dropped: a request that was taken back stays away', async () => {
  await mount();
  await act((s) => s.ask({ action: 'dispute' }));
  assert.equal(step().request.words, 'It is late.');
  let late;
  answers.stepAt = () => new Promise((r) => { late = r; });
  await later(3000);
  await act((s) => s.takeBack());
  assert.equal(step().request, null);
  late(asked());
  await settle();
  assert.deepEqual([step().request, step().end], [null, { is: 'dropped' }]);
  await act((s) => s.ask({ action: 'complete' }));
  assert.equal(step().end, null, 'the next one starts anew');
});

test('the next step is asked for before the answer to "Cancel" is here: that answer says nothing about it', async () => {
  await mount({ found: asked() });
  let late;
  answers.dropStep = () => new Promise((r) => { late = r; });
  await act((s) => s.takeBack());
  await act((s) => s.ask({ action: 'complete' }));
  late({ is: 'dropped' });
  await settle();
  assert.deepEqual([step().request?.is, step().end], ['asked', null]);
});

test('one look at a time, and the words stay beside the code though a look brings none', async () => {
  await mount();
  await act((s) => s.ask({ action: 'dispute' }));
  await later(3000);
  assert.equal(step().request.words, 'It is late.');
  answers.stepAt = () => new Promise(() => {});
  const before = calls.length;
  await later(3000);
  await later(3000);
  assert.equal(calls.length, before + 1);
});

test('another request that another tab asked for has no words of this one beside it', async () => {
  await mount();
  await act((s) => s.ask({ action: 'dispute' }));
  answers.stepAt = () => asked('verus://1/b', { action: 'complete', words: undefined });
  await later(3000);
  assert.deepEqual([step().request.deeplink, step().request.words], ['verus://1/b', null]);
});

test('a look that fails takes no code away that the phone may be reading, and the next one goes on', async () => {
  await mount();
  await act((s) => s.ask({ action: 'dispute' }));
  answers.stepAt = () => { throw problem('WORKER_FAILED'); };
  await later(3000);
  assert.deepEqual([step().request?.deeplink, step().request?.words, step().problem.code], ['verus://1/a', 'It is late.', 'WORKER_FAILED']);
  answers.stepAt = () => ({ is: 'done', action: 'dispute' });
  await later(3000);
  assert.deepEqual([step().request, step().problem, globalThis.__done], [null, null, ['dispute']]);
});

test('Junction41 refuses it: the code goes, the reason stays, and nothing counts as done', async () => {
  await mount({ found: asked() });
  answers.stepAt = () => ({ is: 'refused', code: 'DISPUTE_CHANGED' });
  await later(3000);
  assert.deepEqual([step().request, step().problem.code, globalThis.__done], [null, 'DISPUTE_CHANGED', []]);
  const before = calls.length;
  await later(30_000);
  assert.equal(calls.length, before, 'nothing is asked for one that is over');
});

test('the phone was faster than the button: it is done', async () => {
  await mount({ found: asked() });
  answers.dropStep = () => ({ is: 'done', action: 'dispute' });
  await act((s) => s.takeBack());
  assert.deepEqual([step().request, globalThis.__done], [null, ['dispute']]);
});

test('an answer that is another request than the browser asked for is an alarm, once', async () => {
  answers.step = () => { throw problem('SIGN_REQUEST_WRONG'); };
  await mount();
  await act((s) => s.ask({ action: 'complete' }));
  await act((s) => s.ask({ action: 'complete' }));
  assert.deepEqual(globalThis.__alarms.map(([, code]) => code), ['SIGN_REQUEST_WRONG']);
  assert.equal(step().request, null);
  m.unmount();
  await mount({ found: asked() });
  answers.stepAt = () => ({ is: 'refused', code: 'SIGN_REQUEST_WRONG' });
  await later(3000);
  assert.equal(globalThis.__alarms.length, 2, 'the same, found out later');
});

test('who comes back from their wallet is answered at once, and only while the phone has something', async () => {
  await mount({ found: asked() });
  calls.length = 0;
  answers.stepAt = () => ({ is: 'done', action: 'dispute' });
  for (const look of seen) look();
  await settle();
  assert.deepEqual([calls, globalThis.__done, seen.size], [['stepAt'], ['dispute'], 0]);
});

test('one that was found here can be long over: how it stands is asked at once', async () => {
  answers.stepAt = () => ({ is: 'ended', isSure: true });
  await mount({ found: asked() });
  assert.deepEqual([calls, step().request, step().end], [['stepAt'], null, { is: 'ended', isSure: true }]);
});
