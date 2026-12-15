// Final fix wave (lane C I2): the backend cuts a job's chat socket at the session's end + grace
// (and on its own timers). socket.io-client never retries a server disconnect, and Chat connected
// once per page load, so after a paid extension or a late payment reopened the hire, the open tab
// could not send until reloaded. Chat now reconnects when the job is open AGAIN after a server
// cut: open (in_progress, or accepted with its clock started) and its status or session end
// changed since the cut. A hire that leaves the open states and comes back counts as changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatIsLive, chatJobOpen, chatSessionKey, chatAfterServerDrop, reconnectChatSocket } from './chatReconnect.js';

const s = (endsAt, startedAt = '2026-12-08T10:00:00Z') => ({ minutes: 60, startedAt, endsAt, graceEndsAt: null });
const T1 = '2026-12-08T11:00:00Z';
const T2 = '2026-12-08T12:00:00Z';

test('open: in_progress, or accepted with its clock started', () => {
  assert.equal(chatJobOpen({ status: 'in_progress', session: s(T1) }), true);
  assert.equal(chatJobOpen({ status: 'in_progress', session: null }), true);
  assert.equal(chatJobOpen({ status: 'accepted', session: s(T1) }), true);
  assert.equal(chatJobOpen({ status: 'accepted', session: s(null, null) }), false, 'a paid hire waiting for its payment');
  for (const st of ['requested', 'paused', 'delivered', 'completed', 'disputed', 'rework', 'cancelled']) {
    assert.equal(chatJobOpen({ status: st, session: s(T1) }), false, st);
  }
  assert.equal(chatJobOpen(null), false);
});

test('the key is the status and the session end', () => {
  assert.equal(chatSessionKey({ status: 'in_progress', session: s(T1) }), `in_progress|${T1}`);
  assert.equal(chatSessionKey({ status: 'in_progress', session: null }), 'in_progress|');
  assert.equal(chatSessionKey(null), '|');
});

test('cut at the end + grace, nothing changed since: no reconnect (the close is due)', () => {
  const job = { status: 'in_progress', session: s(T1) };
  assert.deepEqual(chatAfterServerDrop(job, chatSessionKey(job)), { reconnect: false, dropKey: chatSessionKey(job) });
});

test('a paid extension moved the end: reconnect', () => {
  const at = { status: 'in_progress', session: s(T1) };
  assert.deepEqual(chatAfterServerDrop({ status: 'in_progress', session: s(T2) }, chatSessionKey(at)), { reconnect: true });
});

test('closed, then a late payment reopened it: the key follows the closed job, then reconnect', () => {
  let key = chatSessionKey({ status: 'in_progress', session: s(T1) });
  const closed = chatAfterServerDrop({ status: 'delivered', session: s(T1) }, key);
  assert.equal(closed.reconnect, false);
  key = closed.dropKey;
  assert.equal(key, `delivered|${T1}`);
  assert.deepEqual(chatAfterServerDrop({ status: 'in_progress', session: s(T2) }, key), { reconnect: true });
});

test('no session (pre-plan, or the clock switched off): a pause and resume reconnects; nothing else does', () => {
  let key = chatSessionKey({ status: 'in_progress', session: null });
  assert.equal(chatAfterServerDrop({ status: 'in_progress', session: null }, key).reconnect, false);
  key = chatAfterServerDrop({ status: 'paused', session: null }, key).dropKey;
  assert.deepEqual(chatAfterServerDrop({ status: 'in_progress', session: null }, key), { reconnect: true });
});

test('a job that is not open never reconnects', () => {
  const key = chatSessionKey({ status: 'in_progress', session: s(T1) });
  for (const st of ['delivered', 'completed', 'paused', 'disputed']) {
    assert.equal(chatAfterServerDrop({ status: st, session: s(T2) }, key).reconnect, false, st);
  }
});

function fakeSocket() {
  return { auth: { token: 'old' }, connects: 0, connect() { this.connects += 1; } };
}

test('reconnectChatSocket: a fresh one-time token, then connect()', async () => {
  const sock = fakeSocket();
  assert.equal(await reconnectChatSocket(sock, { fetchToken: async () => 'fresh' }), true);
  assert.equal(sock.auth.token, 'fresh');
  assert.equal(sock.connects, 1);
});

test('reconnectChatSocket: no token, a failed fetch, or a socket no longer current: nothing connects', async () => {
  const a = fakeSocket();
  assert.equal(await reconnectChatSocket(a, { fetchToken: async () => null }), false);
  assert.equal(a.connects, 0);
  const b = fakeSocket();
  assert.equal(await reconnectChatSocket(b, { fetchToken: async () => { throw new Error('offline'); } }), false);
  assert.equal(b.connects, 0);
  const c = fakeSocket();
  assert.equal(await reconnectChatSocket(c, { fetchToken: async () => 'fresh', isCurrent: () => false }), false);
  assert.equal(c.connects, 0);
  assert.equal(c.auth.token, 'old');
});

test('chatIsLive: every status a chat can still happen in, and no finished one', () => {
  for (const s of ['requested', 'accepted', 'in_progress', 'delivered', 'paused', 'rework', 'disputed']) assert.equal(chatIsLive(s), true, s);
  for (const s of ['completed', 'cancelled', 'failed', 'resolved', 'resolved_rejected', undefined]) assert.equal(chatIsLive(s), false, String(s));
});
