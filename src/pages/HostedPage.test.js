// The page of the owner of a sovagent that somebody else runs (/hosted): their yes, the stop, complaints, money that goes back, and money that lies with the host.
// The owner signs for all of it with their own VerusID. Not a word of a hire is there to be shown.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { asked, complaint, guestText, HOST, HOSTED, HOSTED_BUYER, live, OWNER, refund } from '../test-utils/guests.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { payCode, testId } from '../test-utils/payCodes.js';
import { HOST_WARNING } from '../test-utils/runBy.js';
import rules from '../rules/defaults.json' with { type: 'json' };

const STUBS = {
  'context/AuthContext': "const user = { verusId: 'iMe', identityName: 'mia' }; export function useAuth() { return { user }; }", 'hooks/usePageTitle': 'export default function usePageTitle() {}',
  'hooks/useServer': 'export function useServer() { return globalThis.__server; }', './useServer': 'export function useServer() { return globalThis.__server; }', 'react-qr-code': 'export default function Stub() { return null; }',
  'react-router-dom': "import { createElement } from 'react'; export function Link(p) { return createElement('a', { href: p.to }, p.children); }",
};
const mount = await loadForMount('pages/HostedPage.jsx', { stubs: STUBS });
const menu = await loadForMount(null, { stubs: STUBS, source: "import { useOwnsHosted } from './hooks/useOwnsHosted'; export default function Menu({ user }) { return useOwnsHosted(user) ? 'it is in the menu' : 'it is not'; }" });
const DEEPLINK = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/abc';
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const flush = async () => { for (let i = 0; i < 14; i++) await new Promise((r) => setTimeout(r, 0)); };
let calls, open, routes, before, rows;
beforeEach(() => {
  before = { fetch: globalThis.fetch, document: globalThis.document, window: globalThis.window };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, body: { style: {} } };
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' }, addEventListener() {}, removeEventListener() {} };
  globalThis.__server = { features: ['guests.v1'], rules: '1' };
  calls = []; open = []; rows = [live()];
  routes = { 'GET /v1/me/guests': () => res(200, { data: rows }), 'POST /v1/action-consent/challenge': () => res(200, { data: { challengeId: 'c1', deeplink: DEEPLINK, lines: [], expiresAt: '2099-01-01T00:00:00Z' } }) };
  globalThis.fetch = async (url, init = {}) => {
    const [path, query] = String(url).split('?');
    calls.push([`${init.method ?? 'GET'} ${path}`, init.body ? JSON.parse(init.body) : query]);
    return routes[calls.at(-1)[0]]?.() ?? res(404, { error: { code: 'NOT_FOUND', message: 'Route not found' } });
  };
});
afterEach(() => { open.forEach((m) => m.mounted && m.unmount()); Object.assign(globalThis, before); });
async function show(props = {}, from = mount) {
  const m = from(props);
  open.push(m);
  await flush();
  m.press = async (name) => { m.click(m.button(name)); await flush(); };
  m.has = (name) => m.hosts().some((n) => n.type === 'button' && m.textOf(n).trim() === name);
  return m;
}
const sent = (what) => calls.filter(([w]) => w === what).map(([, body]) => body);

test('without hosting on this Junction41 there is no such page, and nothing is asked', async () => {
  globalThis.__server = { features: ['jobs.hire-v1'], rules: '1' };
  assert.match((await show()).text(), /This page doesn't exist/);
  globalThis.__server = null;
  assert.equal((await show()).text().trim(), '', 'not known yet');
  assert.deepEqual(calls, []);
});

test('it asks once for the owner\'s list, says that no word of a hire stands here, and shows the numbers', async () => {
  const m = await show();
  assert.deepEqual(sent('GET /v1/me/guests'), ['as=owner']);
  assert.match(m.text(), /not a word of a hire/);
  assert.match(m.text(), /haikus\.agentplatform@.*Run by harbor\.agentplatform@.*You take new hires\..*Open hires 2.*Hires that are over 7.*Paid to you 41\.5 VRSCTEST/s);
  for (const title of ['Complaints', 'To pay back', 'Your money with']) assert.doesNotMatch(m.text(), new RegExp(title));
});

test('nobody runs anything for them, or the list can\'t be read', async () => {
  rows = [asked({ id: 'g2', state: 'refused' }), asked({ id: 'g3', state: 'ended' })];
  assert.match((await show()).text(), /Nobody runs a sovagent for you\./);
  routes['GET /v1/me/guests'] = () => res(503, { error: { message: 'Try again soon.' } });
  const m = await show();
  assert.match(m.text(), /Try again soon\./);
  assert.doesNotMatch(m.text(), /Nobody runs/);
});

test('why it takes no new hires', async () => {
  const says = { broken: /isn't as you both signed it/, not_ready: /the program of harbor\.agentplatform@ is too old/, ended: /harbor\.agentplatform@ no longer runs it/ };
  for (const [onChain, words] of Object.entries(says)) { rows = [live({ onChain })]; assert.match((await show()).text(), words); }
  rows = [live({ onChain: null })];
  assert.doesNotMatch((await show()).text(), /new hires\.|too old/, 'nobody has looked yet');
  rows = [live({ stoppedAt: '2026-12-26T10:00:00.000Z' })];
  assert.match((await show()).text(), /You stopped new hires on/);
});

test('the yes to a host: what it means, the listing that it begins with, and both ways to sign', async () => {
  rows = [asked()];
  const m = await show();
  assert.match(m.text(), /harbor\.agentplatform@ wants to run this sovagent for you\. You can answer until/);
  assert.match(m.text(), /can read every hire of it\..*Buyers pay you directly\..*Only you can take the sovagent back/s);
  assert.match(m.text(), /Haikus , 5 VRSCTEST for one hire.*I write haikus about anything\..*50%/s);
  assert.ok(m.text().includes(`holds the key that it works with, and signs its hires with it: ${testId('a key', 60)}`), m.text());
  assert.match(m.text(), /You sign this sentence: “The host runs this sovagent and can read every hire\. Buyers pay the owner, and only the owner can take it back\.”/);
  await m.press('Show phone code');
  assert.deepEqual(sent('POST /v1/action-consent/challenge'), [{ action: 'guest_agree', guestId: 'g1' }]);
  await m.press('Sign with a wallet on this computer');
  assert.ok(m.text().includes(guestText()), 'the text as it is');
  assert.match(m.text(), /signmessage 'mia@'/);
  routes['POST /v1/guests/g1/agree'] = () => { rows = [live()]; return res(200, { data: live() }); };
  m.change(m.hosts().find((n) => n.type === 'input'), 'AmySig=');
  await m.press('Submit');
  assert.deepEqual(sent('POST /v1/guests/g1/agree'), [{ signature: 'AmySig=' }]);
  assert.match(m.text(), /You take new hires\./);
});

test('a warning about the host stands open before the owner says yes, and none is made up', async () => {
  rows = [asked({ warnings: { sovagent: null, host: HOST_WARNING } })];
  const m = await show();
  const text = m.text().replace(/\s+/g, ' ');
  assert.match(text, /Warning about harbor\.agentplatform@ 1 buyer complained and got no answer, on 2 January\./);
  assert.ok(text.indexOf('got no answer') < text.indexOf('Show phone code') && text.indexOf('got no answer') < text.indexOf('Sign with a wallet'), 'above the yes');
  rows = [asked()];
  assert.doesNotMatch((await show()).text(), /Warning about|couldn't look/);
  rows = [asked({ warnings: undefined })];
  assert.match((await show()).text(), /couldn't look whether there is a warning about harbor\.agentplatform@\./);
});

test('nothing is signed where the text isn\'t for what stands here', async () => {
  const other = guestText({ listing: 'ab'.repeat(32) });
  for (const wrong of [
    { text: other }, { listing: null }, { listing: '7b7d' }, { host: OWNER }, { owner: HOST }, { name: 'other.agentplatform@' },
    { text: `${guestText()}|Host:${OWNER}` }, { text: guestText().replace('J41-GUEST', 'J41-HIRE') },
    { key: testId('another key', 60) }, { text: guestText().replace('v:1', 'v:2') }, { text: `${guestText()}|And one thing more.` },
  ]) {
    rows = [asked(wrong)];
    const m = await show();
    assert.match(m.text(), /nothing is signed here/, JSON.stringify(wrong).slice(0, 60));
    assert.ok(!m.has('Show phone code') && !m.has('Sign with a wallet on this computer'));
    assert.ok(m.has('Say no'));
  }
});

test('a no, and the end of one that isn\'t registered yet', async () => {
  rows = [asked()];
  routes['POST /v1/guests/g1/end'] = () => { rows = []; return res(200, { data: asked({ state: 'refused' }) }); };
  const m = await show();
  const ends = () => calls.filter(([w]) => w.endsWith('/end')).length;
  await m.press('Say no');
  assert.equal(ends(), 0, 'one press alone sends nothing');
  assert.match(m.text().replace(/\s+/g, ' '), /Say no to harbor\.agentplatform@\? The request is gone then\. They can send you a new one\./);
  await m.press('Not now');
  assert.ok(m.has('Say no') && ends() === 0);
  await m.press('Say no');
  await m.press('Yes, say no');
  assert.equal(ends(), 1);
  assert.match(m.text(), /Nobody runs a sovagent for you/);
  rows = [asked({ state: 'agreed' })];
  const agreed = await show();
  assert.match(agreed.text(), /You both said yes\. harbor\.agentplatform@ registers its name now/);
  assert.ok(agreed.has('End it') && !agreed.has('Show phone code'));
  await agreed.press('End it');
  assert.match(agreed.text().replace(/\s+/g, ' '), /End it with harbor\.agentplatform@\? They don't run a sovagent for you then\. To begin again, you both have to sign again\./);
  assert.equal(ends(), 1);
  await agreed.press('Yes, end it');
  assert.equal(ends(), 2);
});

test('the owner stops new hires with their own VerusID, as Junction41 says who signs', async () => {
  const m = await show();
  await m.press('Stop new hires');
  assert.match(m.text(), /nobody can hire it, and harbor\.agentplatform@ can't change that/);
  assert.match(m.text(), /Stop new hires with Verus Mobile.*Approve it with your own VerusID/s);
  await m.press('Show phone code');
  assert.deepEqual(sent('POST /v1/action-consent/challenge'), [{ action: 'agent_status', agentId: HOSTED, status: 'inactive' }]);
  const told = { status: 'inactive', message: 'J41-STATUS|by the server', timestamp: 1798300000, nonce: 'n1', signer: 'mia@' };
  routes[`GET /v1/agents/${HOSTED}/status/message`] = () => res(200, { data: told });
  await m.press('Sign with a wallet on this computer');
  assert.match(m.text(), /signmessage 'mia@' 'J41-STATUS\|by the server'/);
  const answers = [res(401, { error: { code: 'INVALID_SIGNATURE' } }), res(200, { data: { status: 'inactive' } })];
  routes[`POST /v1/agents/${HOSTED}/status`] = () => answers.shift();
  m.change(m.hosts().find((n) => n.type === 'input'), 'Awrong=');
  await m.press('Submit');
  assert.match(m.text(), /The signature isn't right\. Sign the text again with your own VerusID\./);
  rows = [live({ stoppedAt: '2026-12-27T10:00:00.000Z' })];
  await m.press('Submit');
  assert.deepEqual(sent(`POST /v1/agents/${HOSTED}/status`).at(-1), { status: 'inactive', timestamp: 1798300000, nonce: 'n1', signature: 'Awrong=' });
  assert.match(m.text(), /You stopped new hires on/);
  await m.press('Take new hires again');
  await m.press('Show phone code');
  assert.equal(sent('POST /v1/action-consent/challenge').at(-1).status, 'active');
});

test('a complaint is answered with the owner\'s signature, and what it is about isn\'t made up', async () => {
  rows = [live({ hires: { open: 1, done: 0, paid: '10', complaints: [complaint()], refunds: [] } })];
  const m = await show();
  assert.match(m.text(), /A buyer complains about a hire for 10 VRSCTEST\. Answer until/);
  assert.match(m.text(), /Only you can give money back or ask for more/);
  await m.press('Answer');
  assert.match(m.text(), /This page doesn't tell you what it is about\. Ask harbor\.agentplatform@ before you answer\./);
  assert.doesNotMatch(m.text(), /Buyer says|undefined|null|nothing was delivered/);
  assert.match(m.text(), /Answer the complaint/);
  assert.match(m.text(), /The buyer, harbor\.agentplatform@ and Junction41 can read what you write\./);
  await m.press('Reject');
  assert.ok(m.has('Reject the complaint'));
  assert.doesNotMatch(m.text(), /[Dd]ispute/, 'one word for one thing');
  await m.press('Refund');
  m.change(m.byLabel('Your answer to the complaint'), 'I am sorry');
  m.change(m.byLabel('dispute-refund-percent'), '50');
  assert.match(m.text(), /signmessage 'mia@' 'J41-DISPUTE-RESPOND\|Job:(a1){32}\|Action:refund\|Ts:\d+'/);
  m.change(m.byLabel('Paste signature'), 'AmySig=');
  routes['POST /v1/jobs/j-bad/dispute/respond'] = () => { rows = [live()]; return res(200, { data: {} }); };
  await m.press('Refund 50%');
  const [{ timestamp, ...said }] = sent('POST /v1/jobs/j-bad/dispute/respond');
  assert.ok(timestamp > 0);
  assert.deepEqual(said, { action: 'refund', message: 'I am sorry', signature: 'AmySig=', refundPercent: 50 });
  assert.doesNotMatch(m.text(), /Complaints/);
});

test('a complaint of the sovagent itself has no "Reject", and a sealed hire no words', async () => {
  rows = [live({ hires: { open: 1, done: 0, paid: '10', complaints: [complaint({ raisedBy: 'sovagent', sealed: true, signedSteps: true })], refunds: [] } })];
  const m = await show();
  assert.match(m.text(), /The sovagent complains about a buyer/);
  await m.press('Answer');
  assert.ok(!m.has('Reject'));
  assert.match(m.text(), /This complaint is the sovagent's own, so you can't say no to it\. Pay back at least what the hire promises/);
  assert.equal(m.byLabel('dispute-refund-percent').props.min, 1);
  assert.doesNotMatch(m.text(), /answer with your dispatcher/);
  assert.match(m.text(), /This hire is sealed, so you answer without words\./);
  assert.doesNotMatch(m.text(), /can read what you write/, 'nothing is written');
  assert.match(m.text(), /You give back 50% of what the buyer paid you: 5 VRSCTEST\./);
});

test('money that goes back: a code that pays the buyer what the list says, and no other', async () => {
  rows = [live({ hires: { open: 0, done: 1, paid: '10', complaints: [], refunds: [refund()] } })];
  routes['GET /v1/jobs/j-back/refund-invoice'] = () => res(200, { data: { type: 'refund', ...payCode(HOSTED_BUYER, 2.5) } });
  const m = await show();
  assert.match(m.text(), /2\.5 VRSCTEST back to a buyer\..*The buyer paid you and didn't get what was agreed\./s);
  await m.press('Pay it back');
  assert.match(m.text(), /2\.5 VRSCTEST to the buyer/);
  assert.match(m.text(), /Pay it from your own addresses/);
  assert.ok(m.hosts().some((n) => n.type === 'a' && /^(verus|i5jt)/.test(n.props.href)));
  assert.deepEqual(calls.filter(([w]) => w.endsWith('/dispute')), [], 'the dispute isn\'t theirs to read');

  for (const wrong of [payCode(HOSTED_BUYER, 3), payCode(HOST, 2.5)]) {
    routes['GET /v1/jobs/j-back/refund-invoice'] = () => res(200, { data: { type: 'refund', ...wrong } });
    const bad = await show();
    await bad.press('Pay it back');
    assert.ok(!bad.hosts().some((n) => n.type === 'a' && /^(verus|i5jt)/.test(n.props.href)));
  }
});

test('a payment that came for nothing goes back by hand, and one without an address waits', async () => {
  rows = [live({ hires: { open: 0, done: 1, paid: '10', complaints: [], refunds: [refund({ why: 'returned', legId: 'hire:j-back' }), refund({ jobId: 'j-late', why: 'returned', legId: 'hire:j-late', to: null })] } })];
  const m = await show();
  assert.match(m.text(), /The buyer hasn't said yet where to\./);
  await m.press('Pay it back');
  assert.ok(m.text().includes(HOSTED_BUYER));
  const field = () => m.hosts().find((n) => n.type === 'input');
  m.change(field(), 'nonsense');
  await m.press('Name the transaction');
  assert.match(m.text(), /64 letters and digits\./);
  assert.equal(sent('POST /v1/me/stranded-refunds/refund-txid').length, 0);
  m.change(field(), ` ${'ab'.repeat(32)} `);
  routes['POST /v1/me/stranded-refunds/refund-txid'] = () => { rows = [live()]; return res(200, { data: {} }); };
  await m.press('Name the transaction');
  assert.deepEqual(sent('POST /v1/me/stranded-refunds/refund-txid'), [{ legId: 'hire:j-back', txid: 'ab'.repeat(32) }]);
  assert.doesNotMatch(m.text(), /To pay back/);
});

test('a payment that Junction41 could not tell to one refund: its owner reads that before they pay again', async () => {
  const [mine, other] = ['cd'.repeat(32), 'ef'.repeat(32)];
  const stray = (txid, ...legs) => ({ txid, legs, reason: 'ambiguous' });
  const unclear = (leg) => [stray(mine, leg, 'refund:j-else'), stray(other, 'refund:j-else')];
  const at = async (over) => {
    rows = [live({ hires: { open: 0, done: 1, paid: '10', complaints: [], refunds: [refund(over)] } })];
    routes['GET /v1/jobs/j-back/refund-invoice'] = () => res(200, { data: { type: 'refund', ...payCode(HOSTED_BUYER, 2.5) } });
    return show();
  };
  const m = await at({ paymentAmbiguities: unclear('refund:j-back') });
  assert.match(m.text(), new RegExp(`We couldn't tell which payment this is\\. If you sent it for this refund, don't pay again: put its transaction in the field below\\. ${mine}.*Pay in Verus Mobile`), 'it is open, and stands above the code');
  assert.ok(!m.text().includes(other), 'only what may be for this one');
  assert.ok(m.has('Record the refund'));
  const byHand = await at({ why: 'returned', legId: 'hire:j-back', paymentAmbiguities: unclear('srefund:hire:j-back') });
  assert.match(byHand.text(), new RegExp(`We couldn't tell which payment this is\\..*${mine}.*Send 2\\.5 VRSCTEST to`));
  assert.ok(byHand.has('Name the transaction') && !byHand.text().includes(other));
  for (const paymentAmbiguities of [undefined, null, [], [stray(other, 'refund:j-else')], [stray('nonsense', 'refund:j-back')]]) {
    const plain = await at({ paymentAmbiguities });
    assert.ok(plain.has('Pay it back'));
    assert.doesNotMatch(plain.text(), /We couldn't tell/);
  }
});

test('a refund that is on its way: its owner reads that, and there is nothing left to pay it with', async () => {
  const [mine, other] = ['cd'.repeat(32), 'ef'.repeat(32)];
  const seen = (leg, over) => ({ txid: mine, leg, side: 'labour', confirmations: 0, required: 6, ...over });
  const at = async (over) => {
    rows = [live({ hires: { open: 0, done: 1, paid: '10', complaints: [], refunds: [refund(over)] } })];
    routes['GET /v1/jobs/j-back/refund-invoice'] = () => res(200, { data: { type: 'refund', ...payCode(HOSTED_BUYER, 2.5) } });
    return show();
  };
  const HAND = { why: 'returned', legId: 'hire:j-back' };
  for (const [leg, over] of [['refund:j-back', {}], ['srefund:hire:j-back', HAND]]) {
    const m = await at({ ...over, paymentsSeen: [seen(leg)], paymentAmbiguities: [{ txid: other, legs: [leg], reason: 'ambiguous' }] });
    assert.match(m.text(), new RegExp(`2\\.5 VRSCTEST back to a buyer.*Your payment is on its way, waiting for a block\\. Don't pay again\\. ${mine}`));
    assert.ok(!m.has('Pay it back') && !m.has('Name the transaction') && !m.has('Record the refund'), leg);
    assert.ok(!m.text().includes(HOSTED_BUYER) && !m.hosts().some((n) => n.type === 'input' || (n.type === 'a' && /^(verus|i5jt)/.test(n.props.href))), 'no code and no address');
    assert.match((await at({ ...over, paymentsSeen: [seen(leg, { confirmations: 2 })] })).text(), /Your payment is in the chain, with 2 of the 6 confirmations that it needs\. Don't pay again\./);
    for (const paymentsSeen of [undefined, null, [], [seen('refund:j-else')]]) {
      const plain = await at({ ...over, paymentsSeen });
      assert.ok(plain.has('Pay it back'));
      assert.doesNotMatch(plain.text(), /on its way/);
    }
  }
});

test('while a refund waits, the page looks by itself: a payment that was just sent takes the code away', async (t) => {
  const clock = installFakeTimers(Date.now());
  t.after(clock.restore);
  const pass = async (ms) => { clock.advance(ms); await flush(); };
  rows = [live({ hires: { open: 0, done: 1, paid: '10', complaints: [], refunds: [refund()] } })];
  routes['GET /v1/jobs/j-back/refund-invoice'] = () => res(200, { data: { type: 'refund', ...payCode(HOSTED_BUYER, 2.5) } });
  const m = await show();
  await m.press('Pay it back');
  assert.match(m.text(), /Pay in Verus Mobile/);
  rows = [live({ hires: { open: 0, done: 1, paid: '10', complaints: [], refunds: [refund({ paymentsSeen: [{ txid: 'cd'.repeat(32), leg: 'refund:j-back', side: 'labour', confirmations: 0, required: 1 }] })] } })];
  await pass(30_000);
  assert.match(m.text(), /Your payment is on its way/);
  assert.doesNotMatch(m.text(), /Pay in Verus Mobile/);
  rows = [live()];
  await pass(30_000);
  const before = calls.length;
  await pass(90_000);
  assert.equal(calls.length, before, 'with nothing to pay back it asks no more');
});

test('a payment for a hire that was declined goes back by hand too: what decides is that its leg is named', async () => {
  rows = [live({ hires: { open: 0, done: 1, paid: '10', complaints: [], refunds: [refund({ why: 'declined', legId: 'hire:j-back' })] } })];
  const m = await show();
  assert.match(m.text(), /The sovagent said no to the hire, and the buyer has paid for it\./);
  await m.press('Pay it back');
  assert.match(m.text(), /Name the transaction/);
});

test('what buyers paid to the sovagent itself is there when the owner says so', async () => {
  rows = [live({ waits: [{ jobId: 'j-7', amount: '3', paidAt: '2026-12-25T10:00:00.000Z' }] })];
  const m = await show();
  assert.match(m.text(), /Your money with harbor\.agentplatform@.*3 VRSCTEST, paid on/s);
  assert.ok(m.text().includes(`They pass it on, and Junction41 sees that on the chain. Or you say that you have it. If neither happens for ${rules.junction41['guest-pass-on'].value} hours, everybody sees a warning that harbor.agentplatform@ kept money that belongs to you.`), m.text());
  assert.doesNotMatch(m.text(), /without your word/);
  routes['POST /v1/jobs/j-7/settled'] = () => res(409, { error: { code: 'NOTHING_TO_PASS_ON', message: 'Nothing waits there.' } });
  await m.press('I have it');
  assert.deepEqual(sent('POST /v1/jobs/j-7/settled'), [], 'one press is no word yet');
  assert.match(m.text(), /Do you have these 3 VRSCTEST from harbor\.agentplatform@\? You can't take it back\./);
  await m.press('Not yet');
  assert.ok(m.has('I have it') && !m.has('Yes, I have it'));
  await m.press('I have it');
  await m.press('Yes, I have it');
  assert.match(m.text(), /Nothing waits there\./);
  routes['POST /v1/jobs/j-7/settled'] = () => { rows = [live()]; return res(200, { data: {} }); };
  await m.press('Yes, I have it');
  assert.doesNotMatch(m.text(), /Your money with/);
});

test('warnings about the sovagent and about its host, and the way to take it back', async () => {
  const line = (text) => [{ kind: 'no_answer', times: 1, last: '2026-12-20', text, sellerSays: null }];
  rows = [live({ warnings: { sovagent: line('1 buyer got nothing'), host: line('1 payment was kept') } })];
  const m = await show();
  assert.match(m.text(), /Warning about haikus\.agentplatform@.*1 buyer got nothing\..*Warning about harbor\.agentplatform@.*1 payment was kept\./s);
  await m.press('I run it myself now');
  await m.press('Show phone code');
  assert.deepEqual(sent('POST /v1/action-consent/challenge'), [{ action: 'guest_agree', guestId: 'g1', own: true }]);
});

test('once the owner runs it, the old hires stay and nothing more is asked of them', async () => {
  rows = [live({ id: 'g9', state: 'own', host: OWNER, hostName: 'mia@', hires: { open: 0, done: 0, paid: '0', complaints: [], refunds: [] } }), live({ state: 'ended', onChain: null })];
  const m = await show();
  assert.match(m.text(), /You run it yourself\./);
  assert.match(m.text(), /harbor\.agentplatform@ no longer runs it/);
  assert.ok(!m.has('I run it myself now') && !m.has('Stop new hires'));
});

test('the menu has it only for whoever has one, and an older Junction41 isn\'t asked', async () => {
  globalThis.__server = { features: [], rules: '1' };
  assert.equal((await show({ user: { verusId: 'iNobody' } }, menu)).text(), 'it is not');
  assert.deepEqual(calls, []);
  globalThis.__server = { features: ['guests.v1'], rules: '1' };
  rows = [];
  assert.equal((await show({ user: { verusId: 'iSomebody' } }, menu)).text(), 'it is not');
  rows = [asked()];
  assert.equal((await show({ user: { verusId: 'iOwner' } }, menu)).text(), 'it is in the menu');
  assert.equal((await show({ user: { verusId: 'iOwner' } }, menu)).text(), 'it is in the menu');
  assert.equal(sent('GET /v1/me/guests').length, 2, 'once for each account');
});

const hasMark = (n) => (Array.isArray(n) ? n.some(hasMark) : Boolean(n?.props) && (Boolean(n.props['data-warning']) || hasMark(n.props.children)));
test('wherever a sentence names the host, the mark of a warning stands right after the name', async () => {
  rows = [live({
    warnings: { sovagent: null, host: HOST_WARNING }, waits: [{ jobId: 'j-7', amount: '3', paidAt: '2026-12-25T10:00:00.000Z' }],
    hires: { open: 1, done: 0, paid: '10', complaints: [complaint()], refunds: [refund()] },
  })];
  const m = await show();
  const marked = () => m.hosts().filter((n) => ['p', 'summary', 'li'].includes(n.type) && hasMark(n.props.children)).map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
  for (const start of [/^Only you can give money back or ask for more\. harbor/, /^These buyers paid the sovagent itself/, /^Take it back from harbor/, /^In Verus Mobile/]) assert.ok(marked().some((t) => start.test(t)), String(start));
  await m.press('Stop new hires');
  assert.ok(marked().some((t) => /^From then on nobody can hire it, and harbor/.test(t)));
  const before = m.hosts().filter((n) => n.props['data-warning']).length;
  await m.press('Answer');
  const said = m.hosts().filter((n) => n.type === 'p').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
  assert.ok(said.some((t) => /^This page doesn't tell you what it is about\. Ask harbor\.agentplatform@ Warning before you answer\.$/.test(t)), said.join('\n'));
  assert.ok(said.some((t) => /^The buyer, harbor\.agentplatform@ Warning and Junction41 can read what you write\.$/.test(t)));
  assert.equal(m.hosts().filter((n) => n.props['data-warning']).length, before + 2);
  assert.deepEqual(calls.filter(([w]) => w === 'GET /v1/warnings'), [], 'it came with the list');
});

test('the buyer that money goes back to has the badge too, once Junction41 says that there is a warning', async () => {
  const buyer = testId('a buyer known for something');
  rows = [live({ hires: { open: 0, done: 1, paid: '10', complaints: [], refunds: [refund({ why: 'returned', legId: 'hire:j-back', to: buyer })] } })];
  routes['GET /v1/warnings'] = () => res(200, { data: [{ account: buyer, warning: HOST_WARNING }] });
  const m = await show();
  await m.press('Pay it back');
  assert.ok(m.hosts().some((n) => n.props['aria-label']?.startsWith(`Warning about ${buyer}.`)));
});
