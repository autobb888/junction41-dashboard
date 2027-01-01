// The award of a bounty: one scan for each winner, and each is a sealed hire at once. What a winner is hired for and paid stands in the line that the poster
// signed. Whatever Junction41 says beside it is held against that.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hireSeller, sellerKit } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { idOf, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
let now, server, ada, bo, old, idb, locks;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  now = Date.parse('2026-12-28T12:00:00Z');
  const how = { now: () => Math.floor(now / 1000) };
  const reads = ['hire-1', 'job-4', 'steps-1'];
  [ada, bo, old] = [await hireSeller('ada', { ...how, reads }), await hireSeller('bo', { ...how, reads, price: 5 }), await hireSeller('old', how)];
  server = hireServer({ person: PERSON, now: () => now, listings: { svcAda: ada, svcBo: bo, svcOld: old } });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks] = [tinyIdb(), tinyLocks()];
  await server.posts({ winners: 2, applicants: { appAda: 'svcAda', appBo: 'svcBo', appOld: 'svcOld' } });
});
afterEach(() => { globalThis.fetch = realFetch; });

async function tab() {
  const one = await hireTab({ idb, locks, now: () => now });
  if ((await one.ask('key', {})).is === 'here') return one;
  await one.ask('askKey', {});
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  await one.ask('key', {});
  return one;
}
const ADA = { bountyId: 'b1', applicantId: 'appAda' };
const BO = { bountyId: 'b1', applicantId: 'appBo' };
const award = async (one, which) => one.ask('award', { ...which, seen: await one.ask('winner', which) });
const code = (expected, field) => (e) => { assert.deepEqual([e.code, e.field], [expected, field]); return true; };
const challenges = () => server.asked.filter((a) => a.path.endsWith('/challenge')).map((a) => JSON.parse(a.body));

test('one scan is one hire, with the words and the price of the bounty, and the winner alone opens it; the next winner is a scan of their own', async () => {
  const one = await tab();
  const shown = await one.ask('winner', ADA);
  assert.deepEqual([shown.amount, shown.fee, shown.currency, shown.payTo, shown.facts.seller], ['5', '0.25', 'VRSCTEST', ada.id, ada.id], 'the listing asks for 3.5, the bounty pays 5');
  const asked = await award(one, ADA);
  assert.deepEqual([asked.is, asked.applicantId], ['asked', 'appAda']);
  const [{ action, bountyId, applicantId, v, line }] = challenges();
  assert.deepEqual([action, bountyId, applicantId, v], ['award', 'b1', 'appAda', 2]);
  assert.match(line, /^J41-JOB\|v:4\|.*\|Amt:5 VRSCTEST\|/);
  assert.equal(server.hires.size, 0);
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref: asked.ref }), { is: 'placed', jobId: 'job-1' });
  assert.equal(server.bounties.get('b1').status, 'open');
  assert.equal(await ada.takes(server.hires.get('job-1')), '[Bounty] A tide table\n\nFor one year.');

  const next = await award(one, BO);
  assert.notEqual(next.deeplink, asked.deeplink);
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref: next.ref }), { is: 'placed', jobId: 'job-2' });
  assert.equal(server.bounties.get('b1').status, 'awarded');
  await bo.takes(server.hires.get('job-2'));

  const { order, agreed } = await one.ask('hire', { jobId: 'job-1', after: 0 });
  assert.deepEqual([order, agreed], ['[Bounty] A tide table\n\nFor one year.', { payTo: ada.id, amount: '5', fee: '0.25', currency: 'VRSCTEST' }]);
});

test("whose program can't read the hire of a bounty is named before anybody scans, and so is whoever Junction41 refuses", async () => {
  const one = await tab();
  await assert.rejects(one.ask('winner', { bountyId: 'b1', applicantId: 'appOld' }), code('FORM_NOT_READ'));
  server.unfit = () => 'SELLER_UNREACHABLE';
  await assert.rejects(one.ask('winner', ADA), code('SELLER_UNREACHABLE'));
  // A server that doesn't say it: the listing itself does.
  server.unfit = null;
  server.change['GET /v1/bounties/b1/orders'] = () => ({ body: { data: { line: '', winners: [], refused: [] } } });
  await assert.rejects(one.ask('winner', { bountyId: 'b1', applicantId: 'appOld' }), code('SELLER_NO_BOUNTY'));
  // Somebody who applied with a computer: no update of any program helps, and an award is for work alone.
  server.listings.svcOld = await hireSeller('old', { now: () => Math.floor(now / 1000), kind: 'computer' });
  await assert.rejects(one.ask('winner', { bountyId: 'b1', applicantId: 'appOld' }), code('LISTING_KIND_NOT_BOUNTY'));
  assert.deepEqual(challenges(), []);
});

test('a bounty that says anything else than its poster signed makes no request: price, words, winners, and who posted it', async () => {
  const one = await tab();
  const seen = await one.ask('winner', ADA);
  const bounty = server.bounties.get('b1');
  for (const lie of [{ amount: 9 }, { title: 'Two tide tables' }, { description: 'For ten years.' }, { max_claimants: 9 }, { currency: 'VRSC' }]) {
    server.bounties.set('b1', { ...bounty, ...lie });
    await assert.rejects(one.ask('winner', ADA), code('BOUNTY_DIFFERS'), JSON.stringify(lie));
    await assert.rejects(one.ask('award', { ...ADA, seen }), code('BOUNTY_DIFFERS'), JSON.stringify(lie));
  }
  server.person = idOf('somebody else');
  await server.posts({ applicants: { appAda: 'svcAda' } });
  server.person = PERSON;
  await assert.rejects(one.ask('winner', ADA), code('BOUNTY_DIFFERS'));
  assert.deepEqual(challenges(), []);
});

test('an award can allow no helpers, so nothing is said of them, though the winner offers some in the listing', async () => {
  server.listings.svcAda = await hireSeller('ada', { now: () => Math.floor(now / 1000), helpers: { perHire: '3', perDay: '10' } });
  const one = await tab();
  assert.equal((await one.ask('winner', ADA)).helpers, null);
  await award(one, ADA);
  assert.match(challenges().at(-1).line, /\|Helpers:no\|/);
});

test('the poster\'s own account asks for SovGuard: nobody is awarded here, and no phone is asked', async () => {
  const one = await tab();
  const seen = await one.ask('winner', ADA);
  server.accounts[PERSON] = { sovguard: 'junction41' };
  await assert.rejects(one.ask('winner', ADA), code('ACCOUNT_ASKS_FOR_SOVGUARD'));
  await assert.rejects(one.ask('award', { ...ADA, seen }), code('ACCOUNT_ASKS_FOR_SOVGUARD'));
  assert.deepEqual(challenges(), []);
  server.unfit = () => 'SELLER_LISTING';
  await assert.rejects(one.ask('winner', ADA), code('ACCOUNT_ASKS_FOR_SOVGUARD'), 'before anything about a winner: no other one would help');
});

test('another bounty of the same person in its place is not what they said yes to', async () => {
  const one = await tab();
  const seen = await one.ask('winner', ADA);
  await server.posts({ amount: 50, applicants: { appAda: 'svcAda' } });
  const is = await one.ask('award', { ...ADA, seen });
  assert.deepEqual([is.is, is.amount], ['changed', '50']);
  assert.deepEqual(challenges(), []);
});

test("one that was posted without a signed line, or with more words than a hire takes, can't be awarded, and says so at once", async () => {
  const one = await tab();
  server.change['GET /v1/bounties/b1/orders'] = () => ({ status: 409, body: { error: { code: 'BOUNTY_HAS_NO_LINE' } } });
  await assert.rejects(one.ask('winner', ADA), code('BOUNTY_HAS_NO_LINE'));
  server.change = {};
  const room = 2000 - '[Bounty] A tide table\n\n'.length;
  await server.posts({ description: 'x'.repeat(room), applicants: { appAda: 'svcAda' } });
  assert.equal((await award(one, ADA)).is, 'asked');
  await server.posts({ description: 'x'.repeat(room + 1), applicants: { appAda: 'svcAda' } });
  await assert.rejects(one.ask('winner', ADA), code('BOUNTY_TOO_LONG'));
});

test('after a reload the page finds whom the phone was asked for, and goes on; the award of one is not the order of a listing', async () => {
  const asked = await award(await tab(), ADA);
  const two = await tab();
  assert.deepEqual(await two.ask('orderOf', { bountyId: 'b1' }), asked);
  assert.deepEqual(await two.ask('orderOf', ADA), asked);
  assert.deepEqual(await two.ask('orderOf', BO), { is: 'none' });
  assert.deepEqual(await two.ask('orderOf', { serviceId: 'svcAda' }), { is: 'none' });
  assert.deepEqual(await two.ask('orderOf', { bountyId: 'b2' }), { is: 'none' }, 'nor is it the award of another bounty');
  await server.phoneSigns('a buyer');
  assert.deepEqual(await two.ask('orderAt', { ref: asked.ref }), { is: 'placed', jobId: 'job-1' });
  assert.equal(server.hires.size, 1);
});

test('refused when the phone had signed it: nobody is hired, and the page gets the code', async () => {
  const one = await tab();
  const asked = await award(one, ADA);
  await server.phoneSigns('a buyer');
  server.change['POST /v1/jobs/sealed-consent/confirm'] = () => ({ status: 409, body: { error: { code: 'ALREADY_SELECTED' } } });
  assert.deepEqual(await one.ask('orderAt', { ref: asked.ref }), { is: 'refused', code: 'ALREADY_SELECTED' });
});

test('a request for another order than this one is not shown', async () => {
  const one = await tab();
  const seen = await one.ask('winner', ADA);
  const { signLink } = await import('../test-utils/phone.js');
  const { phoneLinesOfOrder } = await sellerKit();
  server.change['POST /v1/jobs/sealed-consent/challenge'] = ({ line }) => {
    const about = { sellerName: 'ada@', buyerName: 'a buyer@', warning: null, runBy: null };
    const other = line.replace('Amt:5 ', 'Amt:50 ').replace('Fee:0.25 ', 'Fee:2.5 ');
    return { body: { data: { challengeId: idOf('x'), deeplink: signLink({ requestId: idOf('x'), person: PERSON, texts: [other], lines: phoneLinesOfOrder(other, 'verustest', about) }), about } } };
  };
  await assert.rejects(one.ask('award', { ...ADA, seen }), code('SIGN_REQUEST_WRONG', 'text'));
  assert.deepEqual(await one.ask('orderOf', { bountyId: 'b1' }), { is: 'none' });
});
