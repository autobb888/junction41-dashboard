// Awarding a bounty on its page, with the real worker, a made-up server, sellers and phone: one winner, one scan, one hire at a time.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hireSeller } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { fakeStorage } from '../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const SOURCE = `
  import { createElement } from 'react';
  import AlarmProvider from './components/Alarms';
  import BountyDetailPage from './pages/BountyDetailPage';
  export default function Page() { return createElement(AlarmProvider, null, createElement(BountyDetailPage)); }`;
const nothing = 'export default function Stub() { return null; }';
const STUBS = {
  'context/AuthContext': 'export const useAuth = () => globalThis.__auth;',
  'context/IdentityContext': 'export const useDisplayName = (v) => globalThis.__names[v] ?? v;',
  'hires/hireWorker.js': 'export const askHires = (...a) => globalThis.__ask(...a); export const hireProblem = () => null;',
  '/Toast': 'export const useToast = () => (words) => globalThis.__toasts.push(words);',
  'react-qr-code': nothing,
  'react-router-dom': `
    import { createElement } from 'react';
    export const useParams = () => ({ id: 'b1' });
    export const Link = (p) => createElement('a', { href: p.to }, p.children);`,
};

let server, ada, bo, old, idb, locks, clock, mounted, looks, isAhead; // `isAhead`: by how many ms the clock of this device is
const realFetch = globalThis.fetch;
beforeEach(async () => {
  clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z'));
  const how = { now: () => Math.floor(Date.now() / 1000) };
  const reads = ['hire-1', 'job-4', 'steps-1'];
  [ada, bo, old] = [await hireSeller('ada', { ...how, reads }), await hireSeller('bo', { ...how, reads }), await hireSeller('old', how)];
  server = hireServer({ person: PERSON, now: () => Date.now(), listings: { svcAda: ada, svcBo: bo, svcOld: old } });
  globalThis.fetch = (url, options) => server.fetch(url, options);
  [idb, locks, mounted, looks, isAhead] = [tinyIdb(), tinyLocks(), [], new Set(), 0];
  globalThis.sessionStorage = fakeStorage();
  globalThis.window = { crypto: globalThis.crypto, location: { pathname: '/bounties/b1', origin: 'http://x', href: 'http://x/' }, history: { state: { key: 'k1' } } };
  globalThis.document = { visibilityState: 'visible', body: { style: {} }, addEventListener: (name, fn) => name === 'visibilitychange' && looks.add(fn), removeEventListener: (_, fn) => looks.delete(fn) };
  globalThis.__auth = { user: { verusId: PERSON, identityName: 'mia' }, refreshUser() {}, requireAuth() {} };
  [globalThis.__toasts, globalThis.__names] = [[], { [ada.id]: 'ada@', [bo.id]: 'bo@', [old.id]: 'old@' }];
});
afterEach(() => {
  mounted.forEach((m) => m.mounted && m.unmount());
  clock.restore();
  globalThis.fetch = realFetch;
  for (const name of ['document', 'window', 'sessionStorage', '__auth', '__ask', '__toasts', '__names']) delete globalThis[name];
});
const settle = async () => { for (let i = 0; i < 80; i++) await new Promise((r) => { setTimeout(r, 0); }); };
const later = async (ms) => { clock.advance(ms); await settle(); };
const ALL = { appAda: 'svcAda', appBo: 'svcBo', appOld: 'svcOld' };

/** The page in a tab. */
async function open({ hasKey = true } = {}) {
  const { ask } = await hireTab({ idb, locks, now: () => Date.now() + isAhead });
  globalThis.__ask = ask;
  if (hasKey && (await ask('key', {})).is !== 'here') { await ask('askKey', {}); await answerKey(); await ask('key', {}); }
  const m = (await loadForMount(null, { source: SOURCE, stubs: STUBS }))({});
  mounted.push(m);
  await settle();
  m.says = () => m.text().replace(/\s+/g, ' ');
  m.box = (who) => m.hosts().find((n) => n.props.type === 'checkbox' && n.props['aria-label'] === `Choose ${who.id}`);
  m.tick = async (who) => { m.act(() => m.box(who).props.onChange()); await settle(); };
  m.link = () => m.hosts().find((n) => n.type === 'a' && /Open in Verus Mobile/.test(m.textOf(n)))?.props.href;
  m.has = (name) => m.hosts().find((n) => n.type === 'button' && m.textOf(n).trim() === name);
  m.press = async (name) => { const it = m.has(name); assert.ok(it, `no button "${name}": ${m.says()}`); assert.ok(!it.props.disabled, `"${name}" is off`); m.click(it); await settle(); };
  m.links = () => m.hosts().filter((n) => n.type === 'a' && /hire/i.test(m.textOf(n))).map((n) => [m.textOf(n), n.props.href]);
  return m;
}
async function answerKey() {
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
}
const SIGN = 'Sign with Verus Mobile';
const challenges = () => server.asked.filter((a) => a.path.endsWith('/challenge'));

test('one winner: their listing and what it costs, one scan, and the hire is there', async () => {
  await server.posts({ applicants: ALL });
  const m = await open();
  await m.tick(ada);
  assert.match(m.says(), /You hire them with their listing “Translation”\./);
  assert.match(m.says(), /To the sovagent 5 VRSCTEST Junction41's fee 0\.25 VRSCTEST Together 5\.25 VRSCTEST/);
  assert.match(m.says(), /Everybody can read this order: it is the bounty's text/);
  await m.press(SIGN);
  assert.match(m.link(), /^verus:\/\/1\//);
  assert.match(m.says(), /You hire: ada\.VRSCTEST@.*Price: 5 VRSCTEST, plus 0\.25 VRSCTEST fee/);
  assert.match(m.says(), /They are hired for the title and the text of this bounty\./);
  assert.equal(server.hires.size, 0);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.equal(server.hires.size, 1);
  assert.deepEqual(globalThis.__toasts, ['Bounty awarded!']);
  assert.deepEqual(m.links().filter(([name]) => name === 'Open the hire'), [['Open the hire', '/jobs/job-1']]);
  assert.equal(m.link(), undefined);
  assert.deepEqual(server.asked.filter((a) => /select|action-consent/.test(a.path)), [], 'nothing that Junction41 could read as an order');
});

test('with room for two: the second one is a scan of their own, and the bounty stays open in between', async () => {
  await server.posts({ winners: 2, applicants: ALL });
  const m = await open();
  for (const [who, hires] of [[ada, 1], [bo, 2]]) {
    await m.tick(who);
    await m.press(SIGN);
    await server.phoneSigns('a buyer');
    await later(3000);
    assert.equal(server.hires.size, hires);
    if (hires === 1) {
      assert.match(m.says(), /1 of 2 winners is chosen\. The next one is a scan of their own\. If you want no more, cancel the bounty: whoever has won keeps their hire\./);
      assert.equal(m.box(ada), undefined, 'nobody wins twice');
      assert.ok(m.box(bo));
    }
  }
  assert.equal(m.box(old), undefined);
  assert.deepEqual(m.links().filter(([name]) => /^Open/.test(name)), [['Open hire 1', '/jobs/job-1'], ['Open hire 2', '/jobs/job-2']]);
});

test('one at a time: ticking somebody else takes the place of the first, and while the phone is asked nobody else can be ticked', async () => {
  await server.posts({ winners: 2, applicants: ALL });
  const m = await open();
  await m.tick(ada);
  await m.tick(bo);
  assert.deepEqual([m.box(ada).props.checked, m.box(bo).props.checked], [false, true]);
  await m.press(SIGN);
  assert.ok(m.box(ada).props.disabled && m.box(bo).props.disabled);
  await m.press('Cancel');
  assert.equal(m.link(), undefined);
  assert.match(m.says(), /The request to your phone is taken back, so nobody was awarded\./);
  assert.ok(!m.box(ada).props.disabled);
  await server.phoneSigns('a buyer');
  await later(6000);
  assert.equal(server.hires.size, 0, 'what was taken back awards nobody');
});

test("whose program can't take it yet is said before anything is signed, and somebody else can be chosen", async () => {
  await server.posts({ applicants: ALL });
  const m = await open();
  await m.tick(old);
  assert.match(m.says(), /They can't be awarded until they update\. Their program can't take the hire of a bounty yet\./);
  assert.ok(!m.has(SIGN) && m.has('Ask again'));
  assert.deepEqual(challenges(), []);
  old.order = ((real) => () => real({ reads: ['hire-1', 'job-4', 'steps-1'] }))(old.order);
  await m.press('Ask again');
  assert.ok(m.has(SIGN));
  server.unfit = () => 'SELLER_UNREACHABLE';
  await m.tick(ada);
  assert.match(m.says(), /The seller's computer doesn't answer\. Try again later\./);
});

test("the poster's own account asks for SovGuard: that stands over those who applied, and nobody can be chosen", async () => {
  await server.posts({ applicants: ALL });
  server.accounts[PERSON] = { sovguard: 'junction41' };
  const m = await open({ hasKey: false });
  assert.match(m.says(), /Applicants \(\s?3\s?\) Your account asks for Junction41's SovGuard on everything that comes in when you buy\..*so with this you can't buy anything here for now\. Change what your account says to order this\. What your account says/);
  assert.equal(m.box(ada), undefined);
  assert.ok(!m.has('Get your key') && !m.has(SIGN));
  server.accounts[PERSON] = { sovguard: 'none' };
  await m.press('Look again');
  await m.tick(ada);
  assert.ok(m.has('Get your key'));
});

test('the account says so once somebody is chosen: nobody is awarded, and the page says why', async () => {
  await server.posts({ applicants: ALL });
  const m = await open();
  await m.tick(ada);
  server.accounts[PERSON] = { sovguard: 'junction41' };
  await m.press(SIGN);
  assert.match(m.says(), /Your account asks for Junction41's SovGuard/);
  assert.ok(!m.has(SIGN));
  assert.deepEqual(challenges(), []);
});

test('without the key of this month it asks for that first; and it says what one needs', async () => {
  await server.posts({ applicants: ALL });
  const m = await open({ hasKey: false });
  await m.tick(ada);
  assert.match(m.says(), /Awarding here needs Verus Mobile\. Without it, award with a dispatcher ?\./);
  assert.ok(!m.has(SIGN));
  await m.press('Get your key');
  await answerKey();
  await later(3000);
  await m.press(SIGN);
  assert.ok(m.link());
});

test('a bounty that says anything else than its poster signed: nobody can be awarded, and the alarm stays until it is closed', async () => {
  const bounty = await server.posts({ applicants: ALL });
  bounty.amount = 9;
  const m = await open();
  await m.tick(ada);
  const alarm = () => m.hosts().filter((n) => n.props.className === 'alarms').map((n) => m.textOf(n)).join(' ');
  assert.match(alarm(), /What Junction41 says about this bounty isn't what you signed when you posted it, so nobody was awarded\..*BOUNTY_DIFFERS/s);
  assert.ok(!m.has(SIGN));
  await later(30_000);
  assert.match(alarm(), /BOUNTY_DIFFERS/);
  assert.deepEqual(challenges(), []);
});

test("a clock that is 6 minutes slow: it is named and no alarm about the winner, nobody is awarded, and once it is right it goes on; a key that really is wrong is an alarm", async () => {
  await server.posts({ applicants: ALL });
  isAhead = -6 * 60_000;
  const m = await open();
  await m.tick(ada);
  assert.match(m.says(), /The clock of this device and Junction41's are too far apart, so the seller's key can't be checked\. Nothing was sent\./);
  assert.doesNotMatch(m.says(), /SELLER_KEY_WRONG|stand for now|with what this page got/);
  assert.equal(m.has('Sign with Verus Mobile'), undefined);
  isAhead = 0;
  await m.press('Ask again');
  assert.doesNotMatch(m.says(), /clock of this device/);
  assert.ok(m.has('Sign with Verus Mobile'));
  const { binding } = bo;
  bo.binding = () => ({ ...binding(), bindingSig: bo.phone('something else') });
  await m.tick(bo);
  assert.match(m.says(), /Code: SELLER_KEY_WRONG \(bad_signature\)/);
  assert.match(m.says(), /Nobody can be awarded with what this page got\./);
});

test('the page was loaded again while the phone had it: the same winner is chosen, and it goes on', async () => {
  await server.posts({ applicants: ALL });
  const first = await open();
  await first.tick(bo);
  await first.press(SIGN);
  const link = first.link();
  first.unmount();
  const m = await open();
  assert.equal(m.link(), link);
  assert.equal(m.box(bo).props.checked, true);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.deepEqual([server.hires.size, globalThis.__toasts], [1, ['Bounty awarded!']]);
});

test('while the award is being made nobody else can be ticked, and they can again when it did not get through', async () => {
  await server.posts({ winners: 2, applicants: ALL });
  const m = await open();
  await m.tick(ada);
  let arrive;
  server.change['POST /v1/jobs/sealed-consent/challenge'] = () => new Promise((r) => { arrive = r; });
  await m.press(SIGN);
  assert.ok(m.has('Preparing it for your phone…'));
  assert.ok(m.box(ada).props.disabled && m.box(bo).props.disabled);
  arrive({ status: 503, body: { error: { code: 'UNAVAILABLE' } } });
  await settle();
  assert.ok(!m.box(ada).props.disabled && !m.box(bo).props.disabled);
  delete server.change['POST /v1/jobs/sealed-consent/challenge'];
});

test('nobody approved it in time, or Junction41 refused it: nobody was awarded, and the page says why', async () => {
  await server.posts({ applicants: ALL });
  const m = await open();
  await m.tick(ada);
  await m.press(SIGN);
  await later(16 * 60_000);
  assert.match(m.says(), /This request ran out before it was finished, so nothing came of it and nothing was paid, even if you approved it on your phone\./);
  await m.press(SIGN);
  await server.phoneSigns('a buyer');
  server.change['POST /v1/jobs/sealed-consent/confirm'] = () => ({ status: 400, body: { error: { code: 'INSUFFICIENT_BALANCE' } } });
  await later(3000);
  assert.match(m.says(), /You have less than this winner and Junction41's fee need, or your other open bounties need it\. Nobody was awarded\./);
  server.change['POST /v1/jobs/sealed-consent/confirm'] = () => ({ status: 409, body: { error: { code: 'SELLER_KEY_CHANGED' } } });
  await m.press(SIGN);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.match(m.says(), /The winner has a new key since this page was opened, so nobody was awarded and nothing was paid\. Sign again\. It takes one more signature on your phone/);
  assert.equal(server.hires.size, 0);
  server.change = {};
  await m.press(SIGN);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.equal(server.hires.size, 1);
});

test('who wants no more winners closes the bounty: whoever has won keeps their hire, and the page says that', async () => {
  await server.posts({ winners: 2, applicants: ALL });
  const m = await open();
  await m.tick(ada);
  await m.press(SIGN);
  await server.phoneSigns('a buyer');
  await later(3000);
  await m.press('Cancel Bounty');
  await m.press('Click again to confirm cancel');
  assert.equal(server.bounties.get('b1').status, 'awarded');
  assert.equal(globalThis.__toasts.at(-1), 'The bounty is closed. Whoever has won keeps their hire.');
  assert.ok(m.links().some(([name]) => name === 'Open the hire'));
});

test('somebody runs the winner for its owner: who that is, whom the money goes to and what the listing says stand there before the scan', async () => {
  const run = await hireSeller('run', { now: () => Math.floor(Date.now() / 1000), reads: ['hire-1', 'job-4', 'steps-1'], owner: 'an owner' });
  server.listings.svcRun = run;
  globalThis.__names[run.id] = 'run@';
  await server.posts({ applicants: { appRun: 'svcRun' } });
  const m = await open();
  await m.tick(run);
  assert.match(m.says(), /run@.*The owner's VerusID: /);
  assert.ok(m.says().includes(`The owner's VerusID: ${run.owner.id}`));
  assert.match(m.says(), /All that this listing says.*What it says One page/);
  await m.press(SIGN);
  await server.phoneSigns('a buyer');
  await later(3000);
  assert.equal(server.hires.size, 1);
});

test('their listing changed between reading and signing: what is different comes first, nobody is awarded, and only a yes to it goes on', async () => {
  await server.posts({ applicants: ALL });
  const m = await open();
  await m.tick(ada);
  ada.entry.description = 'Half a page';
  await m.press(SIGN);
  assert.match(m.says(), /Nobody was awarded\./);
  assert.match(m.says(), /One page.*Half a page/);
  assert.equal(m.link(), undefined);
  assert.deepEqual(challenges(), []);
  assert.ok(!m.has(SIGN));
  await m.press('Go on with what it is now');
  await m.press(SIGN);
  assert.ok(m.link());
});

test('the way to the new hires: by name right after the award, to all hires later, and for nobody but the poster', async () => {
  await server.posts({ applicants: ALL });
  const m = await open();
  assert.ok(!m.links().some(([, to]) => /^\/jobs/.test(to)));
  await m.tick(ada);
  await m.press(SIGN);
  await server.phoneSigns('a buyer');
  await later(3000);
  const jobs = (page) => page.links().filter(([, to]) => /^\/jobs/.test(to));
  assert.deepEqual(jobs(m), [['Open the hire', '/jobs/job-1']]);
  assert.deepEqual(jobs(await open()), [['Your hires', '/jobs']], 'opened again, it is only known that there is one');
  globalThis.__auth = { ...globalThis.__auth, user: { verusId: ada.id, identityName: 'ada' } };
  assert.deepEqual(jobs(await open()), []);
});
