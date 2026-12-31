// One job's data, shared by the job page and the swam manager. The job page's own tests (JobDetailPage.fetch and
// .review) cover what moved here unchanged; these cover `active` and `initialJob`, which only the swam manager uses.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';
import { RUN_BY } from '../test-utils/runBy.js';
import { NOW, PAID, saleJob, seen } from '../test-utils/saleJobs.js';

const PROBE = `
  import { useJobSession } from './hooks/useJobSession';
  export default function Probe({ active, initialJob = null }) {
    const s = useJobSession('j1', { user: { verusId: 'iBuyer' }, active, initialJob });
    globalThis.__session = s;
    return 'status=' + (s.job ? s.job.status : 'none') + ' loading=' + s.loading + ' pay=' + s.autoOpenPayment + ' review=' + s.reviewWindow.shown;
  }`;
const STUBS = { 'utils/api': 'export function apiFetch(url, options) { return globalThis.__api(url, options); }' };

const job = (over = {}) => ({ id: 'j1', jobHash: 'h1', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', amount: 1, currency: 'VRSC', payment: {}, timestamps: {}, ...over });
const paid = { txid: 't', platformFeeTxid: 'f', verified: true };

let urls, clock, server, mounted;
beforeEach(() => {
  urls = [];
  mounted = [];
  server = job();
  clock = installFakeTimers(Date.parse('2026-12-15T10:00:00Z'));
  globalThis.__api = async (url) => {
    urls.push(url);
    if (url === '/v1/jobs/j1') return { ok: true, status: 200, json: async () => ({ data: server }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); clock.restore(); });

const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const jobCalls = () => urls.filter((u) => u === '/v1/jobs/j1').length;
async function open(props) {
  const m = (await loadForMount(null, { source: PROBE, stubs: STUBS }))(props);
  mounted.push(m);
  await flush();
  return m;
}

test('in the background with a job already in hand: it shows that job, asks for nothing and runs no timer', async () => {
  for (const over of [{ status: 'delivered' }, { status: 'accepted' }, { status: 'completed', serviceType: 'dataset' }]) {
    const m = await open({ active: false, initialJob: job(over) });
    assert.match(m.text(), new RegExp(`status=${over.status} loading=false`));
    assert.deepEqual(urls, []);
    assert.deepEqual(clock.active(), []);
  }
});

test('coming to the front fetches once, then every 5 s while the job waits on someone', async () => {
  for (const status of ['requested', 'accepted', 'delivered', 'rework']) {
    server = job({ status, payment: paid });
    const m = await open({ active: false, initialJob: server });
    urls = [];
    m.rerender({ active: true, initialJob: server });
    await flush();
    assert.equal(jobCalls(), 1, status);
    assert.deepEqual(clock.active(), [{ ms: 5000 }], status);
    clock.advance(5000);
    await flush();
    assert.equal(jobCalls(), 2, status);
    m.rerender({ active: false, initialJob: server });
    assert.deepEqual(clock.active(), [], `${status}: the timer stops in the background`);
    m.unmount();
  }
});

test('a job that waits on nobody is fetched once and not polled', async () => {
  await open({ active: true, initialJob: job() });
  assert.equal(jobCalls(), 1);
  assert.deepEqual(clock.active(), []);
});

test("the seller's address can't be told: the job is read every 5 s for a minute, then every half minute, until it is there", async () => {
  page();
  for (const [what, make] of [['running', (payment) => job({ payment: { ...paid, ...payment } })], ['paused', (payment) => job({ status: 'paused', payment })], ['to be paid', (payment) => job({ status: 'accepted', payment })], ['an order for data', (payment) => order('sealed', { payment })]]) {
    server = make({ address: null, addressUnknown: true });
    const m = await open({ active: true, initialJob: server });
    const pass = async (seconds) => { const before = jobCalls(); for (let s = 0; s < seconds; s += 5) { clock.advance(5000); await flush(); } return jobCalls() - before; };
    assert.deepEqual([await pass(60), await pass(120)], [12, 4], what);
    assert.equal(clock.active().length, 1, `${what}: one timer`);
    server = make({ address: 'RSeller' });
    await pass(30);
    const before = clock.active();
    assert.deepEqual(before, ['running', 'paused'].includes(what) ? [] : [{ ms: 5000 }], `${what}: as always again`);
    if (before.length) assert.equal(await pass(20), 4, what);
    m.rerender({ active: false, initialJob: server });
    assert.deepEqual(clock.active(), [], what);
    m.unmount();
  }
});

test('a hire of a hosted sovagent that names somebody else than its owner to be paid is read again until it names the owner, and not once it is over', async () => {
  for (const status of ['in_progress', 'paused']) {
    server = job({ status, runBy: RUN_BY, payment: { address: 'iSeller' } });
    const m = await open({ active: true, initialJob: server });
    assert.deepEqual(clock.active(), [{ ms: 5000 }], status);
    server = job({ status, runBy: RUN_BY, payment: { address: RUN_BY.owner } });
    clock.advance(5000);
    await flush();
    assert.deepEqual(clock.active(), [], status);
    m.unmount();
  }
  server = job({ status: 'completed', runBy: RUN_BY, payment: { address: 'iSeller' } });
  await open({ active: true, initialJob: server });
  assert.deepEqual(clock.active(), []);
});

test('in the background an unpaid accepted job does not open its payment; at the front it does', async () => {
  server = job({ status: 'accepted' });
  const m = await open({ active: false, initialJob: server });
  assert.match(m.text(), /pay=false/);
  m.rerender({ active: true, initialJob: server });
  await flush();
  assert.match(m.text(), /pay=true/);
});

test('the payment opens on the job as it is now, never on an old copy that was still unpaid', async () => {
  server = job({ status: 'accepted', payment: { txid: 't', platformFeeTxid: 'f' } });
  const seen = [];
  const m = await open({ active: false, initialJob: job({ status: 'accepted' }) });
  m.rerender({ active: true, initialJob: job({ status: 'accepted' }) });
  seen.push(m.text());
  await flush();
  seen.push(m.text());
  for (const t of seen) assert.match(t, /pay=false/);
});

test('coming back to an accepted job whose payment was closed does not open it again', async () => {
  server = job({ status: 'accepted' });
  const m = await open({ active: true, initialJob: server });
  assert.match(m.text(), /pay=true/);
  m.act(() => globalThis.__session.paymentOpened());
  assert.match(m.text(), /pay=false/);
  m.rerender({ active: false, initialJob: server });
  m.rerender({ active: true, initialJob: server });
  await flush();
  assert.match(m.text(), /pay=false/);
});

test('a paid, finished job opens the review window at the front only', async () => {
  server = job({ status: 'completed', payment: paid });
  const m = await open({ active: false, initialJob: job({ payment: paid }) });
  await globalThis.__session.refresh();
  await flush();
  assert.match(m.text(), /status=completed .*review=false/);
  m.rerender({ active: true, initialJob: job({ payment: paid }) });
  await flush();
  assert.match(m.text(), /review=true/);
});

test('the review window waits for what Junction41 says of a review once the work is accepted, and one that is there keeps it shut', async () => {
  server = job({ status: 'delivered', payment: paid, sealed: {} });
  const m = await open({ active: true });
  assert.match(m.text(), /status=delivered .*review=false/);
  let say;
  const jobs = globalThis.__api;
  globalThis.__api = (url) => (url === '/v1/reviews/job/h1' ? new Promise((resolve) => { say = resolve; }) : jobs(url));
  server = job({ status: 'completed', payment: paid, sealed: {} });
  globalThis.__session.refresh();
  await flush();
  assert.match(m.text(), /status=completed .*review=false/, 'nobody has said yet whether there is one');
  say({ ok: true, status: 200, json: async () => ({ data: { rating: 4, message: '' } }) });
  await flush();
  assert.match(m.text(), /review=false/);
  assert.equal(globalThis.__session.reviewWithStep.isThere, true);
});

test('while a review waits for the phone with the yes to the work, the window stays shut, and it opens where nothing came of it', async () => {
  server = job({ status: 'delivered', payment: paid, sealed: {} });
  const m = await open({ active: true });
  const { goes } = globalThis.__session.reviewWithStep;
  m.act(() => goes(true));
  server = job({ status: 'completed', payment: paid, sealed: {} });
  await globalThis.__session.refresh();
  await flush();
  assert.match(m.text(), /status=completed .*review=false/);
  m.act(() => { globalThis.__session.reviewWithStep.over(null); goes(false); });
  await flush();
  assert.match(m.text(), /review=false/, 'asked anew first');
  await globalThis.__session.refresh();
  await flush();
  assert.match(m.text(), /review=true/);
});

test('refresh in the background asks for the job once', async () => {
  server = job({ status: 'delivered' });
  const m = await open({ active: false, initialJob: job() });
  await globalThis.__session.refresh();
  await flush();
  assert.equal(jobCalls(), 1);
  assert.match(m.text(), /status=delivered/);
  assert.deepEqual(clock.active(), []);
});

// An order for a dataset: the server's stage says how often it can change, and nobody reads a page that is hidden.
const order = (stage, over) => saleJob(stage, { id: 'j1', jobHash: 'h1', buyerVerusId: 'iBuyer', ...over });
let pageListeners;
function page() {
  pageListeners = [];
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener: (ev, fn) => { if (ev === 'visibilitychange') pageListeners.push(fn); },
    removeEventListener: (ev, fn) => { pageListeners = pageListeners.filter((f) => f !== fn); },
  };
}

test('an order is read again every 5 s while a payment is awaited, more slowly otherwise, and not once nothing can change', async () => {
  page();
  clock.restore();
  clock = installFakeTimers(NOW);
  const seenAll = { paymentsSeen: ['fee', 'labour'].map((side) => ({ ...seen(side), leg: 'hire:j1' })) };
  for (const [stage, over, ms] of [['hired', {}, 15_000], ['sealed', {}, 5_000], ['sealed', seenAll, 5_000], ['expired', {}, 5_000], ['released', {}, 15_000], ['released', { status: 'completed' }, 0], ['declined', {}, 0], ['closed', {}, 0]]) {
    server = order(stage, over);
    const m = await open({ active: true, initialJob: server });
    assert.deepEqual(clock.active(), ms ? [{ ms }] : [], `${stage} ${ms}`);
    const before = jobCalls();
    clock.advance(ms);
    await flush();
    assert.equal(jobCalls() - before, ms ? 1 : 0, stage);
    m.unmount();
  }
  assert.deepEqual(pageListeners, []);
});

test('an order on a page that is hidden is not read; it is as soon as the page is looked at again', async () => {
  page();
  clock.restore();
  clock = installFakeTimers(NOW);
  server = order('sealed');
  await open({ active: true, initialJob: server });
  globalThis.document.visibilityState = 'hidden';
  for (const fn of pageListeners) fn();
  clock.advance(20_000);
  await flush();
  assert.equal(jobCalls(), 1);
  globalThis.document.visibilityState = 'visible';
  for (const fn of pageListeners) fn();
  await flush();
  assert.equal(jobCalls(), 2);
});

test('a read of an order that hangs ends after a while; one of other work waits as it always did', async () => {
  page();
  const signals = [];
  const answer = globalThis.__api;
  globalThis.__api = (url, options) => { if (url === '/v1/jobs/j1') signals.push(options?.signal); return answer(url); };
  const real = { setTimeout: globalThis.setTimeout };
  const limits = [];
  globalThis.setTimeout = (fn, ms, ...rest) => { if (!(ms >= 1000)) return real.setTimeout(fn, ms, ...rest); limits.push([fn, ms]); return 0; };
  try {
    server = order('sealed');
    await open({ active: true, initialJob: server });
    assert.equal(signals[0].aborted, false);
    assert.equal(limits[0][1], 15_000);
    limits[0][0]();
    assert.equal(signals[0].aborted, true);
    server = job({ status: 'accepted' });
    await open({ active: true, initialJob: server });
    assert.deepEqual([signals[1], limits.length], [undefined, 1]);
  } finally { Object.assign(globalThis, real); }
});

test('no news twice in a row: Junction41 is away, until it answers; an older read that fails late says nothing', async () => {
  page();
  const answer = globalThis.__api;
  const failures = {
    'no connection': () => { throw new TypeError('Failed to fetch'); },
    'an error': async () => ({ ok: false, status: 500, json: async () => ({}) }),
    'another page': async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('<html>'); } }),
  };
  for (const [why, fails] of Object.entries(failures)) {
    for (const now of [order('sealed'), job({ status: 'accepted' })]) {
      server = now;
      globalThis.__api = answer;
      const m = await open({ active: true, initialJob: server });
      const away = () => globalThis.__session.away;
      const next = async () => { clock.advance(5000); await flush(); };
      assert.equal(away(), false);
      globalThis.__api = fails;
      await next();
      assert.equal(away(), false, `${why}: once is nothing`);
      await next();
      assert.equal(away(), true, why);
      globalThis.__api = answer;
      await next();
      assert.equal(away(), false, `${why}: it answers again`);
      globalThis.__api = fails;
      await next();
      assert.equal(away(), false, `${why}: counted from the last answer`);
      m.unmount();
    }
  }

  server = order('sealed');
  globalThis.__api = answer;
  await open({ active: true, initialJob: server });
  const late = [];
  globalThis.__api = () => new Promise((_, no) => late.push(() => no(new Error('aborted'))));
  clock.advance(5000);
  clock.advance(5000);
  globalThis.__api = answer;
  clock.advance(5000);
  await flush();
  for (const end of late) end();
  await flush();
  assert.equal(late.length, 2);
  assert.equal(globalThis.__session.away, false);
});

// A computer that slept for more than an hour: Junction41 answers as it does a stranger, without the price or the buyer.
test('the sign-in is over: the job stays as it was, and something is asked that only somebody signed in gets', async () => {
  server = job({ status: 'delivered', payment: paid });
  const m = await open({ active: true, initialJob: server });
  assert.ok(!urls.some((url) => url.startsWith('/v1/me/')));
  server = { id: 'j1', jobHash: 'h1', status: 'accepted', sellerVerusId: 'iSeller', currency: 'VRSC', timestamps: {} };
  await clock.advance(5000);
  await flush();
  assert.match(m.text(), /status=delivered/);
  assert.equal(urls.filter((url) => url.startsWith('/v1/me/')).length, 1, 'its 401 opens the sign-in (utils/api.js)');
});

test('somebody who is not in a hire sees what Junction41 says of it', async () => {
  server = { id: 'j1', jobHash: 'h1', status: 'accepted', sellerVerusId: 'iSeller', currency: 'VRSC', timestamps: {} };
  const m = await open({ active: true, initialJob: null });
  assert.match(m.text(), /status=accepted/);
  assert.ok(!urls.some((url) => url.startsWith('/v1/me/')));
});

test('an order in a tab of the swam manager that is not in front is not read', async () => {
  page();
  server = order('sealed');
  await open({ active: false, initialJob: server });
  assert.deepEqual([clock.active(), pageListeners, jobCalls()], [[], [], 0]);
});

test("the seller's count of rows is not asked for an order: it is for the old listing", async () => {
  page();
  server = order('released');
  await open({ active: true, initialJob: server });
  assert.ok(!urls.some((u) => u.endsWith('/dataset-result')), urls.join());
  server = job({ status: 'delivered', serviceType: 'dataset', datasetTerms: { q: 'red' } });
  await open({ active: true, initialJob: server });
  assert.ok(urls.some((u) => u.endsWith('/dataset-result')), urls.join());
});

test('the payment of an order opens by itself when its data is ready, unless a dispatcher made the order', async () => {
  page();
  clock.restore();
  clock = installFakeTimers(NOW);
  const side = (name) => ({ paymentsSeen: [{ ...seen(name), leg: 'hire:j1' }] });
  for (const [stage, over, opens] of [
    ['sealed', {}, true], ['sealed', { sale: { hire: { form: 'signmessage' } } }, false], ['sealed', { payment: PAID, sale: { hire: { form: 'signmessage' } } }, false],
    // Somebody who reloads in the middle of it comes back to it; a payment whose hour is over isn't pushed on anybody.
    ['sealed', { payment: PAID }, true], ['expired', { payment: PAID }, true], ['expired', side('fee'), true], ['expired', side('labour'), true], ['expired', {}, false],
    ['hired', {}, false], ['hired', side('fee'), false], ['released', {}, false], ['closed', side('fee'), false],
    // Something has to be read before anything is paid: a payment that can't be matched, or one that failed.
    ['sealed', { paymentAmbiguities: [{ txid: PAID.txid, legs: ['hire:j1'], reason: 'ambiguous' }] }, false], ['sealed', { status: 'failed', payment: { platformFeeTxid: PAID.platformFeeTxid } }, false],
  ]) {
    server = order(stage, over);
    const m = await open({ active: true, initialJob: server });
    assert.match(m.text(), new RegExp(`pay=${opens}`), `${stage} ${JSON.stringify(over)}`);
    m.unmount();
  }
  server = order('hired');
  const m = await open({ active: true, initialJob: server });
  assert.match(m.text(), /pay=false/);
  server = order('sealed');
  clock.advance(15_000);
  await flush();
  assert.match(m.text(), /pay=true/, 'while you look at it');
});

test('the payment of a sealed order opens by itself where a phone signed it, and not where a program did', async () => {
  const sealed = (form) => order('sealed', { sealed: { v: 2 }, hire: { text: 'x', signature: 'y', form }, sale: { hire: null } });
  for (const [form, opens] of [['signdata', true], ['signmessage', false]]) {
    server = sealed(form);
    const m = await open({ active: true });
    assert.match(m.text(), new RegExp(`status=accepted .*pay=${opens}`), form);
    m.unmount();
  }
});
