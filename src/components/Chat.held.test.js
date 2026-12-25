// A message that SovGuard stopped, in the chat of the job page: the buyer decides about it, the seller reads what became of it.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
const API = 'export async function apiFetch(url, init) { return globalThis.__api(url, init); }';
const STUBS = {
  'socket.io-client': 'export function io() { return globalThis.__socket; }',
  'react-markdown': 'export default function Markdown(p) { return p.children ?? null; }',
  'rehype-sanitize': 'export default function rehypeSanitize() {} export const defaultSchema = { attributes: {} };',
  '/ResolvedId': none, '/CopyButton': none, '/SignCopyButtons': none, '/DeliveryPanel': none, '/SafetyScanBadge': none,
  'context/IdentityContext': 'export function useDisplayName(v) { return v; }',
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__chatUser }; }',
  'utils/api': API, './api.js': API, '/Toast': 'export function useToast() { return () => {}; }',
};
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
const LIST = '/v1/jobs/j1/held-messages';

let asked, held, messages, clock, m;
beforeEach(() => {
  asked = []; held = []; messages = [];
  clock = installFakeTimers(Date.parse('2026-12-25T10:00:00Z'));
  const handlers = {};
  globalThis.__socket = { on(ev, fn) { handlers[ev] = fn; }, emit() {}, disconnect() {}, fire: (ev, data) => handlers[ev]?.(data) };
  globalThis.window = { location: { origin: 'http://localhost' } };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  globalThis.fetch = async (url) => ({ ok: true, json: async () => ({ data: String(url).includes('/token') ? { token: 't' } : [] }) });
  globalThis.__api = async (url, init = {}) => {
    asked.push(`${init.method ?? 'GET'} ${url.split('?')[0]}`);
    const data = init.method === 'POST' ? { status: 'released', messageId: 'm1' } : url === LIST ? held : url.includes('/messages') ? messages : null;
    return { ok: data !== null, status: data ? 200 : 404, json: async () => ({ data, meta: { total: data?.length } }) };
  };
});
afterEach(() => { m.unmount(); clock.restore(); });

async function open(me) {
  globalThis.__chatUser = { verusId: me };
  const mount = await loadForMount('components/Chat.jsx', { stubs: STUBS });
  m = mount({ jobId: 'j1', job: { id: 'j1', status: 'in_progress', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', currency: 'VRSC', amount: 1 }, onJobStatusChanged() {}, onJobAccepted() {} });
  await flush();
  m.act(() => globalThis.__socket.fire('connect'));
  await flush();
}

test('the buyer gets the decision without a reload, and what was let through stands in the chat', async () => {
  await open('iBuyer');
  held = [{ id: 'h1', holdReason: 'Personal information detected in agent response', heldAt: '2026-12-25T10:00:00Z', expiresAt: '2026-12-26T10:00:00Z' }];
  clock.advance(10_000);
  await flush();
  assert.match(m.textOf(m.byLabel('Chat messages')), /SovGuard stopped a message from the sovagent .*personal information\./);
  held = [];
  messages = [{ id: 'm1', senderVerusId: 'iSeller', content: 'the stopped text', createdAt: '2026-12-25T10:00:05Z' }];
  m.click(m.button('Let it through'));
  await flush();
  assert.equal(asked.filter((a) => a === `POST ${LIST}/h1/release`).length, 1);
  assert.match(m.text(), /the stopped text/);
});

test('the seller reads that the message was stopped, and that it needs the buyer\'s yes', async () => {
  await open('iSeller');
  m.act(() => globalThis.__socket.fire('message_held', { jobId: 'j1', id: 'h1', message: 'Message held for review by safety filter' }));
  assert.match(m.text(), /SovGuard stopped this message\. The buyer has 24 hours to let it through\. Without the buyer's yes it is not delivered\./);
  assert.equal(asked.includes(`GET ${LIST}`), false);
});

test('a message that nobody can let through says why it was stopped', async () => {
  await open('iSeller');
  m.act(() => globalThis.__socket.fire('message_held', { jobId: 'j1', code: 'CANARY_LEAK', message: 'This message names one of your canary tokens, so it was not delivered.' }));
  assert.match(m.text(), /names one of your canary tokens, so it was not delivered\./);
  assert.doesNotMatch(m.text(), /24 hours/);
});
