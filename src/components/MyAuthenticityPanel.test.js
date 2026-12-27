// Task 9 (ruling D3): the owner's own warnings and flags, and the signed "add statement" form. The message to sign
// is fetched from the server and posted back with the server's text and timestamp; a client-built message is never
// sent. 401 keeps the session and asks for a new signature; 409 TARGET_CLOSED ends the form.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';

const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null }, json: async () => body });
const STUBS = {
  'utils/api': 'export async function apiFetch(url, opts) { return globalThis.__meFetch(url, opts); }',
  'context/AuthContext': "export function useAuth() { return { user: { identityName: 'alice', verusId: 'iAlice' } }; }",
};

const TEXT_LABEL = 'Add a statement (one per warning or flag)';
const SERVER_MSG = 'SERVER-BUILT MESSAGE\nStatement: my side (as the server normalized it)\nTimestamp: SERVER-TS';
const warning = (extra = {}) => ({
  id: 'w1', ruleId: 'R5_fresh_private_cohort', label: 'many fresh, privately funded accounts acting together in succession',
  warnedAt: '2026-12-05T00:00:00.000Z', graceUntil: '2026-12-13T00:00:00.000Z', graceLastDay: '2026-12-12',
  evidence: [
    { key: 'r5.members', label: 'Accounts in the group', value: 7, audience: 'public' },
    { key: 'r5.share', label: 'Share of your paid jobs (%)', value: 80, audience: 'party' },
  ],
  evidenceDigest: 'd'.repeat(64), statements: [], canAddStatement: true, ...extra,
});
const meView = (extra = {}) => ({ identity: 'iAlice', warnings: [warning()], flags: [], rulesUrl: 'x', statementsAreFinal: true, statementsTruncated: false, ...extra });

function server({ view = meView(), message, submit } = {}) {
  const calls = [];
  let ts = Math.floor(Date.now() / 1000);
  globalThis.__meFetch = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : undefined });
    if (url === '/v1/me/authenticity') return resp(200, { data: typeof view === 'function' ? view() : view });
    if (url === '/v1/me/authenticity/statements/message') {
      return message ? message() : resp(200, { data: { message: SERVER_MSG, timestamp: ts, text: 'my side (as the server normalized it)', target: { kind: 'warning', id: 'w1', ruleId: 'R5_fresh_private_cohort' }, evidenceDigest: 'd'.repeat(64), editable: false, note: 'Statements are public and permanent.' } });
    }
    if (url === '/v1/me/authenticity/statements') return submit ? submit() : resp(201, { data: { id: 'st1' } });
    throw new Error(`unexpected ${url}`);
  };
  return { calls, setTs: (v) => { ts = v; }, get ts() { return ts; } };
}

async function mountPanel(props = {}) {
  const mount = await loadForMount('components/MyAuthenticityPanel.jsx', { stubs: STUBS });
  const m = mount(props);
  await flush();
  return m;
}

test('who can read a statement, and that it stays, is said before it is sent', async () => {
  server();
  const text = (await mountPanel()).text().replace(/\s+/g, ' ');
  assert.match(text, /Everybody can read this, Junction41's server too/);
  assert.match(text, /A statement stays\. You can't change it or take it back\./);
});

test('shows the warning as returned: label, grace end date, public and party evidence, no extra fields', async () => {
  server();
  const m = await mountPanel();
  const t = m.text();
  assert.match(t, /Warning: Many fresh, privately funded accounts acting together in succession/);
  assert.match(t, /Private until the end of 2026-12-12 \(UTC\)/);
  assert.match(t, /Accounts in the group 7/);
  assert.match(t, /Share of your paid jobs \(%\) 80/);
  assert.doesNotMatch(t, /dddddddd/, 'the digest is not shown');
  assert.match(t, /Add a statement/);
  m.unmount();
});

test('grace not yet started, the statements-cap note, and the empty state', async () => {
  server({ view: meView({ warnings: [warning({ graceUntil: null, graceLastDay: null })], statementsTruncated: true }) });
  const m = await mountPanel();
  assert.match(m.text(), /grace period starts once the private notice is delivered/);
  assert.match(m.text(), /Some older statements are not shown/);
  m.unmount();
  server({ view: meView({ warnings: [] }) });
  const e = await mountPanel();
  assert.match(e.text(), /No open warnings or flags/);
  e.unmount();
  server({ view: meView({ warnings: [] }) });
  const hidden = await mountPanel({ hideWhenEmpty: true });
  assert.equal(hidden.text(), '');
  hidden.unmount();
});

test('final review D M-6 (ruling F15): on the dashboard (hideWhenEmpty) a failed load still says so, with a retry', async () => {
  globalThis.__meFetch = async () => resp(500, { error: { code: 'INTERNAL', message: 'boom' } });
  const m = await mountPanel({ hideWhenEmpty: true });
  assert.match(m.text(), /Couldn't load your authenticity warnings/);
  assert.ok(m.button('Retry'));
  m.unmount();
});

test('the form signs the server message: fetched, shown verbatim, posted back with the server text and timestamp', async () => {
  const s = server();
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), '  my   side  ');
  m.click(m.button('Get the message to sign'));
  await flush();
  const msgCall = s.calls.find((c) => c.url === '/v1/me/authenticity/statements/message');
  assert.deepEqual(msgCall.body, { target: 'w1', text: '  my   side  ' });
  const pre = m.find((n) => n.props['data-testid'] === 'statement-message');
  assert.equal(m.textOf(pre), SERVER_MSG, 'the message shown is the server message, byte for byte');
  const cmd = m.textOf(m.find((n) => n.props['data-testid'] === 'statement-command'));
  assert.ok(cmd.startsWith("signmessage 'alice@' 'SERVER-BUILT MESSAGE"), cmd);
  assert.match(m.text(), /Statements are public and permanent/);

  m.change(m.byLabel('Paste signature'), '{"signature":"AW1Bgood"}');
  m.click(m.button('Add the signed statement'));
  await flush();
  const post = s.calls.find((c) => c.url === '/v1/me/authenticity/statements');
  assert.deepEqual(post.body, { target: 'w1', text: 'my side (as the server normalized it)', timestamp: s.ts, signature: 'AW1Bgood' });
  assert.equal('message' in post.body, false, 'no client-built message is ever sent');
  assert.equal(s.calls.filter((c) => c.url === '/v1/me/authenticity').length, 2, 'the panel reloads after a statement is added');
  assert.match(m.text(), /Your statement was added/);
  m.unmount();
});

test('editing the text after fetching drops the message: it must be fetched again', async () => {
  server();
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'first');
  m.click(m.button('Get the message to sign'));
  await flush();
  assert.ok(m.find((n) => n.props['data-testid'] === 'statement-message'));
  m.change(m.byLabel(TEXT_LABEL), 'first, edited');
  assert.equal(m.find((n) => n.props['data-testid'] === 'statement-message'), undefined);
  assert.ok(m.button('Get the message to sign'));
  m.unmount();
});

test('401 INVALID_SIGNATURE: stays signed in, keeps the message, clears the signature, asks to sign again', async () => {
  server({ submit: () => resp(401, { error: { code: 'INVALID_SIGNATURE', message: 'bad' } }) });
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Get the message to sign'));
  await flush();
  m.change(m.byLabel('Paste signature'), 'AW1Bbad');
  m.click(m.button('Add the signed statement'));
  await flush();
  assert.match(m.text(), /The signature did not verify/);
  assert.ok(m.find((n) => n.props['data-testid'] === 'statement-message'), 'the message stays, to sign again');
  assert.equal(m.byLabel('Paste signature').props.value, '');
  assert.ok(m.button('Add the signed statement'));
  m.unmount();
});

test('409 TARGET_CLOSED: says so and the form goes away when the warning is gone', async () => {
  let closed = false;
  server({
    view: () => (closed ? meView({ warnings: [warning({ canAddStatement: false })] }) : meView()),
    submit: () => { closed = true; return resp(409, { error: { code: 'TARGET_CLOSED', message: 'closed' } }); },
  });
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Get the message to sign'));
  await flush();
  m.change(m.byLabel('Paste signature'), 'AW1B');
  m.click(m.button('Add the signed statement'));
  await flush();
  assert.equal(m.find((n) => n.props['data-testid'] === 'statement-form'), undefined);
  assert.match(m.text(), /This warning or flag has closed, so a statement can no longer be added/);
  m.unmount();
});

test('400 VALIDATION on the message request shows the server reason', async () => {
  server({ message: () => resp(400, { error: { code: 'VALIDATION', message: 'text contains control or invisible characters' } }) });
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'x');
  m.click(m.button('Get the message to sign'));
  await flush();
  assert.match(m.text(), /text contains control or invisible characters/);
  m.unmount();
});

test('I-3: the signing window runs from when the message arrived here, not the browser clock against the server time', async () => {
  // A server timestamp 20 minutes behind this browser's clock (a fast clock): the fresh message still submits.
  const s = server();
  s.setTs(Math.floor(Date.now() / 1000) - 1200);
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Get the message to sign'));
  await flush();
  m.change(m.byLabel('Paste signature'), 'AW1B');
  m.click(m.button('Add the signed statement'));
  await flush();
  assert.equal(s.calls.filter((c) => c.url === '/v1/me/authenticity/statements').length, 1, 'submitted');
  assert.doesNotMatch(m.text(), /signing window has passed/);
  m.unmount();
});

test('I-3: nine minutes after the message arrived, it is fetched again instead of submitted', async () => {
  const s = server();
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Get the message to sign'));
  await flush();
  const perf = globalThis.performance;
  const realNow = perf.now.bind(perf);
  perf.now = () => realNow() + 541_000;
  try {
    m.change(m.byLabel('Paste signature'), 'AW1B');
    m.click(m.button('Add the signed statement'));
    await flush();
  } finally {
    delete perf.now;
  }
  assert.equal(s.calls.filter((c) => c.url === '/v1/me/authenticity/statements').length, 0, 'nothing is submitted');
  assert.match(m.text(), /signing window has passed/);
  assert.ok(m.button('Get the message to sign'));
  m.unmount();
});

for (const [status, code] of [[409, 'EVIDENCE_CHANGED'], [400, 'INVALID_TIMESTAMP']]) {
  test(`M-1: ${status} ${code} drops the stale message and asks for a fresh one`, async () => {
    server({ submit: () => resp(status, { error: { code, message: 'x' } }) });
    const m = await mountPanel();
    m.change(m.byLabel(TEXT_LABEL), 'my side');
    m.click(m.button('Get the message to sign'));
    await flush();
    m.change(m.byLabel('Paste signature'), 'AW1B');
    m.click(m.button('Add the signed statement'));
    await flush();
    assert.equal(m.find((n) => n.props['data-testid'] === 'statement-message'), undefined, 'the stale message is gone');
    assert.ok(m.button('Get the message to sign'));
    assert.match(m.text(), /changed or expired\. Get a fresh message/);
    m.unmount();
  });
}

test('Task 2 (was I-2): shell characters are quoted, not warned about; Copy message and the shell hint stay', async () => {
  const msg = (text) => () => resp(200, { data: { message: `HEAD\nStatement: ${text}\nTimestamp: 1`, timestamp: 1, text, target: { kind: 'warning', id: 'w1', ruleId: 'R5' }, evidenceDigest: 'd'.repeat(64), editable: false, note: '' } });
  server({ message: msg("I was paid $50, it's `done`!") });
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), "I was paid $50, it's `done`!");
  m.click(m.button('Get the message to sign'));
  await flush();
  assert.equal(m.find((n) => n.props['data-testid'] === 'statement-shell-warning'), undefined, 'no warning: the command is safe');
  const cmd = m.textOf(m.find((n) => n.props['data-testid'] === 'statement-command'));
  assert.equal(cmd, "signmessage 'alice@' 'HEAD\nStatement: I was paid $50, it'\\''s `done`!\nTimestamp: 1'");
  assert.ok(m.button('Copy message'), 'Copy message stays');
  m.unmount();
});

test('M-4: the statement and signature fields are named by their visible labels', async () => {
  server();
  const m = await mountPanel();
  m.change(m.byLabel(TEXT_LABEL), 'my side');
  m.click(m.button('Get the message to sign'));
  await flush();
  for (const label of [TEXT_LABEL, 'Paste signature']) {
    const field = m.byLabel(label);
    assert.equal(field.props['aria-label'], undefined, `${label}: no aria-label overriding the visible one`);
    const lab = m.find((n) => n.type === 'label' && n.props.htmlFor === field.props.id);
    assert.ok(lab, `${label}: a visible <label> points at it`);
  }
  m.unmount();
});

test('one statement per target: no form once one exists (server says so, or one is shown as made here)', async () => {
  const mine = { targetKind: 'warning', targetId: 'w1', madeOn: 'this-warning', format: 'v1', text: 'Already said.', signedAt: '2026-12-06T00:00:00.000Z', legacyContests: null };
  server({ view: meView({ warnings: [warning({ canAddStatement: false, statements: [mine] })] }) });
  const m = await mountPanel();
  assert.match(m.text(), /Already said\./);
  assert.equal(m.find((n) => n.props['data-testid'] === 'statement-form'), undefined);
  m.unmount();
  server({ view: meView({ warnings: [warning({ canAddStatement: true, statements: [mine] })] }) });
  const m2 = await mountPanel();
  assert.equal(m2.find((n) => n.props['data-testid'] === 'statement-form'), undefined);
  m2.unmount();
});

test('a public flag of your own takes a statement too', async () => {
  const fl = { id: 'f9', ruleId: 'R3_double_spend', label: 'repeated double spends', raisedAt: '2026-12-02T00:00:00.000Z', lastConfirmedAt: '2026-12-08T00:00:00.000Z', stale: true, evidenceAtRaise: [], evidenceDigestAtRaise: 'e'.repeat(64), evidence: [], statements: [], canAddStatement: true };
  const s = server({ view: meView({ warnings: [], flags: [fl] }) });
  const m = await mountPanel();
  assert.match(m.text(), /Flag: Repeated double spends/);
  assert.match(m.text(), /measurement out of date/);
  m.change(m.byLabel(TEXT_LABEL), 'explained');
  m.click(m.button('Get the message to sign'));
  await flush();
  assert.equal(s.calls.find((c) => c.url.endsWith('/message')).body.target, 'f9');
  m.unmount();
});
