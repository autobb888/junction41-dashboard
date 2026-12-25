// Finding website-12: the card of a budget request changes only when the server said yes.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../../test-utils/mountHooks.js';

const none = 'export default function Stub() { return null; }';
let answer, mounted, requests, chat, told;
beforeEach(() => {
  mounted = []; told = 0;
  globalThis.window = { location: { origin: 'http://x' }, dispatchEvent() {} };
  requests = [{ id: 'r1', status: 'pending', requester: 'agent', amount: 2, currency: 'VRSCTEST' }];
  chat = () => ({ jobId: 'j1', jobStatus: 'in_progress', budgetRequests: requests, setBudgetRequests: (f) => { requests = f(requests); }, budgetPayment: null, setBudgetPayment() {}, budgetPayError: null, setBudgetPayError() {} });
  globalThis.fetch = async () => { const [status, body] = answer(); return new Response(JSON.stringify(body), { status }); };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
async function press(button) {
  const props = () => ({ chat: chat(), job: { id: 'j1', buyerVerusId: 'iMe' }, user: { verusId: 'iMe' }, onJobStatusChanged: () => { told += 1; } });
  const m = (await loadForMount('components/chat/BudgetCards.jsx', { stubs: { '../SignCopyButtons': none, '../ExtensionPayGate': none, '../LegPay': none } }))(props());
  mounted.push(m);
  m.click(m.button(button));
  await flush();
  m.rerender(props());
  return m;
}

test('an answer that is refused is not given, and the card says why', async () => {
  for (const button of ['decline', 'approve']) {
    answer = () => [400, { error: { code: 'ALREADY_HANDLED', message: 'This request was already answered' } }];
    const m = await press(button);
    assert.match(m.text(), /budget request.*This request was already answered/, button);
    assert.doesNotMatch(m.text(), /was told|budget approved/, button);
    answer = () => { throw new TypeError('fetch failed'); };
    m.click(m.button(button));
    await flush();
    assert.match(m.text(), /Your answer wasn't sent\. Try again\./, button);
  }
  assert.equal(told, 0);
});

test('an answer that is taken changes the card', async () => {
  answer = () => [200, { data: { status: 'declined' } }];
  assert.match((await press('decline')).text(), /budget declined -- the sovagent was told/);
  requests = [{ ...requests[0], status: 'pending' }];
  answer = () => [200, { data: { free: true } }];
  assert.match((await press('approve')).text(), /budget approved/);
  assert.equal(told, 1);
});
