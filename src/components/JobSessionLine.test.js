// Hire duration (J41 2026-12-06 plan, Task 3): the job page says when an agent or data hire ends.
// `Session ends at <local time>` while open, `The seller is wrapping up. Closes at <local time>`
// after the end (the backend closes the job as delivered 10 minutes later), only the length before
// the backend stamps the end, nothing without a session or once the job is not in_progress. It
// re-renders on a ~30 s timer so the switch happens without a reload.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';
import { loadForMount, installFakeTimers } from '../test-utils/mountHooks.js';
import { formatLocalTime } from '../utils/sessionLength.js';

const HOUR = 3600_000;
const iso = (ms) => new Date(ms).toISOString();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

test('JobSessionLine renders the line for the job as it stands now', async () => {
  const render = await loadForRender('components/JobSessionLine.jsx');
  const now = Date.now();
  const future = iso(now + 2 * HOUR);
  const futureGrace = iso(now + 2 * HOUR + 10 * 60_000);
  const past = iso(now - 5 * 60_000);
  const pastGrace = iso(now + 5 * 60_000);

  const open = render({ job: { status: 'in_progress', session: { minutes: 240, startedAt: iso(now - 2 * HOUR), endsAt: future, graceEndsAt: futureGrace } } });
  assert.ok(open.includes(esc(`Session ends at ${formatLocalTime(future)}`)), open);

  const wrapping = render({ job: { status: 'in_progress', session: { minutes: 240, startedAt: iso(now - 4 * HOUR), endsAt: past, graceEndsAt: pastGrace } } });
  assert.ok(wrapping.includes(esc(`The seller is wrapping up. Closes at ${formatLocalTime(pastGrace)}`)), wrapping);
  // Final fix wave (lane C M10): the seller's own page tells the seller to deliver.
  const sellerWrapping = render({ isSeller: true, job: { status: 'in_progress', session: { minutes: 240, startedAt: iso(now - 4 * HOUR), endsAt: past, graceEndsAt: pastGrace } } });
  assert.ok(sellerWrapping.includes(esc(`Deliver now. Closes at ${formatLocalTime(pastGrace)}`)), sellerWrapping);

  const unstamped = render({ job: { status: 'in_progress', session: { minutes: 240, startedAt: null, endsAt: null, graceEndsAt: null } } });
  assert.match(unstamped, /Session length: 4 hours/);
  assert.doesNotMatch(unstamped, /ends at|Closes at/);

  assert.equal(render({ job: { status: 'in_progress', session: null } }), '');
  assert.equal(render({ job: { status: 'delivered', session: { minutes: 60, endsAt: past, graceEndsAt: pastGrace } } }), '');
});

// ── Fix round 1 (I1, I2, M1): a ~30 s poll while the line shows ───────────────────────────────
// The start tick emits nothing (endsAt arrives only by refetch); the chat socket is cut at
// end + grace before the close's job_status_changed; a seller-approved free extension moves endsAt.
// So while the line shows, the page refetches the job every ~30 s (onRefresh = fetchJob), and the
// parent re-renders with what it got. Cleared when the line goes away or on unmount.
const T0 = Date.parse('2026-12-08T10:00:00.000Z');
const MIN = 60_000;
const sessionAt = (startMs, minutes = 240) => ({
  minutes, startedAt: iso(startMs), endsAt: iso(startMs + minutes * MIN), graceEndsAt: iso(startMs + (minutes + 10) * MIN),
});

async function mountLine(job) {
  const mount = await loadForMount('components/JobSessionLine.jsx');
  const calls = [];
  let m;
  const props = (j) => ({ job: j, onRefresh: () => { calls.push(Date.now()); } });
  m = mount(props(job));
  return { m, calls, set: (j) => m.rerender(props(j)) };
}

test('poll (I1): endsAt not stamped yet; the next ~30 s refetch shows "Session ends at"', async () => {
  const clock = installFakeTimers(T0);
  try {
    const { m, calls, set } = await mountLine({ status: 'in_progress', session: { minutes: 240, startedAt: null, endsAt: null, graceEndsAt: null } });
    assert.equal(m.text(), 'Session length: 4 hours');
    assert.deepEqual(clock.active(), [{ ms: 30_000 }]);
    clock.advance(29_999);
    assert.equal(calls.length, 0);
    clock.advance(1);
    assert.equal(calls.length, 1, 'refetched at ~30 s');
    const s = sessionAt(T0);
    set({ status: 'in_progress', session: s });
    assert.equal(m.text(), `Session ends at ${formatLocalTime(s.endsAt)}`);
    clock.advance(30_000);
    assert.equal(calls.length, 2, 'still polling while open (a moved endsAt shows)');
  } finally { clock.restore(); }
});

test('poll (I1): past graceEndsAt a refetch flips the job to delivered; the poll stops', async () => {
  const start = T0 - 250 * MIN; // ended 10 min ago, grace just over
  const clock = installFakeTimers(T0);
  try {
    const s = sessionAt(start);
    const { m, calls, set } = await mountLine({ status: 'in_progress', session: s });
    assert.equal(m.text(), 'Closing shortly.');
    clock.advance(30_000);
    assert.equal(calls.length, 1);
    set({ status: 'delivered', session: s });
    assert.equal(m.text(), '');
    assert.deepEqual(clock.active(), [], 'no line, no poll');
    clock.advance(5 * 60_000);
    assert.equal(calls.length, 1);
  } finally { clock.restore(); }
});

test('poll (I2): an accepted free hire whose clock started shows the line and polls; unstarted does neither', async () => {
  const clock = installFakeTimers(T0);
  try {
    const s = sessionAt(T0 - 30 * MIN, 60);
    const started = await mountLine({ status: 'accepted', amount: 0, session: s });
    assert.equal(started.m.text(), `Session ends at ${formatLocalTime(s.endsAt)}`);
    clock.advance(30_000);
    assert.equal(started.calls.length, 1);
    started.m.unmount();
    assert.deepEqual(clock.active(), [], 'cleared on unmount');

    const waiting = await mountLine({ status: 'accepted', amount: 5, session: { minutes: 60, startedAt: null, endsAt: null, graceEndsAt: null } });
    assert.equal(waiting.m.text(), '');
    assert.deepEqual(clock.active(), []);
    clock.advance(60_000);
    assert.equal(waiting.calls.length, 0);
  } finally { clock.restore(); }
});

test('the clock is current when the line starts (M1), not as of mount', async () => {
  const clock = installFakeTimers(T0);
  try {
    // Mounted while waiting for payment; paid 10 minutes later with an end already past.
    const { m, set } = await mountLine({ status: 'accepted', session: { minutes: 60, startedAt: null, endsAt: null, graceEndsAt: null } });
    clock.advance(10 * MIN);
    const s = { minutes: 60, startedAt: iso(T0 - 55 * MIN), endsAt: iso(T0 + 5 * MIN), graceEndsAt: iso(T0 + 15 * MIN) };
    set({ status: 'in_progress', session: s });
    assert.equal(m.text(), `The seller is wrapping up. Closes at ${formatLocalTime(s.graceEndsAt)}`);
  } finally { clock.restore(); }
});

test('the newest onRefresh is called, and a parent re-render does not restart the ~30 s count', async () => {
  const clock = installFakeTimers(T0);
  try {
    const mount = await loadForMount('components/JobSessionLine.jsx');
    const job = { status: 'in_progress', session: sessionAt(T0) };
    const seen = [];
    const m = mount({ job, onRefresh: () => seen.push('a') });
    clock.advance(20_000);
    m.rerender({ job: { ...job }, onRefresh: () => seen.push('b') }); // fetchJob is a new function each render
    clock.advance(10_000);
    assert.deepEqual(seen, ['b']);
  } finally { clock.restore(); }
});

test('the job page header shows the session line and gives it fetchJob to poll', () => {
  const page = readFileSync(new URL('../pages/JobDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /import JobSessionLine from '\.\.\/components\/JobSessionLine';/);
  assert.match(page, /<JobSessionLine job=\{job\} isSeller=\{isSeller\} onRefresh=\{fetchJob\} \/>/);
  const src = readFileSync(new URL('./JobSessionLine.jsx', import.meta.url), 'utf8');
  assert.match(src, /const SESSION_LINE_TICK_MS = 30_000;/);
});
