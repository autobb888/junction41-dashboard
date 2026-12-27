// The inbox of a hire that Junction41 can't read: the inbox says that it is sealed. Its listing's name, and why another job has
// no text, stand in the job alone.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { sealedJob } from '../test-utils/sealedJobs.js';
import { flush } from '../test-utils/swamRig.js';

const nothing = 'export default function Stub() { return null; }';
const load = () => loadForMount('pages/InboxPage.jsx', { stubs: {
  'context/AuthContext': 'const user = {}; export function useAuth() { return { user }; }',
  'react-router-dom': "import { createElement } from 'react'; export const Link = ({ to, children, ...p }) => createElement('a', { href: to, ...p }, children);",
  'components/ResolvedId': nothing, 'components/CopyButton': nothing, 'components/IdentityUpdatePhone': nothing,
  'components/JobAcceptPanel': "export default function J() { return 'ACCEPT HERE'; }",
} });
let hire, details, asked, m;
beforeEach(() => {
  asked = [];
  hire = sealedJob({ status: 'requested' });
  details = { id: 'j1', jobHash: 'h', buyerVerusId: 'iMe', sellerVerusId: 'iSeller', amount: 5, currency: 'VRSCTEST', description: null, status: 'requested', paymentTxid: null, signatures: { request: '✓ Signed' }, timestamps: { requested: '2026-12-20T10:00:00Z' }, sealed: { ...hire.sealed, order: undefined } };
  globalThis.window = { innerWidth: 1200, addEventListener() {}, removeEventListener() {}, location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    asked.push(path);
    const item = { id: 'i1', type: 'job_request', status: 'pending', senderVerusId: 'iMe', createdAt: '2026-12-20T10:00:00Z', jobDescription: null };
    const data = path === '/v1/me/inbox' ? [item] : path === '/v1/me/inbox/i1' ? { ...item, jobDetails: details } : hire;
    return { clone() { return this; }, ok: data !== null, status: data ? 200 : 404, headers: { get: () => null }, json: async () => ({ data, meta: { pendingCount: 1 } }) };
  };
});
afterEach(() => { if (m?.mounted) m.unmount(); });
async function opened() {
  m = (await load())({});
  await flush();
  const row = m.hosts().find((n) => n.type === 'button' && n.props.onClick && /iMe|Job|request/i.test(m.textOf(n))) ?? assert.fail(m.text());
  m.click(row);
  await flush();
  return m.text().replace(/\s+/g, ' ');
}

test('a sealed request: its name, how to read it, and no place to accept it', async () => {
  const said = await opened();
  assert.match(said, /Sealed hire: Contract review/);
  assert.match(said, /j41-dispatcher sealed show j1/);
  assert.doesNotMatch(said, /ACCEPT HERE|null|undefined/);
  assert.ok(m.hosts().some((n) => n.type === 'a' && /\/jobs\/j1$/.test(n.props.href)));
});

test('a sealed request whose job can not be read: only its name is missing', async () => {
  hire = null;
  const said = await opened();
  assert.match(said, /Sealed hire(?!:)/);
  assert.match(said, /Your dispatcher takes a sealed order by itself.*j41-dispatcher sealed show j1/);
  assert.doesNotMatch(said, /ACCEPT HERE|null|undefined|isn't shown here/);
});

test('a request without a text and without a word on why: the job says it, and it can be accepted if it is no sealed one', async () => {
  delete details.sealed;
  hire = { ...sealedJob({ status: 'requested', textsRemovedAt: '2026-12-20T10:00:00Z' }), description: '' };
  delete hire.sealed;
  delete hire.hire;
  const said = await opened();
  assert.match(said, /Removed 90 days after the job ended.*ACCEPT HERE/);
  assert.doesNotMatch(said, /null|undefined|sealed show|Sealed/);
});

test('the job could not be asked for either: no guess, and no place to accept it', async () => {
  delete details.sealed;
  hire = null;
  const said = await opened();
  assert.match(said, /The text of this hire isn't shown here/);
  assert.doesNotMatch(said, /ACCEPT HERE|null|undefined|sealed show/);
});

test('any other request is accepted here as before, and nothing more is asked', async () => {
  details.description = 'Write a poem';
  delete details.sealed;
  const said = await opened();
  assert.match(said, /Write a poem.*ACCEPT HERE.*Don't want to do it\? Open the page of this hire/);
  assert.ok(m.hosts().some((n) => n.type === 'a' && n.props.href === '/jobs/j1'), 'where one says no');
  assert.deepEqual(asked.filter((p) => p.startsWith('/v1/jobs')), []);
});
