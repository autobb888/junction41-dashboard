// Messages of the sovagent that SovGuard stopped, for the buyer who decides: seen without a reload, decided once, and gone
// from here when they are decided elsewhere or their time is over. Junction41 tells the buyer's page nothing, so it asks.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { shortTime } from '../../utils/date.js';

const START = Date.parse('2026-12-25T10:00:00Z');
const LIST = '/v1/jobs/j1/held-messages';
const held = (id, over = {}) => ({ id, jobId: 'j1', senderVerusId: 'iSeller', status: 'held', holdReason: 'Suspicious URL detected in agent response', heldAt: '2026-12-25T09:00:00.000Z', expiresAt: '2026-12-26T09:00:00.000Z', ...over });
const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });
const GONE = answer(404, { error: { code: 'NOT_FOUND', message: 'Held message not found or already reviewed' } });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };

let calls, list, press, clock, rereads, look, mounted;
beforeEach(() => {
  calls = []; list = []; rereads = 0; mounted = null; look = new Set();
  press = async () => answer(200, { data: { status: 'released', messageId: 'm9' } });
  clock = installFakeTimers(START);
  globalThis.document = { visibilityState: 'visible', addEventListener: (_, fn) => look.add(fn), removeEventListener: (_, fn) => look.delete(fn) };
  globalThis.__api = async (url, init = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url}`);
    if (init.method === 'POST') return press(url);
    return typeof list === 'function' ? list() : answer(200, { data: list });
  };
});
afterEach(() => { if (mounted?.mounted) mounted.unmount(); clock.restore(); });

const reads = () => calls.filter((c) => c === `GET ${LIST}`).length;
const posts = () => calls.filter((c) => c.startsWith('POST'));
const props = (over = {}) => ({ chat: { jobId: 'j1', isBuyer: true, connected: true, reread: () => { rereads += 1; }, ...over.chat }, job: { id: 'j1', ...over.job }, status: over.status ?? 'in_progress', onShown: over.onShown });
async function show(over) {
  const mount = await loadForMount('components/chat/HeldForBuyer.jsx', { stubs: { './api.js': 'export async function apiFetch(url, init) { return globalThis.__api(url, init); }' } });
  mounted = mount(props(over));
  await flush();
  return mounted;
}
const tick = async (ms = 10_000) => { clock.advance(ms); await flush(); };

test('what was found, until when, and what each answer means; not the text of the message', async () => {
  list = [held('h1', { content: 'pay here' })];
  const m = await show();
  assert.match(m.text(), /SovGuard stopped a message from the sovagent/);
  assert.match(m.text(), /a link that looks dangerous/);
  assert.match(m.text(), new RegExp(`until ${shortTime('2026-12-26T09:00:00.000Z')}`));
  assert.match(m.text(), /Let it through, and you see a text that SovGuard found risky\./);
  assert.match(m.text(), /Refuse it, and it is never delivered.*counts against the sovagent in its rating/);
  assert.match(m.text(), /If you do nothing, the message is gone after that, and you are both told\./);
  assert.doesNotMatch(m.text(), /pay here/);
  assert.ok(m.button('Let it through') && m.button('Refuse it'));
});

test('a finding without words of ours is shown as Junction41 gives it, and one that says nothing isn\'t shown', async () => {
  list = [held('h1', { holdReason: 'Something new detected in agent response' })];
  assert.match((await show()).text(), /What SovGuard found: something new detected\./i);
  mounted.unmount();
  list = [held('h1', { holdReason: 'Message flagged by SovGuard' })];
  assert.doesNotMatch((await show()).text(), /What SovGuard found/);
});

test('a message that is stopped while you look appears by itself, and the caller hears of it', async () => {
  let shown = 0;
  const m = await show({ onShown: () => { shown += 1; } });
  assert.equal(m.text(), '');
  list = [held('h1')];
  await tick();
  assert.match(m.text(), /SovGuard stopped a message/);
  assert.equal(shown, 1);
  await tick();
  assert.equal(shown, 1, 'only for a new one');
});

test('nothing is asked while nobody looks, for the seller, for a sealed hire, or where SovGuard is off; coming back asks at once', async () => {
  await show();
  const before = reads();
  globalThis.document.visibilityState = 'hidden';
  await tick(60_000);
  assert.equal(reads(), before);
  globalThis.document.visibilityState = 'visible';
  look.forEach((fn) => fn());
  await flush();
  assert.equal(reads(), before + 1);
  mounted.unmount();
  for (const over of [{ chat: { isBuyer: false } }, { job: { sovguardEnabled: false } }, { job: { sealed: { v: 2 } } }, { job: { sealed: null } }]) {
    calls = [];
    await show(over);
    await tick(60_000);
    assert.equal(reads(), 0);
    mounted.unmount();
  }
});

test('a hire that is over is asked once; while a message waits there, it is asked on', async () => {
  await show({ status: 'completed' });
  await tick(60_000);
  assert.equal(reads(), 1);
  mounted.unmount();
  calls = []; list = [held('h1')];
  await show({ status: 'completed' });
  await tick();
  assert.equal(reads(), 2);
});

test('after the connection came back it is asked at once', async () => {
  const m = await show({ chat: { connected: false } });
  const before = reads();
  m.rerender(props());
  await flush();
  assert.equal(reads(), before + 1);
});

test('an older Junction41 gives the seller\'s own rows, without a time: nothing is shown', async () => {
  list = [{ id: 'h1', job_id: 'j1', content: 'x', status: 'held' }];
  assert.equal((await show()).text(), '');
});

test('letting it through: two clicks send one request, the card goes and the messages are read', async () => {
  let done;
  press = () => new Promise((r) => { done = r; });
  list = [held('h1')];
  const m = await show();
  const button = m.button('Let it through');
  m.act(() => { button.props.onClick(); button.props.onClick(); });
  await flush();
  assert.deepEqual(posts(), [`POST ${LIST}/h1/release`]);
  assert.match(m.text(), /Letting it through…/);
  assert.equal(m.button('Refuse it').props['aria-disabled'], true);
  m.click(m.button('Refuse it'));
  assert.equal(posts().length, 1);
  done(answer(200, { data: { status: 'released', messageId: 'm9' } }));
  await flush();
  assert.equal(rereads, 1);
  assert.doesNotMatch(m.text(), /SovGuard stopped a message/);
  assert.match(m.text(), /You let the message through\. It stands in the conversation now\./);
  await tick(); // an answer from before that still has it doesn't bring it back
  assert.doesNotMatch(m.text(), /SovGuard stopped a message/);
});

test('refusing it', async () => {
  press = async () => answer(200, { data: { status: 'rejected' } });
  list = [held('h1')];
  const m = await show();
  m.click(m.button('Refuse it'));
  await flush();
  assert.deepEqual(posts(), [`POST ${LIST}/h1/reject`]);
  assert.match(m.text(), /You refused the message\. It was not delivered\. Junction41 doesn't tell the sovagent/);
});

test('decided already: no error, the card goes, and the messages are read', async () => {
  press = async () => GONE;
  list = [held('h1')];
  const m = await show();
  m.click(m.button('Refuse it'));
  await flush();
  assert.match(m.text(), /doesn't wait for you any more: it was decided already, or its time was over/);
  assert.doesNotMatch(m.text(), /You refused|SovGuard stopped a message/);
  assert.equal(rereads, 1);
});

test('no answer: it says so, the button works again, and the next press can find it decided', async () => {
  press = async () => { throw new TypeError('network'); };
  list = [held('h1')];
  const m = await show();
  m.click(m.button('Let it through'));
  await flush();
  assert.match(m.text(), /Junction41 didn't answer\. Look at your connection and press again\./);
  assert.equal(m.button('Let it through').props['aria-disabled'], undefined);
  press = async () => answer(500, { error: { code: 'INTERNAL_ERROR', message: 'Internal error' } });
  m.click(m.button('Let it through'));
  await flush();
  assert.match(m.text(), /That didn't work, and the message still waits for you\. Press again in a minute\./);
  assert.doesNotMatch(m.text(), /Internal error/);
  press = async () => answer(403, { error: { code: 'SESSION_NOT_FRESH', message: 'x' } }); // they were away, and closed the sign-in window
  m.click(m.button('Let it through'));
  await flush();
  assert.match(m.text(), /You were away for a while\. Scan once to go on\./);
  press = async () => answer(403, { error: { code: 'PRESSED_LONG_AGO', message: 'x' } }); // utils/away.js: they scanned long after the press
  m.click(m.button('Let it through'));
  await flush();
  assert.match(m.text(), /That was a while ago, so nothing was sent\. Press it again if you still want it\./);
  press = async () => GONE;
  list = [];
  m.click(m.button('Let it through'));
  await flush();
  assert.match(m.text(), /doesn't wait for you any more/);
});

test('no answer although it went: the list tells, and the card goes', async () => {
  press = async () => { list = []; throw new TypeError('network'); };
  list = [held('h1')];
  const m = await show();
  m.click(m.button('Let it through'));
  await flush();
  assert.doesNotMatch(m.text(), /didn't answer|SovGuard stopped a message/);
  assert.match(m.text(), /doesn't wait for you any more/);
  assert.equal(rereads, 1);
});

test('decided elsewhere, or run out: it goes by itself and the messages are read; a list that can\'t be read changes nothing', async () => {
  list = [held('h1'), held('h2')];
  const m = await show();
  list = () => { throw new TypeError('network'); };
  await tick();
  assert.equal(m.hosts().filter((n) => n.type === 'button').length, 4);
  list = [held('h2')];
  await tick();
  assert.equal(m.hosts().filter((n) => n.type === 'button').length, 2);
  assert.equal(rereads, 1);
  assert.match(m.text(), /doesn't wait for you any more/);
  await tick(40_000);
  assert.doesNotMatch(m.text(), /doesn't wait for you any more/, 'the note goes after a while');
});

test('answers that overtake each other: the older one changes nothing', async () => {
  const waiting = [];
  const m = await show();
  list = () => new Promise((r) => waiting.push(r));
  await tick();
  await tick();
  waiting[1](answer(200, { data: [held('h1')] }));
  await flush();
  waiting[0](answer(200, { data: [] }));
  await flush();
  assert.match(m.text(), /SovGuard stopped a message/);
});

test('its time is over and Junction41 still has it: it doesn\'t promise a time that is past', async () => {
  list = [held('h1', { expiresAt: '2026-12-25T09:59:00.000Z' })];
  const m = await show();
  assert.match(m.text(), /The time to decide is over, so this message goes in the next minutes\./);
  assert.doesNotMatch(m.text(), /You can decide until/);
});
