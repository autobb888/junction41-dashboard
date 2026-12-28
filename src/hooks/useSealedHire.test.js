// What the page does with an open sealed hire: when it looks, what it keeps, and what happens to words and files that don't go at once.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sealedJob } from '../test-utils/sealedJobs.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const PROBE = `
  import { useSealedHire } from './hooks/useSealedHire';
  export default function Probe({ job, ...how }) { globalThis.__hire = useSealedHire(job, how); return null; }`;
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => globalThis.__auth;',
  'context/AlarmContext': 'export const useAlarm = () => globalThis.__alarm;',
  'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__ask(...a); export const hireProblem = () => globalThis.__lacks;',
};
const AGREED = { payTo: 'iSeller', amount: '2', fee: '0.1', currency: 'VRSCTEST' };
const item = (no, over = {}) => ({ type: 'message', no, at: `t${no}`, by: 'seller', isMine: false, kind: 'chat', text: `words ${no}`, files: [], missing: 0, code: null, ...over });
const mine = (no, text) => item(no, { by: 'buyer', isMine: true, text });
const opened = (over = {}) => ({ is: 'open', seller: 'taken', order: 'Do it.', owner: null, status: 'in_progress', agreed: AGREED, items: [], last: 0, unsent: { count: 0, code: null }, delivery: null, isLostThere: false, ...over });
const problem = (code, field) => Object.assign(new Error(code), { code, field });

let clock, m, asked, answers, alarms, who;
beforeEach(() => {
  clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  [asked, alarms, who] = [[], [], 0];
  answers = { hire: () => opened() };
  globalThis.__lacks = null;
  globalThis.__auth = { user: { verusId: 'iMe' }, refreshUser: () => { who += 1; } };
  globalThis.__alarm = (text, code) => alarms.push([text, code]);
  globalThis.__ask = async (type, fields, tell) => { asked.push([type, fields]); return answers[type](fields, tell); };
});
afterEach(() => { if (m?.mounted) m.unmount(); clock.restore(); for (const name of ['__lacks', '__auth', '__alarm', '__ask', '__hire']) delete globalThis[name]; });
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const later = async (ms) => { clock.advance(ms); await settle(); };
async function mount(job = sealedJob(), how) {
  m = (await loadForMount(null, { source: PROBE, stubs: STUBS }))({ job, ...how });
  await settle();
}
const again = async (job, how) => { m.rerender({ job, ...how }); await settle(); };
const hire = () => globalThis.__hire;
const looks = () => asked.filter(([type]) => type === 'hire').map(([, f]) => f.after);

test('nothing is asked for a hire that is no sealed one of theirs, and none for one in the background', async () => {
  const plain = sealedJob();
  delete plain.sealed;
  for (const job of [null, plain, sealedJob({ buyerVerusId: 'iOther' })]) {
    await mount(job);
    assert.equal(hire(), null);
    m.unmount();
  }
  await mount(sealedJob(), { active: false });
  assert.deepEqual([hire().is, hire().agreed, asked], ['looking', null, []]);
  await again(sealedJob(), { active: true });
  assert.equal(hire().is, 'open');
});

test('it reads on from where it was: at news, at a change of the hire, and not twice for one', async () => {
  answers.hire = ({ after }) => opened({ items: [item(1), item(2), item(3)].filter((i) => i.no > after).slice(0, 2), last: Math.min(3, after + 2) });
  await mount();
  assert.deepEqual([looks(), hire().items.map((i) => i.no)], [[0], [1, 2]]);
  await again(sealedJob(), { news: 1 });
  assert.deepEqual([looks(), hire().items.map((i) => i.no)], [[0, 2], [1, 2, 3]]);
  await again(sealedJob({ status: 'delivered' }), { news: 1 });
  await again(sealedJob({ status: 'delivered' }), { news: 1 });
  assert.deepEqual(looks(), [0, 2, 3]);
  await later(60_000);
  assert.equal(looks().length, 3, 'and nothing by itself while all is well');
});

test('news during a look is looked at once more after it', async () => {
  let go;
  answers.hire = () => new Promise((r) => { go = () => r(opened()); });
  await mount();
  await again(sealedJob(), { news: 1 });
  await again(sealedJob(), { news: 2 });
  assert.equal(asked.length, 1);
  go();
  await settle();
  assert.equal(asked.length, 2);
  go();
  await settle();
  assert.equal(asked.length, 2);
});

test('another hire or another person never sees what was open before', async () => {
  answers.hire = ({ jobId }) => (jobId === 'j1' ? opened({ order: 'secret' }) : new Promise(() => {}));
  await mount();
  assert.equal(hire().order, 'secret');
  await again(sealedJob({ id: 'j2' }));
  assert.deepEqual([hire().is, hire().order, hire().agreed], ['looking', undefined, null]);
});

test('an answer that comes late, for the hire before, is dropped', async () => {
  let first;
  answers.hire = ({ jobId }) => (jobId === 'j1' ? new Promise((r) => { first = () => r(opened({ order: 'the first' })); }) : opened({ order: 'the second' }));
  await mount();
  await again(sealedJob({ id: 'j2' }));
  first();
  await settle();
  assert.equal(hire().order, 'the second');
});

test('while Junction41 is away it stays as it was and asks again; what an alarm is about is not paid', async () => {
  await mount();
  answers.hire = () => { throw problem('UNREACHABLE'); };
  await again(sealedJob(), { news: 1 });
  assert.deepEqual([hire().is, hire().agreed, hire().problem.code, alarms], ['open', AGREED, 'UNREACHABLE', []]);
  await later(15_000);
  assert.equal(asked.length, 3);

  answers.hire = () => { throw problem('HIRE_VIEW_DIFFERS', 'PayTo'); };
  await later(15_000);
  assert.deepEqual([hire().is, hire().agreed], ['open', null]);
  assert.deepEqual([alarms.length, alarms[0][1]], [1, 'HIRE_VIEW_DIFFERS (PayTo)']);
  assert.match(alarms[0][0], /^Don't pay\./);
  await later(60_000);
  assert.equal(asked.length, 4, 'after an alarm it asks nothing by itself');
  await again(sealedJob(), { news: 2 });
  assert.equal(alarms.length, 1, 'and says the same only once');

  answers.hire = () => opened();
  hire().look();
  await settle();
  assert.deepEqual([hire().problem, hire().agreed], [undefined, AGREED]);
});

test('a hire that never opened is failed and nobody is paid, also when the trouble passes', async () => {
  answers.hire = () => { throw problem('UNREACHABLE'); };
  await mount();
  assert.deepEqual([hire().is, hire().agreed], ['failed', null]);
  answers.hire = () => { throw problem('SIGNED_OUT'); };
  await later(15_000);
  assert.equal(who, 1);
});

test('own words stand there at once and give way to what came back; two that are the same are two', async () => {
  let said = 0;
  answers.say = async () => { said += 1; return { code: null, refused: 0 }; };
  await mount();
  assert.equal(hire().say('  \n'), false);
  answers.hire = () => new Promise(() => {});
  assert.equal(hire().say(' yes '), true);
  hire().say('yes');
  await settle();
  assert.deepEqual([hire().sending.map((s) => [s.text, s.is]), said], [[['yes', 'sending'], ['yes', 'sending']], 2]);
});

test('what came back takes the place of one of them each', async () => {
  answers.say = async () => ({ code: null, refused: 0 });
  await mount();
  answers.hire = () => opened({ items: [mine(1, 'yes')], last: 1 });
  hire().say('yes');
  hire().say('yes');
  answers.hire = ({ after }) => opened({ items: after === 0 ? [mine(1, 'yes')] : [], last: 1 });
  await settle();
  assert.deepEqual([hire().items.length, hire().sending.length], [1, 1]);
});

test('words that wait say so and go by themselves; those that failed go again when the person says so', async () => {
  answers.say = async () => ({ code: 'SESSION_PAUSED', refused: 0 });
  await mount();
  answers.hire = () => opened({ unsent: { count: 1, code: 'SESSION_PAUSED' } });
  hire().say('later');
  await settle();
  assert.deepEqual(hire().sending.map((s) => [s.text, s.is, s.code]), [['later', 'waits', 'SESSION_PAUSED']]);
  answers.hire = () => opened({ items: [mine(1, 'later')], last: 1 });
  await later(15_000);
  assert.deepEqual([hire().sending, hire().items.length], [[], 1]);

  answers.say = async () => { throw problem('HIRE_MESSAGE_TOO_LONG'); };
  answers.hire = () => opened();
  hire().say('long');
  await settle();
  const [failed] = hire().sending;
  assert.deepEqual([failed.is, failed.code], ['failed', 'HIRE_MESSAGE_TOO_LONG']);
  const before = asked.filter(([type]) => type === 'say').length;
  answers.say = async () => ({ code: null, refused: 0 });
  hire().again(failed.id);
  hire().again('another');
  await settle();
  assert.equal(asked.filter(([type]) => type === 'say').length, before + 1);
  answers.say = async () => ({ code: null, refused: 1 });
  hire().say('one too many');
  await settle();
  assert.deepEqual([hire().sending.at(-1).is, hire().sending.at(-1).code], ['failed', 'FRAMES_FULL']);
});

test('a file says how far it is, and why it did not go', async () => {
  let tell, end;
  answers.sendFile = (_, say) => { tell = say; return new Promise((resolve, reject) => { end = { resolve, reject }; }); };
  await mount();
  const file = { name: 'a.txt' };
  let gone;
  hire().sendFile(file).then((r) => { gone = r; });
  await settle();
  m.act(() => tell({ sent: 1, of: 3 }));
  assert.deepEqual(hire().upload, { name: 'a.txt', sent: 1, of: 3 });
  end.reject(problem('FILE_TOO_LARGE'));
  await settle();
  assert.deepEqual([gone, hire().upload, hire().trouble.code], [false, null, 'FILE_TOO_LARGE']);
  hire().sendFile(file).then((r) => { gone = r; });
  await settle();
  assert.equal(hire().trouble, null);
  end.resolve({ code: 'UNREACHABLE', refused: 0 });
  await settle();
  assert.deepEqual([gone, hire().trouble], [true, { code: 'UNREACHABLE', isWaiting: true }]);
});

test('a browser that is too old asks for nothing and pays nobody, and nothing is asked after 90 days', async () => {
  globalThis.__lacks = 'no-worker';
  await mount();
  assert.deepEqual([hire().is, hire().problem.code, hire().agreed, asked], ['failed', 'no-worker', null, []]);
  m.unmount();
  globalThis.__lacks = null;
  await mount(sealedJob({ status: 'completed', textsRemovedAt: '2026-12-01T00:00:00Z' }));
  assert.deepEqual([hire().is, asked], ['removed', []]);
});
