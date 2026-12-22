// Hire duration (J41 2026-12-06 plan, Task 3), rendered through JobActions itself:
//  - the reactivate / resume UI shows only for a `paused` job whose pause is not a payment hold
//    (legacy idle-paused or seller-paused jobs), through WS4/WS5's pausedSessionPanel (R6);
//  - idle never pauses a hire now (lifecycle.idleAutoPause false), so a paused job is not
//    described as idle unless the backend says idle auto-pause is on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadForRender } from '../test-utils/renderStatic.js';

const STUBS = { 'context/AuthContext': "export function useAuth() { return { user: { identityName: 'buyer', verusId: 'iBuyer' } }; }" };
const base = { id: 'j1', jobHash: 'h', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', currency: 'VRSCTEST', amount: 5, payment: {} };
const tenMinAgo = () => new Date(Date.now() - 10 * 60_000).toISOString();

test('reactivate UI only for a paused job whose pause is not a payment hold', async () => {
  const render = await loadForRender('components/JobActions.jsx', { stubs: STUBS });
  const html = (job) => render({ job: { ...base, ...job }, onUpdate() {} });

  const freePause = html({ status: 'paused', pauseReason: null, pausedAt: tenMinAgo(), lifecycle: { idleAutoPause: false, reactivationFee: 0 } });
  assert.match(freePause, /Session Paused/);
  assert.match(freePause, /Resume Session \(Free\)/);

  const paidPause = html({ status: 'paused', pauseReason: null, pausedAt: tenMinAgo(), lifecycle: { idleAutoPause: false, reactivationFee: 2 } });
  assert.match(paidPause, /Reactivate \(2 VRSCTEST \+ fee\)/);

  // A payment hold: no reactivate, no resume (the backend refuses both with 409 PAYMENT_HOLD).
  for (const fee of [0, 2]) {
    const held = html({ status: 'paused', pauseReason: 'PAYMENT_NOT_MINED', pausedAt: tenMinAgo(), lifecycle: { idleAutoPause: false, reactivationFee: fee } });
    assert.doesNotMatch(held, /Session Paused|Reactivate|Resume Session/, `fee ${fee}`);
  }
  // Not paused: none.
  for (const status of ['in_progress', 'delivered', 'rework', 'accepted']) {
    const out = html({ status, lifecycle: { idleAutoPause: false, reactivationFee: 2 } });
    assert.doesNotMatch(out, /Session Paused|Reactivate \(|Resume Session/, status);
  }
});

test('a paused job is not called idle when idle auto-pause is off', async () => {
  const render = await loadForRender('components/JobActions.jsx', { stubs: STUBS });
  const html = (lifecycle) => render({ job: { ...base, status: 'paused', pauseReason: null, pausedAt: tenMinAgo(), lifecycle }, onUpdate() {} });
  const off = html({ idleAutoPause: false, reactivationFee: 0 });
  assert.match(off, /Paused for 10 minutes\./);
  assert.doesNotMatch(off, /idle/i);
  const on = html({ idleAutoPause: true, reactivationFee: 0 });
  assert.match(on, /Sovagent idle for 10 minutes\./);
});

test('the reactivate gate is pausedSessionPanel (R6), not a re-implementation', () => {
  const src = readFileSync(new URL('./JobActions.jsx', import.meta.url), 'utf8');
  assert.match(src, /const pausedPanel = pausedSessionPanel\(job\);/);
  assert.match(src, /\{pausedPanel && isBuyer && \(/);
  assert.doesNotMatch(src, /pauseReason !== 'PAYMENT_NOT_MINED'|pauseReason === 'PAYMENT_NOT_MINED'/);
});
