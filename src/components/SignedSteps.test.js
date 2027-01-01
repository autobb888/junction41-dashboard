// The steps that move money in a hire with signed steps, the way each side does them on the page: what is shown before the signature, what
// is sent, and what happens when the other side has moved on. In every other hire nothing is different.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadForMount } from '../test-utils/mountHooks.js';
import { answer, BUYER, SELLER, steps, texts } from '../test-utils/orders.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.testUser }; }', 'react-qr-code': none, '/Toast': 'export const useToast = () => (says) => globalThis.testToast(says);', './LegPay': 'export default function Stub({ above }) { return above ?? null; } export const PartToPay = Stub;', '../LegPay': none, './PaymentQR': none,
  'react-router-dom': 'export function Link(p) { return null; } export function useNavigate() { return () => {}; }',
};
const [actions, dispute, cards, delivery, bar, composer] = await Promise.all(['JobActions', 'DisputeModal', 'chat/BudgetCards', 'DeliveryPanel', 'chat/ChatActionBar', 'chat/ChatComposer'].map((name) => loadForMount(`components/${name}.jsx`, { stubs: STUBS })));

const REF = 'ab'.repeat(32);
const seconds = () => Math.floor(Date.now() / 1000);
const JOB = {
  id: 'j1', jobHash: REF, status: 'in_progress', amount: 2, currency: 'VRSCTEST', buyerVerusId: BUYER, sellerVerusId: SELLER, signedSteps: true,
  payment: { address: SELLER, platformFeeAddress: SELLER }, signatures: {}, timestamps: {},
};
const said = (more) => ({ signature: 's', text: steps.buildMoreV1({ ref: REF, what: 'time', amount: 1.5, fee: '0.075', currency: 'VRSCTEST', minutes: 45, wordsHash: texts.wordsHash(REF, 'Two more pages'), ts: seconds(), ...more }) });

let routes, sent, open, told;
beforeEach(() => {
  routes = {}; sent = []; open = []; told = [];
  globalThis.testToast = (says) => told.push(says);
  Object.assign(globalThis, {
    testUser: { verusId: BUYER, identityName: 'mia' }, window: { location: { href: 'http://x/', origin: 'http://x' }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    document: { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', body: { style: {} } },
  });
  globalThis.fetch = async (url, init = {}) => {
    const what = `${init.method ?? 'GET'} ${String(url).replace('/v1/jobs/j1', '')}`;
    if (init.method) sent.push([what, init.body && JSON.parse(init.body), init.headers?.['X-J41-Reads']]);
    assert.ok(routes[what], `not asked for: ${what}`);
    return routes[what](init.body && JSON.parse(init.body));
  };
});
afterEach(() => open.forEach((m) => m.mounted && m.unmount()));
const wait = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };
async function show(mount, props) { const m = mount(props); open.push(m); await wait(); return m; }
const press = async (m, name) => { const b = m.button(name); assert.ok(b, `no button ${name}: ${m.text()}`); m.click(b); await wait(); };
const paste = (m) => m.change(m.find((n) => n.type === 'input' && n.props.type === 'text' && /^(AW1B|Paste signature)/.test(n.props.placeholder ?? '')), 'AbCd=');
const commandOf = (m) => m.hosts().filter((n) => ['div', 'code'].includes(n.type)).map((n) => m.textOf(n).trim()).find((t) => t.startsWith('signmessage')) ?? null;
const textOf = (m) => /'(J41-[^']*)'$/.exec(commandOf(m) ?? '')?.[1] ?? null;
const work = (job = {}) => ({ job: { ...JOB, ...job }, onUpdate: () => told.push('update') });

async function askFor(m, amount, reason) {
  await press(m, 'Request Extension');
  m.change(m.find((n) => n.type === 'input' && n.props.type === 'number'), amount);
  if (reason) m.change(m.find((n) => n.type === 'textarea'), reason);
}

test('more time is signed with its amount, its minutes and its reason', async () => {
  routes = { 'GET /extensions': () => answer([]), 'GET /extension-invoice?amount=1.5': () => answer({ minutes: 45 }), 'POST /extensions': () => answer({ id: 'e1', status: 'pending' }) };
  const m = await show(actions, work());
  await askFor(m, '1.5', 'Two more pages');
  await press(m, 'Go on to sign');
  assert.deepEqual(sent, []);
  assert.match(m.text(), /This is what you sign: You ask the seller for more time.*you pay 1\.5 VRSCTEST to the seller and 0\.075 VRSCTEST to Junction41\. It adds 45 minutes.*Two more pages/);
  const text = textOf(m);
  assert.deepEqual([steps.readMoreV1(text).amount, steps.readMoreV1(text).minutes, steps.readMoreV1(text).ref], ['1.5', 45, REF]);
  paste(m);
  await press(m, 'Submit');
  assert.deepEqual(sent, [['POST /extensions', { text, signature: 'AbCd=', reason: 'Two more pages' }, undefined]]);
  assert.match(m.text(), /Extension Requested/);
});

test('who can read the reason stands beside it, on the page and in the chat, and a reason has the room that the server gives it', async () => {
  routes = { 'GET /extensions': () => answer([]) };
  const page = await show(actions, work());
  await askFor(page, '1.5');
  const chat = { jobId: 'j1', jobStatus: 'in_progress', endPanel: 'extend', setEndPanel() {}, sessionEnding: null, setSessionEnding() {}, setBudgetPayment() {} };
  const rejecting = await show(actions, work({ status: 'delivered' }));
  await press(rejecting, 'Reject Delivery');
  for (const [m, most] of [[page, 1000], [await show(bar, { chat, job: JOB, user: globalThis.testUser }), 1000], [rejecting, 2000]]) {
    assert.match(m.text(), /Junction41 can read this hire/);
    assert.equal(m.find((n) => n.type === 'textarea').props.maxLength, most);
    assert.doesNotMatch(m.text(), /\bagent\b/);
  }
  assert.match(page.text().replace(/\s+/g, ' '), /Total: 1\.5 \+ 0\.075 fee = 1\.575 VRSCTEST/);
});

test('the minutes are other ones by now: the new text has them, and has to be signed itself', async () => {
  routes = { 'GET /extensions': () => answer([]), 'GET /extension-invoice?amount=1.5': () => answer({ minutes: 45 }), 'POST /extensions': () => answer({ code: 'MINUTES_DIFFER', message: 'x', minutes: 40 }, 409) };
  const m = await show(actions, work());
  await askFor(m, '1.5');
  await press(m, 'Go on to sign');
  paste(m);
  await press(m, 'Submit');
  assert.equal(steps.readMoreV1(textOf(m)).minutes, 40);
  assert.match(m.text(), /This amount now adds 40 minutes.*It adds 40 minutes/);
  assert.ok(m.button('Submit').props.disabled);
});

test('in an older hire more time is asked for as it always was', async () => {
  routes = { 'GET /extensions': () => answer([]), 'POST /extensions': () => answer({ id: 'e1', status: 'pending' }) };
  const m = await show(actions, work({ signedSteps: undefined }));
  await askFor(m, '1.5', 'Two more pages');
  await press(m, 'Request Extension');
  assert.deepEqual(sent, [['POST /extensions', { amount: 1.5, reason: 'Two more pages' }, undefined]]);
});

test('a paused hire: the request is signed, and what was agreed at once goes on to the payment', async () => {
  routes = { 'GET /extensions': () => answer([]), 'GET /extension-invoice?amount=1.5': () => answer({ minutes: null, currency: 'VRSCTEST' }), 'POST /extensions': () => answer({ id: 'e1', status: 'approved' }) };
  const m = await show(actions, work({ status: 'paused', pausedAt: new Date().toISOString(), lifecycle: { reactivationFee: 1 } }));
  await press(m, 'Extend Session');
  m.change(m.find((n) => n.type === 'input' && n.props.type === 'number'), '1.5');
  await press(m, 'Go on to sign');
  assert.equal(steps.readMoreV1(textOf(m)).minutes, null);
  paste(m);
  await press(m, 'Submit');
  assert.equal(sent.length, 1);
  assert.match(m.text(), /Total: 1\.575 VRSCTEST/);
});

/** The two places in the chat where one asks for more: the bar, once the other side ends the session, and the text box. */
const inChat = (over) => ({ ...chat([], () => {}), connected: true, uploading: false, endPanel: 'extend', setEndPanel: (p) => told.push(['panel', p]), sessionEnding: null, setSessionEnding() {}, send() {}, notifyTyping() {}, ...over });
const FROM_CHAT = {
  bar: async (job) => {
    const m = await show(bar, { chat: inChat(), user: globalThis.testUser, ...work(job) });
    m.change(m.find((n) => n.type === 'input' && n.props.type === 'number'), '1.5');
    m.change(m.find((n) => n.type === 'textarea'), 'Two more pages');
    return [m, signsButton(job, 'Go on to sign', 'Request Extension')];
  },
  composer: async (job, over) => {
    const m = await show(composer, { chat: inChat(over), user: globalThis.testUser, draft: '', onDraft() {}, ...work(job) });
    await press(m, '$');
    m.change(m.find((n) => n.props.placeholder === 'amount'), '1.5');
    m.change(m.find((n) => n.props.placeholder === 'reason (optional)'), 'Two more pages');
    return [m, signsButton(job, 'sign', 'send')];
  },
};
const signsButton = (job, signed, older) => (job?.signedSteps === undefined && job ? older : signed);

for (const [place, start] of Object.entries(FROM_CHAT)) {
  test(`more is asked for from the chat's ${place} too: signed where the hire has signed steps, and as ever in an older one`, async () => {
    routes = { 'GET /extension-invoice?amount=1.5': () => answer({ minutes: 45, currency: 'VRSCTEST' }), 'POST /extensions': () => answer({ id: 'e1', status: 'approved' }) };
    const [m, button] = await start();
    await press(m, button);
    assert.deepEqual(sent, []);
    const text = textOf(m);
    assert.deepEqual([steps.readMoreV1(text).amount, steps.readMoreV1(text).minutes], ['1.5', 45]);
    paste(m);
    await press(m, 'Submit');
    assert.deepEqual(sent, [['POST /extensions', { text, signature: 'AbCd=', reason: 'Two more pages' }, undefined]]);
    assert.equal(told.find((t) => t.extensionId)?.amount, 1.5, 'agreed at once: on to the payment');

    sent = [];
    const [older, send] = await start({ signedSteps: undefined });
    await press(older, send);
    assert.deepEqual(sent, [['POST /extensions', { amount: 1.5, reason: 'Two more pages' }, undefined]]);
    assert.equal(commandOf(older), null);
  });
}

test('a paused hire: what the seller has not agreed to is not paid for from the chat either', async () => {
  routes = { 'POST /extensions': () => answer({ id: 'e1', status: 'pending' }) };
  const [m, send] = await FROM_CHAT.composer({ signedSteps: undefined, status: 'paused' }, { jobStatus: 'paused' });
  await press(m, send);
  assert.deepEqual(told.filter((t) => t.extensionId), []);
  assert.ok(told.some((t) => /waiting for the sovagent/.test(t)), told.join());
});

test('a yes to more time is signed, and names what the other side signed', async () => {
  const ask = { id: 'e1', requester: BUYER, amount: 1.5, reason: 'Two more pages', status: 'pending', minutes: 45, signed: said() };
  globalThis.testUser = { verusId: SELLER, identityName: 'sol' };
  routes = { 'GET /extensions': () => answer([ask]), 'POST /extensions/e1/approve': () => answer({ id: 'e1', status: 'approved' }), 'POST /extensions/e1/reject': () => answer({}) };
  const m = await show(actions, work());
  await press(m, 'Approve');
  assert.deepEqual(sent, []);
  assert.match(m.text(), /You say yes to what the buyer asks for.*The buyer then pays 1\.5 VRSCTEST to you.*45 minutes/);
  const text = textOf(m);
  assert.equal(steps.readMoreYesV1(text).line, steps.stepHash(ask.signed.text));
  paste(m);
  await press(m, 'Submit');
  assert.deepEqual(sent.map(([what, body]) => [what, body]), [['POST /extensions/e1/approve', { text, signature: 'AbCd=' }]]);
  await press(m, 'Reject');
  assert.deepEqual(sent.at(-1).slice(0, 2), ['POST /extensions/e1/reject', undefined]);
});

test('a request that says something else than the page gets no yes', async () => {
  globalThis.testUser = { verusId: SELLER, identityName: 'sol' };
  routes = { 'GET /extensions': () => answer([{ id: 'e1', requester: BUYER, amount: 1, reason: 'Two more pages', status: 'pending', signed: said() }]) };
  const m = await show(actions, work());
  await press(m, 'Approve');
  assert.equal(commandOf(m), null);
  assert.match(m.text(), /it names another amount.*Don't pay for it/);
});

test('the request was replaced in the meantime: the list is read again, and the old yes is gone', async () => {
  globalThis.testUser = { verusId: SELLER, identityName: 'sol' };
  let row = { id: 'e1', requester: BUYER, amount: 1.5, reason: 'Two more pages', status: 'pending', signed: said() };
  routes = {
    'GET /extensions': () => answer([row]),
    'POST /extensions/e1/approve': () => { row = { ...row, id: 'e2', amount: 3, signed: said({ amount: 3, fee: '0.15' }) }; return answer({ code: 'REQUEST_CHANGED', message: 'x' }, 409); },
  };
  const m = await show(actions, work());
  await press(m, 'Approve');
  paste(m);
  await press(m, 'Submit');
  assert.equal(commandOf(m), null);
  assert.match(m.text(), /has asked for something else.*\+ ?3\.0000 VRSCTEST/);
});

const chat = (requests, set) => ({ jobId: 'j1', jobStatus: 'in_progress', budgetRequests: requests, setBudgetRequests: set, budgetPayment: null, setBudgetPayment: (p) => told.push(p), budgetPayError: null, setBudgetPayError() {} });
async function budget(job, row, amount = row.amount) {
  const requests = [{ id: 'r1', status: 'pending', requester: 'agent', amount, currency: 'VRSCTEST' }]; // as the event brings it: without the text
  routes = { 'GET /budget-requests': () => answer(row ? [row] : []), 'POST /budget-request/r1/approve': () => answer({ id: 'r1', extensionId: 'e1', amount: 1.5 }), 'POST /budget-request/r1/decline': () => answer({}) };
  return show(cards, { chat: chat(requests, () => {}), job: { ...JOB, ...job }, user: globalThis.testUser, onJobStatusChanged() {} });
}
const budgetRow = (more = {}) => ({ id: 'r1', amount: 1.5, reason: 'Two more pages', signed: said({ what: 'budget' }), ...more });

test('a yes to more budget is signed in the chat', async () => {
  const row = budgetRow();
  const m = await budget({}, row);
  await press(m, 'approve');
  assert.deepEqual(sent, []);
  assert.match(m.text(), /You say yes to what the seller asks for.*You then pay 1\.5 VRSCTEST to the seller/);
  const text = textOf(m);
  assert.equal(steps.readMoreYesV1(text).line, steps.stepHash(row.signed.text));
  paste(m);
  await press(m, 'Submit');
  assert.deepEqual(sent.map(([what, body]) => [what, body]), [['POST /budget-request/r1/approve', { text, signature: 'AbCd=' }]]);
  assert.equal(told.at(-1).extensionId, 'e1');
});

test('no yes in the chat to a request that is gone or asks for another amount, and none is signed in an older hire', async () => {
  let m = await budget({}, null, 1.5);
  await press(m, 'approve');
  assert.match(m.text(), /isn't open any more/);
  m = await budget({}, budgetRow({ amount: 9 }), 1.5);
  await press(m, 'approve');
  assert.match(m.text(), /another amount than the one shown here/);
  assert.deepEqual([commandOf(m), sent], [null, []]);
  m = await budget({ signedSteps: undefined }, budgetRow());
  await press(m, 'approve');
  assert.deepEqual(sent.map(([what, body]) => [what, body]), [['POST /budget-request/r1/approve', undefined]]);
});

const window_ = (job, row, role, more = {}) => show(dispute, { job: { ...JOB, status: 'disputed', ...job }, dispute: row, role, onClose: () => told.push('close'), onAction: (what) => told.push(what), onStale: () => told.push('stale'), ...more });
const answerOf = (m) => steps.readDisputeAnswerV1(textOf(m));

test('the seller answers a dispute with a signed text: the share in coins, and the words', async () => {
  globalThis.testUser = { verusId: SELLER, identityName: 'sol' };
  routes = { 'POST /dispute/respond': () => answer({}) };
  const m = await window_({}, { action: 'pending', reason: 'Broken' }, 'seller');
  m.change(m.byLabel('Response to dispute'), 'Sorry');
  assert.deepEqual([answerOf(m).action, answerOf(m).percent, answerOf(m).amount, answerOf(m).wordsHash], ['refund', 50, '1', texts.wordsHash(REF, 'Sorry')]);
  assert.match(m.text(), /You give back 50% of what the buyer paid you: 1 VRSCTEST/);
  paste(m);
  m.change(m.byLabel('Response to dispute'), 'Sorry!');
  assert.ok(m.button('Refund 50%').props.disabled, 'a signature is for one text');
  paste(m);
  const text = textOf(m);
  await press(m, 'Refund 50%');
  assert.deepEqual(sent, [['POST /dispute/respond', { text, signature: 'AbCd=', message: 'Sorry!' }, undefined]]);
  assert.deepEqual(told, ['responded', 'close']);
});

test('an answer that took too long to sign gets a new time; an older hire answers as it always did', async () => {
  globalThis.testUser = { verusId: SELLER, identityName: 'sol' };
  routes = { 'POST /dispute/respond': () => answer({ code: 'INVALID_TIMESTAMP', message: 'x' }, 400) };
  const now = Date.now;
  try {
    const m = await window_({}, { action: 'pending', reason: 'Broken' }, 'seller');
    m.change(m.byLabel('Response to dispute'), 'Sorry');
    const before = answerOf(m).ts;
    paste(m);
    Date.now = () => now() + 700_000;
    await press(m, 'Refund 50%');
    assert.ok(answerOf(m).ts >= before + 700);
    assert.match(m.text(), /counts for 10 minutes/);
    assert.ok(m.button('Refund 50%').props.disabled);
  } finally { Date.now = now; }
  const old = await window_({ signedSteps: undefined }, { action: 'pending', reason: 'Broken' }, 'seller');
  old.change(old.byLabel('Response to dispute'), 'Sorry');
  assert.match(textOf(old), /^J41-DISPUTE-RESPOND\|Job:(ab){32}\|Action:refund\|Ts:\d+$/);
});

const OFFER = (more = {}) => ({
  action: 'rework', rework_accepted: null, rework_cost: 0.5, response: 'I do it again', reason: 'Broken',
  answer_text: steps.buildDisputeAnswerV1({ ref: REF, action: 'rework', percent: null, amount: 0.5, currency: 'VRSCTEST', wordsHash: texts.wordsHash(REF, 'I do it again'), ts: 1_800_000_000 }), ...more,
});

test('the buyer says yes to the very offer, or no without a signature', async () => {
  routes = { 'POST /dispute/rework-accept': () => answer({ status: 'ok' }), 'POST /dispute/rework-decline': () => answer({ status: 'ok' }) };
  const m = await window_({}, OFFER(), 'buyer');
  assert.match(m.text(), /You then pay 0\.5 VRSCTEST to the seller and 0\.025 VRSCTEST to Junction41/);
  const text = textOf(m);
  assert.equal(steps.readReworkYesV1(text).line, steps.stepHash(OFFER().answer_text));
  paste(m);
  await press(m, 'Accept Rework');
  assert.deepEqual([sent, told], [[['POST /dispute/rework-accept', { text, signature: 'AbCd=' }, undefined]], ['rework_accepted', 'close']]);
  told = []; sent = [];
  await press(await window_({ signedSteps: undefined }, OFFER({ answer_text: undefined }), 'buyer'), 'Decline');
  assert.deepEqual([sent, told], [[['POST /dispute/rework-decline', undefined, undefined]], ['rework_declined', 'close']]);
});

test('an offer that is not what the page shows gets no yes, and one by phone gets the yes it always got', async () => {
  const m = await window_({}, OFFER({ rework_cost: 0.1 }), 'buyer');
  assert.equal(commandOf(m), null);
  assert.match(m.text(), /it names another amount/);
  assert.ok(m.button('Accept Rework').props.disabled);
  assert.match(textOf(await window_({}, OFFER({ answer_text: null }), 'buyer')), /^J41-REWORK-ACCEPT\|Job:(ab){32}\|Ts:\d+$/);
});

test('the seller has answered something else: the dispute is read again', async () => {
  routes = { 'POST /dispute/rework-accept': () => answer({ code: 'DISPUTE_CHANGED', message: 'x' }, 409), 'POST /dispute/rework-decline': () => ({ ok: false, status: 404, json: async () => ({ message: 'Route not found', error: 'Not Found', statusCode: 404 }) }) };
  const m = await window_({}, OFFER(), 'buyer');
  paste(m);
  await press(m, 'Accept Rework');
  assert.deepEqual(told, ['stale']);
  assert.match(m.text(), /has answered something else in the meantime/);
  await press(m, 'Decline'); // a Junction41 from before this
  assert.match(m.text(), /can't take a no yet\. Nothing was changed/);
});

test('the job page reads the dispute again and shows the new answer', async () => {
  let row = OFFER();
  routes = { 'GET /extensions': () => answer([]), 'GET /dispute': () => ({ ...answer(null), json: async () => ({ dispute: row }) }), 'POST /dispute/rework-accept': () => { row = OFFER({ action: 'rejected', response: 'No' }); return answer({ code: 'DISPUTE_CHANGED', message: 'x' }, 409); } };
  const m = await show(actions, work({ status: 'disputed' }));
  await press(m, 'View Dispute');
  paste(m);
  await press(m, 'Accept Rework');
  assert.match(m.text(), /has answered something else in the meantime.*Dispute Rejected|Dispute Rejected.*has answered something else in the meantime/);
});

test('in a new hire a delivery without a file is a dash, and a hash is a whole one', async () => {
  globalThis.testUser = { verusId: SELLER, identityName: 'sol' };
  routes = { 'POST /deliver': () => answer({}) };
  const at = (jobHash) => show(delivery, { job: { ...JOB, jobHash }, isSeller: true, onDelivered: () => told.push('delivered'), onCancel() {} });
  const m = await at(REF);
  assert.match(textOf(m), /\|Delivery:-\|Ts:/);
  m.change(m.byLabel('Delivery hash'), 'abc123');
  paste(m);
  assert.match(m.text(), /isn't a SHA-256/);
  assert.ok(m.button('Submit Delivery').props.disabled);
  m.change(m.byLabel('Delivery hash'), '');
  await press(m, 'Submit Delivery');
  assert.equal(sent[0][1].deliveryHash, '-');
  const old = await at('ab'.repeat(16));
  assert.match(textOf(old), /\|Delivery:\|Ts:/);
  paste(old);
  await press(old, 'Submit Delivery');
  assert.equal('deliveryHash' in sent[1][1], false);
});
