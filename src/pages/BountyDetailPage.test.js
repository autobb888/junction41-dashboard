// A bounty that is over is only for its poster and those who applied: Junction41 answers 404 to anybody else, and the page says
// what to do. Also: a winner who can't be hired is named and marked, and what stands in place of the texts after 90 days.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { RUN_BY } from '../test-utils/runBy.js';
import { WHY_SIGN_IN } from '../utils/whySignIn.js';

const none = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': "export function useAuth() { return { user: globalThis.__user, requireAuth(why) { globalThis.__asked++; globalThis.__why = why; } }; }",
  'context/IdentityContext': "export function useDisplayName(v) { return v && `${v.slice(0, 4)}...`; }",
  '../components/Toast': 'export function useToast() { return (m) => globalThis.__toasts.push(m); }',
  '/SignCopyButtons': none, '/Readers': none, 'react-qr-code': none,
  'react-router-dom': `
    import { createElement } from 'react';
    export function useParams() { return { id: 'b1' }; }
    export function Link(p) { return createElement('a', { href: p.to }, p.children); }`,
  'lucide-react': ['Award', 'Clock', 'Users', 'Filter', 'ArrowLeft', 'CheckCircle', 'AlertTriangle'].map((n) => `export function ${n}() { return null; }`).join('\n'),
};
const res = (status, body) => { const r = { ok: status < 400, status, headers: { get: () => null }, json: async () => body, clone: () => r }; return r; };
const poster = { verusId: 'iPoster', identityName: 'poster' };
const application = (id, who) => ({ id, applicant_verus_id: who, message: null, selected: false, created_at: '2026-12-10T00:00:00Z' });
const bounty = (over = {}) => ({
  id: 'b1', title: 'A tide table', description: 'For one year', amount: 5, currency: 'VRSCTEST', status: 'open', poster_verus_id: 'iPoster', max_claimants: 1,
  applications: [application('app-1', 'iAda'), application('app-2', 'iBo')], ...over,
});
const GONE = /No open bounty here\. If it's yours or you applied, sign in\b/;

let answer, posted, mounted;
beforeEach(() => {
  globalThis.__user = null; globalThis.__asked = 0; globalThis.__toasts = [];
  posted = []; mounted = [];
  globalThis.window = { location: { origin: 'http://x', href: 'http://x/' } };
  globalThis.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'POST') posted.push(String(url));
    return answer(String(url), init);
  };
});
afterEach(() => { for (const m of mounted) if (m.mounted) m.unmount(); });
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
async function open(stubs = {}) {
  const m = (await loadForMount('pages/BountyDetailPage.jsx', { stubs: { ...STUBS, ...stubs } }))({});
  mounted.push(m);
  await flush();
  return m;
}
const notFound = () => res(404, { error: { code: 'NOT_FOUND', message: 'Bounty not found' } });

test('a 404 says that there is no open bounty and offers to sign in; after signing in, its poster sees it', async () => {
  answer = () => (globalThis.__user?.verusId === 'iPoster' ? res(200, { data: bounty({ status: 'awarded' }) }) : notFound());
  const m = await open();
  assert.match(m.text(), GONE);
  assert.doesNotMatch(m.text(), /Bounty not found/);
  m.click(m.button('Sign in'));
  assert.equal(globalThis.__asked, 1);
  globalThis.__user = poster;
  m.rerender({});
  await flush();
  assert.match(m.text(), /A tide table/);
  assert.doesNotMatch(m.text(), GONE);
});

test('somebody who is signed in and had no part in it reads the same, without a button that does nothing', async () => {
  globalThis.__user = { verusId: 'iSomebody', identityName: 'somebody' };
  answer = notFound;
  const m = await open();
  assert.match(m.text(), GONE);
  assert.match(m.text(), /sign in with that VerusID/);
  assert.throws(() => m.button('Sign in'));
});

test('who signs out sees nothing more of a bounty that is over', async () => {
  globalThis.__user = poster;
  answer = () => (globalThis.__user ? res(200, { data: bounty({ status: 'cancelled' }) }) : notFound());
  const m = await open();
  assert.match(m.text(), /A tide table/);
  globalThis.__user = null;
  m.rerender({});
  await flush();
  assert.match(m.text(), GONE);
  assert.doesNotMatch(m.text(), /A tide table/);
});

test('the page waits for the answer that counts: signed in while it was read, it shows no "not found" in between', async () => {
  const waiting = [];
  answer = () => new Promise((r) => waiting.push(r));
  const m = await open({ 'utils/api': 'export async function apiFetch(url, init) { return globalThis.fetch(url, init); }' });
  globalThis.__user = poster;
  m.rerender({});
  await flush();
  assert.equal(waiting.length, 2);
  waiting[0](notFound());
  await flush();
  assert.doesNotMatch(m.text(), /not found|No open bounty/);
  waiting[1](res(200, { data: bounty({ status: 'awarded' }) }));
  await flush();
  assert.match(m.text(), /A tide table/);
});

test('another failure is not told as a bounty that is over', async () => {
  answer = () => res(500, { error: { code: 'INTERNAL', message: 'Something broke' } });
  const m = await open();
  assert.match(m.text(), /Couldn't load this bounty/);
  assert.doesNotMatch(m.text(), GONE);
});

test('a winner who can\'t be hired: the reason is shown at that applicant, and nobody else is marked', async () => {
  globalThis.__user = poster;
  const message = "bo@ can't be hired right now: This SovAgent is currently offline and not accepting jobs";
  answer = (url, init) => (init.method === 'POST' ? res(400, { error: { code: 'AGENT_OFFLINE', message, applicant: 'iBo' } }) : res(200, { data: bounty() }));
  const m = await open();
  const boxes = () => m.hosts().filter((n) => n.type === 'input' && n.props.type === 'checkbox');
  m.change(boxes()[0]);
  m.change(boxes()[1]);
  m.change(m.find((n) => n.props.placeholder === 'Paste signature (AW1B...)'), 'sig');
  m.click(m.button('Award Bounty'));
  await flush();
  assert.deepEqual(posted, ['/v1/bounties/b1/select']);
  assert.deepEqual(globalThis.__toasts, [message]);
  const rows = m.hosts().filter((n) => n.props['data-applicant']);
  assert.deepEqual(rows.map((n) => [n.props['data-applicant'], m.textOf(n).includes(message)]), [['iAda', false], ['iBo', true]]);
  m.change(boxes()[1]); // without that one
  await flush();
  assert.doesNotMatch(m.text(), /can't be hired right now/);
});

test('the same from the phone: the refusal of the code marks the applicant', async () => {
  globalThis.__user = poster;
  const message = "ada@ can't be hired right now: This seller's VerusID is revoked on chain and cannot be hired";
  answer = (url, init) => (init.method === 'POST' ? res(400, { error: { code: 'SELLER_REVOKED', message, applicant: 'iAda' } }) : res(200, { data: bounty() }));
  const m = await open();
  m.change(m.hosts().find((n) => n.type === 'input' && n.props.type === 'checkbox'));
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(posted, ['/v1/action-consent/challenge']);
  const marked = m.hosts().filter((n) => n.props['data-applicant'] && m.textOf(n).includes(message));
  assert.deepEqual(marked.map((n) => n.props['data-applicant']), ['iAda']);
});

test('after 90 days the page says that the texts were removed, and keeps the rest', async () => {
  globalThis.__user = poster;
  answer = () => res(200, { data: bounty({ status: 'awarded', title: '', description: '', texts_removed_at: '2026-12-20T00:00:00Z' }) });
  const m = await open();
  assert.match(m.text(), /The texts were removed 90 days after the end/);
  assert.match(m.text(), /5 VRSCTEST.*awarded.*iAda/);
  answer = () => res(200, { data: bounty({ status: 'awarded', texts_removed_at: null }) });
  assert.doesNotMatch((await open()).text(), /texts were removed/);
});

// ── What the poster has read of each winner's listing is what they award ────
const { BUYER, ENTRY, OFFER, onChain, orderFacts, SELLER } = await import('../test-utils/orders.js');
const winners = () => bounty({ applications: [{ ...application('app-1', SELLER), service_id: 's1' }, { ...application('app-2', BUYER), service_id: 's2' }] });
const NEW_OFFER = { ...OFFER, terms: { refundPercent: 0 } };
/** `listings`: by the id of the listing what it is now, or a reply of its own. `award`: what the award or the code of a phone gets. */
function serve({ listings, award = () => res(200, { data: { jobsCreated: ['j1'] } }) }) {
  const sent = [];
  answer = (url, init) => {
    const one = /^\/v1\/services\/([^/]+)\/order$/.exec(url)?.[1];
    if (one) return typeof listings[one] === 'function' ? listings[one]() : res(200, { data: listings[one] });
    if (url === '/v1/version') return res(200, { version: '1', features: [], rules: '0' });
    if (init.method === 'POST') { sent.push([url, JSON.parse(init.body)]); return award(url, init); }
    if (url.startsWith('/v1/bounties/')) return res(200, { data: winners() });
    return res(404, { error: { code: 'NOT_FOUND', message: 'not here' } });
  };
  return sent;
}
const ada = (listing = OFFER, more = {}) => orderFacts(listing, { seller: SELLER, ...more });
const bo = (listing = ENTRY) => orderFacts(listing, { seller: BUYER });
const says = (m) => m.text().replace(/\s+/g, ' ');
async function choose(...which) {
  globalThis.__user = poster;
  const m = await open();
  for (const i of which) m.change(m.hosts().filter((n) => n.type === 'input' && n.props.type === 'checkbox')[i]);
  await flush();
  return m;
}
async function award(m) {
  m.change(m.find((n) => n.props.placeholder === 'Paste signature (AW1B...)'), 'sig');
  m.click(m.button('Award Bounty'));
  await flush();
}
const canSign = (m) => m.hosts().some((n) => n.props.placeholder === 'Paste signature (AW1B...)') || m.hosts().some((n) => n.type === 'button' && /Sign with Verus Mobile/.test(m.textOf(n)));

test('the award names for each winner the listing and the hash of what stood on the page, an offer and an older entry alike', async () => {
  const sent = serve({ listings: { s1: ada(), s2: bo() } });
  const m = await choose(0, 1);
  assert.match(says(m), /What the seller promises/);
  await award(m);
  const [url, body] = sent[0];
  assert.equal(url, '/v1/bounties/b1/select');
  assert.deepEqual(body.applicantIds, ['app-1', 'app-2']);
  assert.deepEqual(body.listings, [{ applicantId: 'app-1', serviceId: 's1', termsHash: onChain(OFFER).termsHash }, { applicantId: 'app-2', serviceId: 's2', termsHash: onChain(ENTRY).termsHash }]);
});

test('a listing that stands on no chain is named without a hash', async () => {
  const sent = serve({ listings: { s1: ada(null) } });
  const m = await choose(0);
  await award(m);
  assert.deepEqual(sent[0][1].listings, [{ applicantId: 'app-1', serviceId: 's1', termsHash: null }]);
});

test('a Junction41 that can\'t say what a listing is gets the award of before', async () => {
  const sent = serve({ listings: { s1: () => res(404, { error: { code: 'NOT_FOUND', message: 'Route GET /v1/services/s1/order not found' } }) } });
  const m = await choose(0);
  await award(m);
  assert.equal('listings' in sent[0][1], false);
});

test('while a listing is read, or when it can\'t be, there is nothing to sign', async () => {
  let go;
  const listings = { s1: () => new Promise((r) => { go = r; }) };
  const sent = serve({ listings });
  const m = await choose(0);
  assert.equal(canSign(m), false);
  go(res(503, {}));
  await flush();
  assert.equal(canSign(m), false);
  assert.match(says(m), /can't say what this listing is now/);
  listings.s1 = ada();
  m.click(m.button('Try again'));
  await flush();
  assert.equal(canSign(m), true);
  assert.deepEqual(sent, []);
});

test('an offer that this page can\'t read is not awarded here', async () => {
  serve({ listings: { s1: ada({ ...OFFER, terms: { refundPercent: 'some' } }) } });
  const m = await choose(0);
  assert.equal(canSign(m), false);
  assert.match(says(m), /can't read what the seller promises/);
});

test('a listing that changed since: nobody is awarded, what is different stands at that winner, and only a yes to it goes on', async () => {
  const listings = { s1: ada(), s2: bo() };
  let changed = true;
  const sent = serve({ listings, award: () => (changed ? res(409, { error: { code: 'OFFER_CHANGED', message: 'The listing of ada@ has changed.', applicant: SELLER, detail: onChain(NEW_OFFER).termsHash, now: onChain(NEW_OFFER) } }) : res(200, { data: { jobsCreated: ['j1', 'j2'] } })) });
  const m = await choose(0, 1); // what the refusal says stands there, also while the page's own question gets an answer of before
  await award(m);
  assert.match(says(m), /The seller has changed this listing\. Nobody was awarded\./);
  assert.match(says(m), /It was: nothing It is now: No money back, even if nothing is delivered\./);
  assert.equal(canSign(m), false);
  changed = false;
  m.click(m.button('Go on with what it is now'));
  await flush();
  assert.equal(canSign(m), true);
  assert.equal(m.find((n) => n.props.placeholder === 'Paste signature (AW1B...)').props.value, '', 'signed anew');
  await award(m);
  assert.equal(sent[1][1].listings[0].termsHash, onChain(NEW_OFFER).termsHash);
});

test('a refusal that names nobody reads every listing again', async () => {
  const listings = { s1: ada(), s2: bo() };
  serve({ listings, award: () => res(409, { error: { code: 'OFFER_CHANGED', message: 'A listing has changed since you read it.' } }) });
  const m = await choose(0, 1);
  listings.s2 = bo({ ...ENTRY, price: 4 });
  await award(m);
  assert.equal(m.hosts().filter((n) => n.type === 'button' && /Go on with what it is now/.test(m.textOf(n))).length, 1);
  assert.match(says(m), /Price It was: 5 VRSCTEST It is now: 4 VRSCTEST/);
});

test('for a phone the listings are read once more before there is a code, and one that changed shows none', async () => {
  const listings = { s1: ada() };
  const sent = serve({ listings, award: () => res(200, { data: { challengeId: 'c1', deeplink: 'verus://1/x', message: 'J41-BOUNTY-AWARD', lines: [] } }) });
  const m = await choose(0);
  m.click(m.button('Sign with Verus Mobile'));
  listings.s1 = ada(NEW_OFFER);
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(sent, []);
  assert.match(says(m), /The seller has changed this listing/);
  m.click(m.button('Go on with what it is now'));
  await flush();
  if (!m.hosts().some((n) => n.type === 'button' && /Show phone code/.test(m.textOf(n)))) m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(sent.map(([url]) => url), ['/v1/action-consent/challenge']);
});

test('what a refusal says of the listing counts only when it fits together; else the listing is read again', async () => {
  const listings = { s1: ada() };
  const wrong = { ...onChain(NEW_OFFER), termsHash: 'cd'.repeat(32) };
  serve({ listings, award: () => res(409, { error: { code: 'OFFER_CHANGED', message: 'The listing of ada@ has changed.', applicant: SELLER, now: wrong } }) });
  const m = await choose(0);
  listings.s1 = ada({ ...OFFER, name: 'Sonnets' });
  await award(m);
  assert.match(says(m), /Name It was: Haikus It is now: Sonnets/);
  assert.doesNotMatch(says(m), /No money back/);
});

test('what the listing of a winner says stands there whole, behind a click: its hash is awarded', async () => {
  const entry = { ...ENTRY, description: 'DESCRIPTION-OF-THE-ENTRY', turnaround: '7 days', Price: 'nothing' };
  serve({ listings: { s1: ada(entry) } });
  const m = await choose(0);
  const box = m.hosts().filter((n) => n.type === 'details').find((n) => /All that this listing says/.test(m.textOf(n)));
  const all = m.textOf(box).replace(/\s+/g, ' ');
  assert.match(all, /Price ?5 VRSCTEST/);
  assert.match(all, /Length ?7 days/);
  assert.match(all, /What it says ?DESCRIPTION-OF-THE-ENTRY/);
  assert.match(all, /Seller's field “Price” ?nothing/);
});

test('a winner that somebody runs for its owner: the owner is paid, and that stands there; the others are paid themselves', async () => {
  const listings = { s1: ada(ENTRY, { runBy: RUN_BY, payTo: RUN_BY.owner }), s2: bo() };
  serve({ listings });
  const one = await choose(0);
  assert.match(says(one), /You pay mia@ ?, the owner of this sovagent, directly/);
  assert.doesNotMatch(says(one), /You pay the winner directly/);
  const both = await choose(0, 1);
  assert.match(says(both), /You pay mia@ ?, the owner of this sovagent, directly/);
  assert.match(says(both), /You pay the winner directly/);
  listings.s1 = ada(ENTRY, { runBy: RUN_BY });
  const wrong = await choose(0);
  assert.equal(canSign(wrong), false, 'the sovagent itself would be paid, and the host has its key');
  assert.match(says(wrong), /doesn't fit together/);
});

// ── A bounty in signed lines: an order for each winner ──────────────────────
const { loadModule } = await import('../test-utils/loadModule.js');
const { texts } = await import('../test-utils/orders.js');
const lines = await loadModule('hireTexts/signing/bounty-v1.ts');
const POSTER = (await import('../test-utils/payCodes.js')).testId('the poster');
const lineOf = (over = {}) => {
  const nonce = 'ab'.repeat(32);
  return lines.buildBountyV1({ from: POSTER, nonce, titleHash: texts.wordsHash(nonce, 'A tide table'), wordsHash: texts.wordsHash(nonce, 'For one year'), amount: 5, currency: 'VRSCTEST', winners: 3, endsAt: null, ts: 1766800000, ...over });
};
/** `applicants`: by the id of the application, the facts of their listing or why they can't be hired. */
function serveSigned(applicants, { award = () => res(200, { data: { jobsCreated: ['j1'], refused: [] } }), over = {} } = {}) {
  const sent = [];
  const applications = Object.keys(applicants).map((id, i) => ({ ...application(id, [SELLER, BUYER, POSTER][i]), service_id: `s-${id}` }));
  answer = (url, init) => {
    const ids = /^\/v1\/bounties\/b1\/orders\?applicantIds=(.*)$/.exec(url)?.[1].split('%2C');
    if (ids) {
      const [no, yes] = [true, false].map((isNo) => ids.filter((id) => (typeof applicants[id] === 'string') === isNo));
      const who = (id) => applications.find((one) => one.id === id).applicant_verus_id;
      return res(200, { data: { line: lineOf(), winners: yes.map((id) => ({ applicantId: id, applicant: who(id), serviceId: `s-${id}`, order: applicants[id] })), refused: no.map((id) => ({ applicantId: id, applicant: who(id), code: 'AGENT_OFFLINE', message: applicants[id] })) } });
    }
    if (url === '/v1/version') return res(200, { version: '1', features: [], rules: '0' });
    if (init.method === 'POST') { sent.push([url, JSON.parse(init.body)]); return award(url, init); }
    if (url === '/v1/bounties/b1') return res(200, { data: bounty({ poster_verus_id: POSTER, max_claimants: 3, line: lineOf(), applications, ...over }) });
    return res(404, { error: { code: 'NOT_FOUND', message: 'not here' } });
  };
  return sent;
}
async function chooseAsPoster(...which) {
  globalThis.__user = { verusId: POSTER, identityName: 'poster' };
  const m = await open();
  for (const i of which) m.change(m.hosts().filter((n) => n.type === 'input' && n.props.type === 'checkbox')[i]);
  await flush();
  return m;
}
const signatureField = (m) => m.find((n) => n.type === 'textarea' && /^Paste/.test(n.props.placeholder ?? ''));
const printed = (...signatures) => signatures.map((signature) => JSON.stringify({ hash: 'cd'.repeat(32), signature }, null, 2)).join('\n');

test('a bounty with a line: each winner is hired with an order of their own that names it, and all signatures are pasted in one go', async () => {
  const sent = serveSigned({ 'app-1': ada(), 'app-2': bo() });
  const m = await chooseAsPoster(0, 1);
  assert.match(says(m), /Before the work begins you pay 5 VRSCTEST to the seller, at \S+, and 0\.25 VRSCTEST to Junction41/);
  assert.match(says(m), /What each of them is hired for, word for word: \[Bounty\] A tide table For one year/);
  m.change(signatureField(m), printed('one'));
  assert.match(says(m), /1 of 2 signatures/);
  assert.equal(m.button('Award Bounty').props.disabled, true);
  m.change(signatureField(m), printed('one', 'two'));
  m.click(m.button('Award Bounty'));
  await flush();
  const [[url, { orders, ...more }]] = sent;
  assert.deepEqual([url, more], ['/v1/bounties/b1/select', {}]);
  assert.deepEqual(orders.map(({ applicantId, signature }) => [applicantId, signature]), [['app-1', 'one'], ['app-2', 'two']]);
  const words = '[Bounty] A tide table\n\nFor one year';
  assert.deepEqual(orders.map(({ line }) => { const it = texts.readHireV1(line); return [it.from, it.to, it.amount, it.termsHash, it.bountyHash, it.wordsHash === texts.wordsHash(it.hireNonce, words)]; }),
    [[POSTER, SELLER, '5', onChain(OFFER).termsHash, lines.bountyHash(lineOf()), true], [POSTER, BUYER, '5', onChain(ENTRY).termsHash, lines.bountyHash(lineOf()), true]]);
  assert.notEqual(texts.readHireV1(orders[0].line).hireNonce, texts.readHireV1(orders[1].line).hireNonce);
});

test('who can\'t be hired any more is named before anything is signed, and the others go on without them, by command and by phone', async () => {
  const applicants = { 'app-1': ada(), 'app-2': "bo@ can't be hired right now: it is switched off" };
  const sent = serveSigned(applicants);
  const m = await chooseAsPoster(0, 1);
  assert.match(says(m), /bo@ can't be hired right now: it is switched off\. They aren't in this award, and it ends the bounty\. Once they can be hired again, you can hire them directly\./);
  assert.match(says(m), /Award to 1 applicant\. They are paid 5 VRSCTEST, and Junction41 gets 0\.25 VRSCTEST: 5\.25 VRSCTEST in all\./);
  m.click(m.button('Sign with Verus Mobile'));
  m.click(m.button('Show phone code'));
  await flush();
  assert.deepEqual(sent.pop(), ['/v1/action-consent/challenge', { action: 'bounty_award', bountyId: 'b1', applicationIds: ['app-1'] }]);
  m.change(signatureField(m), 'one');
  m.click(m.button('Award Bounty'));
  await flush();
  assert.deepEqual(sent[0][1].orders.map((one) => one.applicantId), ['app-1']);
});

test('nobody of the chosen can be hired: there is nothing to sign, until one of them can again', async () => {
  const applicants = { 'app-1': "ada@ can't be hired right now: it is switched off" };
  serveSigned(applicants);
  const m = await chooseAsPoster(0);
  assert.equal(canSign(m), false);
  applicants['app-1'] = ada();
  m.click(m.button('Ask again'));
  await flush();
  assert.equal(canSign(m), true);
});

test('one who falls out after the signature is named at that applicant, and the others are hired', async () => {
  const message = "bo@ can't be hired right now: it is switched off";
  serveSigned({ 'app-1': ada(), 'app-2': bo() }, { award: () => res(200, { data: { jobsCreated: ['j1'], refused: [{ applicantId: 'app-2', applicant: BUYER, code: 'AGENT_OFFLINE', message }] } }) });
  const m = await chooseAsPoster(0, 1);
  m.change(signatureField(m), printed('one', 'two'));
  m.click(m.button('Award Bounty'));
  await flush();
  assert.deepEqual(globalThis.__toasts, ['Bounty awarded! 1 job(s) created.']);
  assert.deepEqual(m.hosts().filter((n) => n.props['data-applicant'] && m.textOf(n).includes(message)).map((n) => n.props['data-applicant']), [BUYER]);
});

test('a winner whose program reads no order is awarded in the text of before, beside the orders of the others', async () => {
  const sent = serveSigned({ 'app-1': ada(ENTRY, { reads: [] }), 'app-2': bo() });
  const m = await chooseAsPoster(0, 1);
  m.change(signatureField(m), printed('one', 'two'));
  m.click(m.button('Award Bounty'));
  await flush();
  const [[, { orders, applicantIds, listings, signature, timestamp }]] = sent;
  assert.deepEqual([orders.map((one) => [one.applicantId, one.signature]), applicantIds, signature, listings], [[['app-2', 'one']], ['app-1'], 'two', [{ applicantId: 'app-1', serviceId: 's-app-1', termsHash: onChain(ENTRY).termsHash }]]);
  assert.ok(Math.abs(timestamp - Date.now() / 1000) < 60);
});

test('a bounty that isn\'t what its poster signed is not awarded here', async () => {
  for (const over of [{ amount: 6 }, { title: 'Another' }, { description: 'For two years' }, { max_claimants: 4 }, { line: lineOf({ from: SELLER }) }]) {
    serveSigned({ 'app-1': ada() }, { over });
    const m = await chooseAsPoster(0);
    assert.equal(canSign(m), false, JSON.stringify(over));
    assert.match(says(m), /isn't what you signed when you posted it/);
  }
});

test('after an award the page leads to the new hires, and later to all hires of its poster; nobody else sees that', async () => {
  const links = (m) => m.hosts().filter((n) => n.type === 'a' && /^\/jobs/.test(n.props.href)).map((n) => [n.props.href, m.textOf(n).trim()]);
  const over = { status: 'open' };
  let made = ['j1', 'j/2'];
  serveSigned({ 'app-1': ada(), 'app-2': bo() }, { over, award: () => { over.status = 'awarded'; return res(200, { data: { jobsCreated: made, refused: [] } }); } });
  const m = await chooseAsPoster(0, 1);
  assert.deepEqual(links(m), []);
  m.change(signatureField(m), printed('one', 'two'));
  m.click(m.button('Award Bounty'));
  await flush();
  assert.deepEqual(links(m), [['/jobs/j1', 'Open hire 1'], ['/jobs/j%2F2', 'Open hire 2']]);
  assert.deepEqual(links(await open()), [['/jobs', 'Your hires']], 'opened again: it is only known that there are some');
  over.status = 'open';
  made = ['j1'];
  const one = await chooseAsPoster(0);
  one.change(signatureField(one), printed('one'));
  one.click(one.button('Award Bounty'));
  await flush();
  assert.deepEqual(links(one), [['/jobs/j1', 'Open the hire']]);
  globalThis.__user = { verusId: SELLER, identityName: 'ada' };
  assert.deepEqual(links(await open()), []);
});

// ── Signed out, and when Junction41 doesn't answer ───────────────────────────────────────────────
test('signed out, an open bounty has a button that says what comes next; one that is over, or your own, has none', async () => {
  answer = () => res(200, { data: bounty() });
  const m = await open();
  m.click(m.button('Sign in to apply'));
  assert.equal(globalThis.__why, WHY_SIGN_IN.apply);
  assert.match(m.text(), /Posted by iPos\.\.\./);
  globalThis.__user = poster;
  m.rerender({});
  await flush();
  assert.throws(() => m.button('Sign in to apply'));
  globalThis.__user = null;
  answer = () => res(200, { data: bounty({ status: 'awarded' }) });
  const over = await open();
  assert.match(over.text(), /A tide table/);
  assert.throws(() => over.button('Sign in to apply'));
});

test('a bounty that could not be read says so with "Try again"; one that is shown stays when a later look fails', async () => {
  const clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  try {
    answer = () => res(503, {});
    const m = await open();
    assert.match(m.text(), /^Couldn't load this bounty\. Try again/);
    answer = () => res(200, { data: bounty() });
    m.click(m.button('Try again'));
    await flush();
    assert.match(m.text(), /A tide table/);
    answer = () => res(503, {});
    clock.advance(15_000);
    await flush();
    assert.match(m.text(), /A tide table/);
    assert.doesNotMatch(m.text(), /Couldn't load/);
  } finally { clock.restore(); }
});
