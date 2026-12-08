// Hire duration (J41 2026-12-06 plan, Task 3): the job page says when an agent or data hire ends.
// `Session ends at <local time>` while open, `The seller is wrapping up. Closes at <local time>`
// after the end (the backend closes the job as delivered 10 minutes later), only the length before
// the backend stamps the end, nothing without a session or once the job is not in_progress. It
// re-renders on a ~30 s timer so the switch happens without a reload.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';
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

  const unstamped = render({ job: { status: 'in_progress', session: { minutes: 240, startedAt: null, endsAt: null, graceEndsAt: null } } });
  assert.match(unstamped, /Session length: 4 hours/);
  assert.doesNotMatch(unstamped, /ends at|Closes at/);

  assert.equal(render({ job: { status: 'in_progress', session: null } }), '');
  assert.equal(render({ job: { status: 'delivered', session: { minutes: 60, endsAt: past, graceEndsAt: pastGrace } } }), '');
});

test('JobSessionLine re-renders on a ~30 s timer, cleared on unmount', () => {
  const src = readFileSync(new URL('./JobSessionLine.jsx', import.meta.url), 'utf8');
  assert.match(src, /const id = setInterval\(\(\) => setNow\(Date\.now\(\)\), SESSION_LINE_TICK_MS\);/);
  assert.match(src, /return \(\) => clearInterval\(id\);/);
  assert.match(src, /const SESSION_LINE_TICK_MS = 30_000;/);
  assert.match(src, /sessionLineText\(job, now\)/);
});

test('the job page header shows the session line', () => {
  const page = readFileSync(new URL('../pages/JobDetailPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /import JobSessionLine from '\.\.\/components\/JobSessionLine';/);
  assert.match(page, /<JobSessionLine job=\{job\} \/>/);
});
