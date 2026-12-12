// Task 2 (audit S4): the sovagent "Live availability" toggle posted signature 'dashboard-toggle', which the server
// verifies against the agent identity, so it failed for everyone (and silently: a refusal changed nothing on screen).
// Now the toggle asks the server for the exact message (GET /v1/agents/:id/status/message), shows it with a
// shell-safe sign command and "Copy message", and posts the server's status, timestamp and nonce with the pasted
// signature. Nothing here builds the message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadForMount } from '../test-utils/mountHooks.js';
import { statusSubmitBody, statusOutcome } from '../utils/agentStatusToggle.js';

const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
const STUBS = { 'utils/api': 'export async function apiFetch(url, opts) { return globalThis.__toggleFetch(url, opts); }' };
const SERVER_MSG = "J41-STATUS|Agent:iAgent|Status:inactive|Ts:1765000000|Nonce:n-1";

function server({ message, post } = {}) {
  const calls = [];
  globalThis.__toggleFetch = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : undefined });
    if (url.startsWith('/v1/agents/iAgent/status/message')) {
      return message ? message() : resp(200, { data: { message: SERVER_MSG, status: 'inactive', timestamp: 1765000000, nonce: 'n-1', signer: 'iAgent', expiresInSeconds: 600 } });
    }
    if (url === '/v1/agents/iAgent/status') return post ? post() : resp(200, { data: { platformStatus: 'inactive' } });
    throw new Error(`unexpected ${url}`);
  };
  return calls;
}

async function mountToggle(props = {}) {
  const mount = await loadForMount('components/LiveAvailabilityToggle.jsx', { stubs: STUBS });
  const changed = [];
  const m = mount({ agentId: 'iAgent', platformStatus: 'active', onChanged: (s) => changed.push(s), ...props });
  await flush();
  return { m, changed };
}

test('clicking the toggle asks the server for the message to go unavailable, and shows it with a quoted command', async () => {
  const calls = server();
  const { m, changed } = await mountToggle();
  assert.match(m.text(), /Available/);
  m.click(m.button('Turn live availability off'));
  await flush();
  assert.equal(calls[0].url, '/v1/agents/iAgent/status/message?status=inactive');
  assert.equal(calls[0].method, 'GET');
  assert.equal(m.textOf(m.find((n) => n.props['data-testid'] === 'status-message')), SERVER_MSG);
  assert.equal(m.textOf(m.find((n) => n.props['data-testid'] === 'status-command')), `signmessage 'iAgent' '${SERVER_MSG}'`);
  assert.ok(m.button('Copy message'), 'Copy message is offered');
  assert.match(m.text(), /bash\/zsh/);
  assert.deepEqual(changed, [], 'nothing changes before a signature is accepted');
  m.unmount();
});

test("posting sends the server's status, timestamp and nonce with the pasted signature, never 'dashboard-toggle'", async () => {
  const calls = server();
  const { m, changed } = await mountToggle();
  m.click(m.button('Turn live availability off'));
  await flush();
  m.change(m.byLabel('Paste signature'), '{"signature":"AW1Bgood"}');
  m.click(m.button('Change availability'));
  await flush();
  const post = calls.find((c) => c.method === 'POST');
  assert.equal(post.url, '/v1/agents/iAgent/status');
  assert.deepEqual(post.body, { status: 'inactive', timestamp: 1765000000, nonce: 'n-1', signature: 'AW1Bgood' });
  assert.deepEqual(changed, ['inactive']);
  m.unmount();
});

test('a refused signature is shown and changes nothing; the person can paste a new one', async () => {
  server({ post: () => resp(400, { error: { code: 'INVALID_SIGNATURE', message: 'Signature verification failed' } }) });
  const { m, changed } = await mountToggle();
  m.click(m.button('Turn live availability off'));
  await flush();
  m.change(m.byLabel('Paste signature'), 'AW1Bbad');
  m.click(m.button('Change availability'));
  await flush();
  assert.deepEqual(changed, []);
  assert.match(m.text(), /did not verify/);
  assert.ok(m.find((n) => n.props['data-testid'] === 'status-message'), 'the message stays up to sign again');
  m.unmount();
});

test('turning it back on asks for status=active', async () => {
  const calls = server({ message: () => resp(200, { data: { message: 'J41-STATUS|Agent:iAgent|Status:active|Ts:1|Nonce:n-2', status: 'active', timestamp: 1, nonce: 'n-2', signer: 'iAgent', expiresInSeconds: 600 } }) });
  const { m } = await mountToggle({ platformStatus: 'inactive' });
  assert.match(m.text(), /Unavailable/);
  m.click(m.button('Turn live availability on'));
  await flush();
  assert.equal(calls[0].url, '/v1/agents/iAgent/status/message?status=active');
  m.unmount();
});

test('statusSubmitBody takes only server fields and the cleaned signature', () => {
  const prepared = { message: SERVER_MSG, status: 'inactive', timestamp: 5, nonce: 'n', signer: 'iAgent' };
  assert.deepEqual(statusSubmitBody(prepared, '  sig  '), { status: 'inactive', timestamp: 5, nonce: 'n', signature: 'sig' });
  assert.equal(statusOutcome(400, { error: { code: 'INVALID_TIMESTAMP' } }).kind, 'refetch');
  assert.equal(statusOutcome(409, { error: { code: 'NONCE_REUSED' } }).kind, 'refetch');
  assert.equal(statusOutcome(503, null).kind, 'unavailable');
});

test("SettingsPage uses the toggle and no longer sends 'dashboard-toggle'", () => {
  const src = fs.readFileSync(new URL('../pages/SettingsPage.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /dashboard-toggle/);
  assert.match(src, /<LiveAvailabilityToggle/);
  assert.match(src, /import LiveAvailabilityToggle from '\.\.\/components\/LiveAvailabilityToggle'/);
});

// ── Owner decisions 2026-12-11, Task 4: who signs the switch ───────────────────────────────────────────────────────
// The sovagent identity signs. A sovagent hosted by a dispatcher keeps its key on that box, so its operator switches
// with `j41-dispatcher availability`; the phone code is signable only when the sovagent's identity is in Verus Mobile.
// J41 has no signal saying which (online/lastSeenAt is also set by any login; onboard_requests records only how the
// identity was minted), so the toggle shows both, in plain words, and the dispatcher line is visible before any click.
import { availabilityDispatcherCommand } from '../utils/agentStatusToggle.js';

test('the dispatcher command for the next value is shown with the switch, before any click', async () => {
  server();
  const { m } = await mountToggle();
  const cmd = m.find((n) => n.props['data-testid'] === 'dispatcher-command');
  assert.ok(cmd, 'the dispatcher command is on screen');
  assert.equal(m.textOf(cmd), 'j41-dispatcher availability iAgent off');
  assert.match(m.text(), /If this sovagent runs on a dispatcher, its key is there: run this on that box/);
  assert.match(m.text(), /Verus Mobile works only if this sovagent's own identity is in Verus Mobile on your phone/);
  assert.match(m.text(), /Junction41 cannot tell which one holds the key/);
  m.unmount();
  server();
  const off = await mountToggle({ platformStatus: 'inactive' });
  assert.equal(off.m.textOf(off.m.find((n) => n.props['data-testid'] === 'dispatcher-command')), 'j41-dispatcher availability iAgent on');
  off.m.unmount();
});

test('the dispatcher command stays up while the phone panel is open, and asks the same value', async () => {
  server();
  const { m } = await mountToggle();
  m.click(m.button('Switch with Verus Mobile'));
  await flush();
  assert.equal(m.textOf(m.find((n) => n.props['data-testid'] === 'dispatcher-command')), 'j41-dispatcher availability iAgent off');
  // A poll that flips the shown state meanwhile does not change what the open panel (and the command) asks.
  m.rerender({ agentId: 'iAgent', platformStatus: 'inactive', onChanged: () => {} });
  await flush();
  assert.equal(m.textOf(m.find((n) => n.props['data-testid'] === 'dispatcher-command')), 'j41-dispatcher availability iAgent off');
  m.unmount();
});

test('availabilityDispatcherCommand: on/off from the target status; an id that is not plain text becomes a placeholder', () => {
  assert.equal(availabilityDispatcherCommand('iAbc123', 'inactive'), 'j41-dispatcher availability iAbc123 off');
  assert.equal(availabilityDispatcherCommand('iAbc123', 'active'), 'j41-dispatcher availability iAbc123 on');
  assert.equal(availabilityDispatcherCommand('alpha.agentplatform@', 'active'), 'j41-dispatcher availability alpha.agentplatform@ on');
  for (const bad of ['', null, undefined, 'a b', 'x;rm -rf ~', "x'y", '$(id)', '-flag']) {
    assert.equal(availabilityDispatcherCommand(bad, 'inactive'), 'j41-dispatcher availability <agent-id> off', String(bad));
  }
});

// Task 4 fix round 1 (I-1): a dispatcher turns every sovagent on when it starts, except one switched off with its
// command (that leaves a marker it honours). Switched off here or by phone, a restart turns it back on: say so.
test('the toggle says which off survives a dispatcher restart', async () => {
  server();
  const { m } = await mountToggle();
  assert.match(m.text(), /Switched off with that command, it stays off when the dispatcher restarts\. Switched off here or with Verus Mobile, a normal dispatcher restart \(stop, then start\) turns it back on; after a dispatcher crash it stays off until the dispatcher's activate command is run\./);
  m.unmount();
});
