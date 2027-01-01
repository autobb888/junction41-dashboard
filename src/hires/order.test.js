import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { hireSeller, sellerKit } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { holds } from '../test-utils/holds.js';
import { idOf, signLink, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const WORDS = 'Translate the marmalade contract into Portuguese.';
let now, server, seller, idb, locks, tabs;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  now = Date.parse('2026-12-28T12:00:00Z');
  seller = await hireSeller('a seller', { now: () => Math.floor(now / 1000) });
  server = hireServer({ person: PERSON, now: () => now, listings: { svc1: seller } });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks, tabs] = [tinyIdb(), tinyLocks(), []];
});
afterEach(() => { globalThis.fetch = realFetch; });

async function tab() {
  const one = await hireTab({ idb, locks, now: () => now });
  tabs.push(one);
  return one;
}
async function withKey() {
  const one = await tab();
  await one.ask('askKey');
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  assert.equal((await one.ask('key')).is, 'here');
  return one;
}
const LISTING = { serviceId: 'svc1', get seller() { return seller.id; } };
const DRAFT = { text: WORDS, day: '2027-01-02', time: '18:00' };
const DEADLINE = Date.parse('2027-01-02T18:00:00Z') / 1000;
async function order(one, more = {}) {
  const seen = await one.ask('seller', { ...LISTING });
  return one.ask('order', { ...LISTING, draft: DRAFT, deadline: DEADLINE, seen, ...more });
}
const code = (expected, field) => (e) => { assert.deepEqual([e.code, e.field], [expected, field]); return true; };
const posts = (path) => server.asked.filter((a) => a.method === 'POST' && a.path.startsWith(path));

test('an order is sealed for the seller, signed by the phone and placed; only the seller can open its words', async () => {
  const one = await withKey();
  const seen = await one.ask('seller', { ...LISTING });
  assert.deepEqual([seen.amount, seen.fee, seen.currency, seen.payTo, seen.owner], ['3.5', '0.175', 'VRSCTEST', seller.id, null]);
  const asked = await one.ask('order', { ...LISTING, draft: DRAFT, deadline: DEADLINE, seen });
  assert.equal(asked.is, 'asked');
  assert.deepEqual(asked.lines, [
    `You hire: a seller.VRSCTEST@ (${seller.id.slice(0, 10)}…)`, 'Listing: Translation', 'Price: 3.5 VRSCTEST, plus 0.175 VRSCTEST fee', 'Deadline: 2027-01-02 18:00 UTC',
    "Your message is encrypted. Junction41 can't read it. Check it on the page before you sign.", `You sign as: a buyer.VRSCTEST@ (${PERSON.slice(0, 10)}…)`,
  ]);
  const [{ body, headers }] = posts('/v1/jobs/sealed-consent/challenge');
  assert.deepEqual([JSON.parse(body).action, JSON.parse(body).v, headers['X-J41-Reads']], ['order', 2, 'hire-1 steps-1 job-4']);
  assert.match(JSON.parse(body).line, /\|SG-ToBuyer:-\|SG-ToSeller:-\|/);
  assert.match(JSON.parse(body).line, new RegExp(`\\|Deadline:${DEADLINE}\\|`));

  assert.equal((await one.ask('orderAt', { ref: asked.ref })).is, 'asked');
  assert.equal(server.hires.size, 0);
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref: asked.ref }), { is: 'placed', jobId: 'job-1' });
  const hire = server.hires.get('job-1');
  assert.equal(hire.ref, asked.ref);
  assert.equal(posts('/v1/jobs/sealed-consent/confirm')[0].headers['X-J41-Reads'], 'hire-1 steps-1 job-4');
  assert.equal(await seller.takes(hire), WORDS);
});

test('the words are in nothing that goes out or is kept, but for the page that asked for them', async () => {
  const one = await withKey();
  const asked = await order(one);
  const kept = await (await tab()).ask('lock', { draft: DRAFT });
  await server.phoneSigns('a buyer');
  const during = structuredClone(idb.all());
  await one.ask('orderAt', { ref: asked.ref });
  for (const [where, all] of Object.entries({ requests: server.asked, during, after: idb.all(), draft: kept })) assert.ok(!holds(all, 'marmalade'), where);
  for (const all of [{ a: new TextEncoder().encode(WORDS) }, [{ body: `{"x":"${btoa(`..${WORDS}`)}"}` }], WORDS]) assert.ok(holds(all, 'marmalade'), 'the search finds it');
  assert.ok(Object.keys(during).some((name) => name.startsWith('order/')), 'and there was an order to search');
});

test('another tab, or the page that was loaded again, goes on with the same order and has its words', async () => {
  const one = await withKey();
  const asked = await order(one);
  const two = await tab();
  const { is, ref, deeplink, lines, draft } = await two.ask('orderOf', { serviceId: 'svc1' });
  assert.deepEqual({ is, ref, deeplink, lines, draft }, { is: 'asked', ref: asked.ref, deeplink: asked.deeplink, lines: asked.lines, draft: DRAFT });
  assert.deepEqual(await two.ask('orderOf', { serviceId: 'svc2' }), { is: 'none' });
  await server.phoneSigns('a buyer');
  const both = await Promise.all([one, two].map((t) => t.ask('orderAt', { ref: asked.ref })));
  assert.deepEqual(both, [{ is: 'placed', jobId: 'job-1' }, { is: 'placed', jobId: 'job-1' }]);
  assert.equal(posts('/v1/jobs/sealed-consent/confirm').length, 1, 'one of them confirms');
  assert.deepEqual(await (await tab()).ask('orderOf', { serviceId: 'svc1' }), { is: 'none' });
  assert.deepEqual(await (await tab()).ask('orderAt', { ref: asked.ref }), { is: 'placed', jobId: 'job-1' }, 'a tab that slept learns it too');
});

test('two orders of one listing are two hires', async () => {
  const one = await withKey();
  const a = await order(one);
  const b = await order(await tab(), { draft: { text: 'Another one' } });
  assert.notEqual(a.ref, b.ref);
  now += 1000;
  const c = await order(one);
  assert.equal((await one.ask('orderOf', { serviceId: 'svc1' })).ref, c.ref, 'the last one is shown');
  await server.phoneSigns('a buyer', [...server.orders.keys()][0]);
  await server.phoneSigns('a buyer', [...server.orders.keys()][1]);
  assert.deepEqual([(await one.ask('orderAt', { ref: a.ref })).jobId, (await one.ask('orderAt', { ref: b.ref })).jobId], ['job-1', 'job-2']);
});

test('nobody approved it in time: nothing is ordered, and it is gone', async () => {
  const one = await withKey();
  const { ref } = await order(one);
  now += 10 * 60_000;
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'ended', isSure: true });
  assert.deepEqual(await one.ask('orderOf', { serviceId: 'svc1' }), { is: 'none' });
  assert.deepEqual(await (await tab()).ask('orderAt', { ref }), { is: 'ended', isSure: true }, 'another tab that looked at it hears the same');
  assert.equal(server.hires.size, 0);
});

test('approved, but no page was there to finish it: it ran out, and that is certain; a request that is only not there any more is not', async () => {
  const one = await withKey();
  const { ref } = await order(one);
  await server.phoneSigns('a buyer');
  now += 10 * 60_000;
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'ended', isSure: true });
  assert.equal(server.hires.size, 0);

  const { ref: slept } = await order(one);
  now += 5 * 3_600_000; // the tab was away
  const found = await one.ask('orderOf', { serviceId: 'svc1' });
  assert.deepEqual([found.ref, found.draft], [slept, DRAFT], 'a page that is opened now finds it, so that it can say what became of it');
  assert.deepEqual(await one.ask('orderAt', { ref: slept }), { is: 'ended', isSure: true });
  assert.deepEqual(await one.ask('orderOf', { serviceId: 'svc1' }), { is: 'none' }, 'and that is said once');

  const { ref: other } = await order(one);
  server.change['GET /v1/jobs/sealed-consent/status'] = () => ({ status: 404, body: { error: { code: 'CHALLENGE_NOT_FOUND' } } });
  for (const look of [1, 2]) assert.deepEqual(await one.ask('orderAt', { ref: other }), { is: 'ended' }, `look ${look}`);
  assert.deepEqual(await one.ask('orderAt', { ref: 'never' }), { is: 'ended' });
});

test('an order that the person takes back is never confirmed, also when the phone approves it afterwards', async () => {
  const one = await withKey();
  const { ref } = await order(one);
  assert.deepEqual(await one.ask('dropOrder', { ref }), { is: 'dropped' });
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'dropped' }, 'another tab learns it too');
  assert.deepEqual(await one.ask('orderOf', { serviceId: 'svc1' }), { is: 'none' });
  assert.equal(posts('/v1/jobs/sealed-consent/confirm').length, 0);
});

test('taken back while this tab looks how it stands: it isn\'t confirmed', async () => {
  const [one, two] = [await withKey(), await tab()];
  const { ref } = await order(one);
  server.change['GET /v1/jobs/sealed-consent/status'] = async () => { await two.ask('dropOrder', { ref }); return { body: { data: { status: 'awaiting_confirm', action: 'order' } } }; };
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'dropped' });
  assert.equal(posts('/v1/jobs/sealed-consent/confirm').length, 0);
});

test('taken back while the hire was being made: the person learns that it is there', async () => {
  const one = await withKey();
  const { ref } = await order(one);
  await server.phoneSigns('a buyer');
  const [at, back] = await Promise.all([one.ask('orderAt', { ref }), (async () => { while (posts('/v1/jobs/sealed-consent/confirm').length === 0) await new Promise((r) => { setTimeout(r, 0); }); return one.ask('dropOrder', { ref }); })()]);
  assert.deepEqual([at, back], [{ is: 'placed', jobId: 'job-1' }, { is: 'placed', jobId: 'job-1' }]);
});

test('the server doesn\'t answer, or is busy: the order stands, and the next look goes on', async () => {
  const one = await withKey();
  const { ref, deeplink } = await order(one);
  server.change['GET /v1/jobs/sealed-consent/status'] = () => { throw new TypeError('network'); };
  let at = await one.ask('orderAt', { ref });
  assert.deepEqual([at.is, at.outage, at.deeplink], ['asked', 'UNREACHABLE', deeplink]);
  server.change = {};
  await server.phoneSigns('a buyer');
  for (const [status, said] of [[503, 'VERIFICATION_UNAVAILABLE'], [429, 'RATE_LIMITED'], [500, 'INTERNAL_ERROR']]) {
    server.change['POST /v1/jobs/sealed-consent/confirm'] = () => ({ status, body: { error: { code: said } } });
    at = await one.ask('orderAt', { ref });
    assert.deepEqual([at.is, at.outage], ['asked', said]);
  }
  server.change = {};
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'placed', jobId: 'job-1' });
});

test('the phone has answered and Junction41 still checks it: the page can say so, and nothing is confirmed', async () => {
  const one = await withKey();
  const { ref, deeplink } = await order(one);
  assert.equal('isAnswered' in await one.ask('orderAt', { ref }), false);
  const [at] = [...server.orders.values()];
  at.phoneAnswered = true;
  const waits = await one.ask('orderAt', { ref });
  assert.deepEqual([waits.is, waits.isAnswered, waits.deeplink], ['asked', true, deeplink]);
  assert.equal(posts('/v1/jobs/sealed-consent/confirm').length, 0);
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'placed', jobId: 'job-1' });
});

test('an answer that waited didn\'t count: the page can say why, and the request goes on; one that ran out by then says it too', async () => {
  const one = await withKey();
  const { ref, deeplink } = await order(one);
  const [at] = [...server.orders.values()];
  at.answerRefused = 'INVALID_SIGNATURE';
  const is = await one.ask('orderAt', { ref });
  assert.deepEqual([is.is, is.isAnswered, is.answerRefused, is.deeplink], ['asked', undefined, 'INVALID_SIGNATURE', deeplink]);
  at.status = 'expired';
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'ended', isSure: true, answerRefused: 'INVALID_SIGNATURE' });
});

test('the answer to the confirm got lost: the hire is found, and not made twice', async () => {
  const one = await withKey();
  const { ref } = await order(one);
  await server.phoneSigns('a buyer');
  const { fetch } = server;
  server.fetch = async (url, how) => { const res = await fetch(url, how); if (String(url).includes('/confirm/')) throw new TypeError('network'); return res; };
  assert.equal((await one.ask('orderAt', { ref })).outage, 'UNREACHABLE');
  server.fetch = fetch;
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'placed', jobId: 'job-1' });
  assert.equal(server.hires.size, 1);
});

test('taken back when the answer to the confirm got lost: the hire may be there, so nobody says that nothing was ordered', async () => {
  const one = await withKey();
  const { ref } = await order(one);
  await server.phoneSigns('a buyer');
  const { fetch } = server;
  server.fetch = async (url, how) => { const res = await fetch(url, how); if (String(url).includes('/confirm/')) throw new TypeError('network'); return res; };
  assert.equal((await one.ask('orderAt', { ref })).outage, 'UNREACHABLE');
  assert.deepEqual(await one.ask('dropOrder', { ref }), { is: 'ended' });
  assert.equal(server.hires.size, 1);
});

test('refused at the end, by the confirm or in between: the page gets the code, and the order is gone', async () => {
  const one = await withKey();
  for (const how of ['confirm', 'status']) {
    const { ref } = await order(one);
    await server.phoneSigns('a buyer');
    server.change[how === 'confirm' ? 'POST /v1/jobs/sealed-consent/confirm' : 'GET /v1/jobs/sealed-consent/status'] = () => (how === 'confirm'
      ? { status: 409, body: { error: { code: 'OFFER_CHANGED' } } } : { body: { data: { status: 'refused', code: 'OFFER_CHANGED' } } });
    assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'refused', code: 'OFFER_CHANGED' });
    server.change = {};
    assert.deepEqual(await one.ask('orderOf', { serviceId: 'svc1' }), { is: 'none' });
    assert.deepEqual(await (await tab()).ask('orderAt', { ref }), { is: 'refused', code: 'OFFER_CHANGED' }, 'another tab hears why too');
  }
});

test('the seller has a new key by then: the next press reads it, with the same words and the same price, and their program opens that order', async () => {
  const one = await withKey();
  const seen = await one.ask('seller', { ...LISTING });
  const again = () => one.ask('order', { ...LISTING, draft: DRAFT, deadline: DEADLINE, seen });
  const changed = () => ({ status: 409, body: { error: { code: 'SELLER_KEY_CHANGED' } } });
  server.change['POST /v1/jobs/sealed-consent/challenge'] = changed;
  await assert.rejects(again(), code('SELLER_KEY_CHANGED'));
  assert.deepEqual(await one.ask('orderOf', { serviceId: 'svc1' }), { is: 'none' });
  server.change = { 'POST /v1/jobs/sealed-consent/confirm': changed };
  const { ref } = await again();
  await seller.newKey();
  await server.phoneSigns('a buyer');
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'refused', code: 'SELLER_KEY_CHANGED' });
  server.change = {};
  const next = await again();
  assert.equal(next.is, 'asked');
  await server.phoneSigns('a buyer');
  const { jobId } = await one.ask('orderAt', { ref: next.ref });
  assert.equal(await seller.takes(server.hires.get(jobId)), WORDS);
});

test('a hire that isn\'t the signed order is no hire of this person: an alarm', async () => {
  const one = await withKey();
  const { ref } = await order(one);
  await server.phoneSigns('a buyer');
  server.change['POST /v1/jobs/sealed-consent/confirm'] = () => ({ body: { data: { action: 'order', jobId: 'job-9', updated: true, result: { data: { id: 'job-9', jobHash: 'ab'.repeat(32) } } } } });
  await assert.rejects(one.ask('orderAt', { ref }), code('HIRE_VIEW_DIFFERS', 'the order'));
  assert.deepEqual(await one.ask('orderAt', { ref }), { is: 'ended' }, 'said once, and it never becomes a hire here');
});

test('no phone is asked for anything but this very order', async () => {
  const one = await withKey();
  const real = (body, { texts = [body.line], person = PERSON, ...how } = {}) => ({ body: { data: { challengeId: idOf('x'), deeplink: signLink({ requestId: idOf('x'), person, texts, ...how }), expiresAt: new Date(now + 600_000).toISOString(), about: { sellerName: null, buyerName: null, runBy: null, warning: null } } } });
  const wrong = {
    text: (body) => real(body, { texts: [body.line.replace('Amt:3.5', 'Amt:9.5')] }),
    'text ': (body) => real(body, { texts: [body.line, 'and this'] }),
    request: () => ({ body: { data: { id: 'job-1', existing: true } } }),
    person: (body) => real(body, { person: idOf('somebody else') }),
    signer: (body) => real(body, { signer: idOf('another platform') }),
    lines: (body) => real(body, { lines: ['J41-JOB|v:3|'] }),
  };
  for (const [field, answer] of Object.entries(wrong)) {
    server.change['POST /v1/jobs/sealed-consent/challenge'] = answer;
    await assert.rejects(order(one), code('SIGN_REQUEST_WRONG', field.trim()), field);
  }
  assert.deepEqual(await one.ask('orderOf', { serviceId: 'svc1' }), { is: 'none' });
  assert.ok(one.said.every((said) => !said.ref), 'and no such link went out');
});

test('the listing isn\'t what the person saw: nothing is sealed or asked, and they see what it is now', async () => {
  const one = await withKey();
  const seen = await one.ask('seller', { ...LISTING });
  seller.entry.pricing[0].price = 7;
  const changed = await one.ask('order', { ...LISTING, draft: DRAFT, deadline: null, seen });
  assert.deepEqual([changed.is, changed.amount, JSON.parse(changed.facts.value).pricing[0].price], ['changed', '7', 7]);
  assert.equal(posts('/v1/jobs/sealed-consent').length, 0);
  assert.equal((await one.ask('order', { ...LISTING, draft: DRAFT, deadline: null, seen: changed })).is, 'asked');
});

test('money for somebody else than the person saw is a change too', async () => {
  const one = await withKey();
  const seen = await one.ask('seller', { ...LISTING });
  seller.keys.primaryAddresses = [seller.address];
  seller.order = ((real) => (part) => real({ payTo: seller.address, ...part }))(seller.order);
  assert.equal((await one.ask('order', { ...LISTING, draft: DRAFT, seen })).is, 'changed');
});

test('a seller whose key or address isn\'t right is refused before anybody orders', async () => {
  const one = await withKey();
  const real = { ...seller };
  const cases = {
    SELLER_NOT_YET: () => { seller.binding = () => null; },
    'SELLER_NOT_NOW expired': () => { seller.binding = () => real.binding({ exp: Math.floor(now / 1000) - 1 }); },
    'SELLER_KEY_WRONG bad_signature': () => { seller.binding = () => ({ ...real.binding(), bindingSig: real.phone('something else') }); },
    'SELLER_NOT_YET ': () => { seller.binding = () => real.binding({ caps: 'seal-v2' }); },
    PAY_NOBODY: () => { seller.order = () => real.order({ payTo: idOf('a thief') }); },
    SELLER_LISTING: () => { seller.order = () => real.order({ form: 'none', termsHash: null, value: null }); },
    ORDER_FACTS_WRONG: () => { seller.order = () => real.order({ value: '{"name":"Translation"}' }); },
    SELLER_REVOKED: () => { server.change[`GET /v1/identity/${seller.id}/keys`] = () => ({ status: 410, body: { error: { code: 'IDENTITY_REVOKED' } } }); },
    LISTING_GONE: () => { server.change['GET /v1/services/svc1/order'] = () => ({ status: 404, body: { error: { code: 'NOT_FOUND' } } }); },
  };
  for (const [name, spoil] of Object.entries(cases)) {
    spoil();
    const [expected, field] = name.trim().split(' ');
    await assert.rejects(one.ask('seller', { ...LISTING }), code(expected, field), name);
    Object.assign(seller, real);
    server.change = {};
  }
});

test('an older key of the seller than this browser has seen isn\'t taken', async () => {
  const one = await withKey();
  await one.ask('seller', { ...LISTING });
  const real = seller.binding;
  seller.binding = () => real({ epoch: 4 });
  await assert.rejects((await tab()).ask('seller', { ...LISTING }), code('SELLER_KEY_WRONG', 'epoch_rollback'));
});

test('the buyer\'s own account asks for SovGuard, or its word can\'t be read: nothing is signed here, before the order and also when it changed since', async () => {
  const one = await withKey();
  const seen = await one.ask('seller', { ...LISTING });
  for (const [sovguard, expected] of [['junction41', 'ACCOUNT_ASKS_FOR_SOVGUARD'], ['unreadable', 'ACCOUNT_SOVGUARD_UNREADABLE']]) {
    server.accounts[PERSON] = { id: PERSON, sovguard };
    await assert.rejects(one.ask('seller', { ...LISTING }), code(expected));
    await assert.rejects(one.ask('order', { ...LISTING, draft: DRAFT, deadline: DEADLINE, seen }), code(expected));
  }
  assert.deepEqual(posts('/v1/jobs/sealed-consent/challenge'), []);
  server.change[`GET /v1/accounts/${PERSON}`] = () => ({ status: 503, body: { error: { code: 'BUSY', message: 'later' } } });
  await assert.rejects(one.ask('seller', { ...LISTING }), code('BUSY'), 'nobody guesses what it says');
  server.change = {};
  server.accounts[PERSON] = { id: PERSON, sovguard: 'none' };
  assert.equal((await one.ask('order', { ...LISTING, draft: DRAFT, deadline: DEADLINE, seen })).is, 'asked');
});

test('the account is asked also where Junction41 names no such feature: it refuses the order by that word in any case', async () => {
  server.features = ['brands.v1'];
  const one = await withKey();
  const seen = await one.ask('seller', { ...LISTING }); // an account that says nothing is a 404
  server.accounts[PERSON] = { id: PERSON, sovguard: 'junction41' };
  await assert.rejects(one.ask('seller', { ...LISTING }), code('ACCOUNT_ASKS_FOR_SOVGUARD'));
  await assert.rejects(one.ask('order', { ...LISTING, draft: DRAFT, deadline: DEADLINE, seen }), code('ACCOUNT_ASKS_FOR_SOVGUARD'));
});

test('an owner whom somebody runs the sovagent for is named, and is paid', async () => {
  seller = await hireSeller('a hosted one', { now: () => Math.floor(now / 1000), owner: 'the owner' });
  server.listings.svc1 = seller;
  const seen = await (await withKey()).ask('seller', { ...LISTING });
  assert.deepEqual([seen.payTo, seen.owner], [idOf('the owner'), idOf('the owner')]);
});

test('without the key of this month nothing is ordered', async () => {
  const one = await tab();
  await assert.rejects(order(one), code('NO_KEY'));
  await withKey();
  now = Date.parse('2027-01-01T00:00:10Z');
  await assert.rejects(order(one), code('NO_KEY'));
  assert.equal(posts('/v1/jobs/sealed-consent').length, 0);
});

test('a server from before this order: it is being updated, and there is no other way to order', async () => {
  const one = await withKey();
  server.change['POST /v1/jobs/sealed-consent'] = () => ({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
  await assert.rejects(order(one), code('BEING_UPDATED'));
  assert.deepEqual(posts('/v1/jobs').map((a) => a.path), ['/v1/jobs/sealed-consent/challenge']);
});

test('a draft is locked for this person: it opens after a reload, and not for anybody else or after signing out', async () => {
  const one = await tab();
  const { kept } = await one.ask('lock', { draft: DRAFT });
  assert.equal(typeof kept, 'string');
  assert.deepEqual(await (await tab()).ask('unlock', { kept }), { draft: DRAFT });
  assert.deepEqual(await one.ask('unlock', { kept: 'AAAA' }), { draft: null });
  server.person = idOf('somebody else');
  assert.deepEqual(await (await tab()).ask('unlock', { kept }), { draft: null });
});

const WARNING = [{ kind: 'no_answer', times: 2, last: '2026-12-03', text: '2 buyers complained and got no answer, the last on 3 December', sellerSays: 'I was ill.' }];
const OWNER_WARNING = [{ kind: 'refund_unpaid', times: 1, last: '2026-11-30', text: "As the owner of a seller@: 1 buyer didn't get back the money that was promised, on 30 November", as: 'owner' }];

test('who the seller is, who runs them and what is warned about: the page gets it with the request, and the phone says the same', async () => {
  seller = await hireSeller('a run one', { now: () => Math.floor(now / 1000), owner: 'an owner' });
  server.listings.svc1 = seller;
  server.about = { warning: WARNING, runBy: { host: idOf('harbor'), hostName: 'harbor@', owner: seller.owner.id, ownerName: 'an owner@', says: 'harbor@ runs this sovagent.', warning: null, ownerWarning: OWNER_WARNING } };
  const one = await withKey();
  const asked = await order(one);
  assert.deepEqual(asked.about, { sellerName: 'a run one@', buyerName: 'a buyer@', kind: 'work', ...server.about });
  assert.deepEqual(asked.lines.filter((l) => /^(You hire|Run by|Warning|Paid to)/.test(l)), [
    `You hire: a run one.VRSCTEST@ (${seller.id.slice(0, 10)}…)`, `Run by: harbor.VRSCTEST@ (${idOf('harbor').slice(0, 10)}…). They can read this hire.`,
    `Warning about who you hire: ${WARNING[0].text}`, `Warning about its owner: ${OWNER_WARNING[0].text}`, `Paid to: an owner.VRSCTEST@ (${seller.owner.id.slice(0, 10)}…)`,
  ]);
  const { draft: _, ...later } = await (await tab()).ask('orderOf', { serviceId: 'svc1' });
  assert.deepEqual(later, asked, 'also after the page was loaded again');
});

test('a phone that would say something else about the two than this page: no request is shown', async () => {
  const one = await withKey();
  const real = async (body, about) => {
    const kit = await sellerKit();
    const link = (lines) => signLink({ requestId: idOf('x'), person: PERSON, texts: [body.line], lines });
    return { lines: (more) => kit.phoneLinesOfOrder(body.line, 'verustest', { ...about, ...more }), answer: (lines, said) => ({ body: { data: { challengeId: idOf('x'), deeplink: link(lines), lines, about: said } } }) };
  };
  const about = { sellerName: 'a seller@', buyerName: null, runBy: null, warning: WARNING };
  const lies = {
    'the phone leaves the warning out': ['lines', ({ lines, answer }) => answer(lines({ warning: null }), about)],
    'the page would leave it out': ['lines', ({ lines, answer }) => answer(lines(), { ...about, warning: null })],
    'nobody knows whether there is one': ['warning', ({ lines, answer }) => answer(lines(), { ...about, warning: undefined })],
    'a name of somebody else': ['sellerName', ({ lines, answer }) => answer(lines(), { ...about, sellerName: 'agentplatform@' })],
    'a warning in words of its own': ['warning', ({ lines, answer }) => answer(lines(), { ...about, warning: [{ ...WARNING[0], text: 'All is well' }] })],
    'nothing about them at all': ['about', ({ lines, answer }) => answer(lines(), undefined)],
  };
  for (const [name, [field, make]] of Object.entries(lies)) {
    server.change['POST /v1/jobs/sealed-consent/challenge'] = async (body) => make(await real(body, about));
    await assert.rejects(order(one), code('SIGN_REQUEST_WRONG', field), name);
  }
  assert.deepEqual(await one.ask('orderOf', { serviceId: 'svc1' }), { is: 'none' });
});

const hashOf = (hex) => createHash('sha256').update(Buffer.from(hex, 'hex')).digest('hex');
const SUMS = { perHire: '3', perDay: '10' };
const helping = (more) => hireSeller('a seller', { now: () => Math.floor(now / 1000), helpers: SUMS, ...more });
const YES = { ...DRAFT, helpers: SUMS };
const FIRST_HALF = 'The seller may give parts of your task to other sovagents as helpers, and pays them.';

test('for how much a seller may hire helpers: only where its listing says both sums, costs something, and its program says that it can', async () => {
  const one = await withKey();
  for (const [how, helpers] of [[{}, SUMS], [{ helpers: null }, null], [{ reads: ['hire-1', 'job-4', 'steps-1'] }, null], [{ reads: ['helpers-1', 'hire-1', 'steps-1'] }, null]]) {
    server.listings.svc1 = seller = await helping(how);
    assert.deepEqual((await one.ask('seller', { ...LISTING })).helpers, helpers, JSON.stringify(how));
  }
  seller = await helping();
  delete seller.offer.agent.helpers.perDay;
  seller.listing = ((real) => () => { const { offer } = seller; seller.offer = { ...offer, agent: {} }; const it = real(); seller.offer = offer; const value = Buffer.from(Buffer.from(it.value, 'hex').toString().replace('"agent":{}', '"agent":{"helpers":{"perHire":"3"}}')).toString('hex'); return { ...it, value, termsHash: hashOf(value) }; })(seller.listing);
  server.listings.svc1 = seller;
  assert.equal((await one.ask('seller', { ...LISTING })).helpers, null, 'one of the two sums is missing');
});

test('an order that allows helpers says so in the line that the phone signs, and the phone says it; without the yes the line is the one that it was', async () => {
  server.listings.svc1 = seller = await helping();
  const one = await withKey();
  const yes = await order(one, { draft: YES });
  assert.equal(yes.is, 'asked');
  const [first] = server.orders.values();
  assert.match(first.text, /^J41-JOB\|v:4\|.*\|Data:[^|]*\|Bounty:-\|Ask:-\|Helpers:yes\|Deadline:/);
  assert.equal(yes.lines.filter((line) => line === FIRST_HALF).length, 1);
  await server.phoneSigns('a buyer');
  assert.equal((await one.ask('orderAt', { ref: yes.ref })).is, 'placed');

  const plain = await order(one);
  const last = [...server.orders.values()].at(-1);
  assert.match(last.text, /^J41-JOB\|v:3\|/);
  assert.doesNotMatch(last.text + plain.lines.join(), /helper/i);
});

test('other sums than the ones that the person saw: with their yes nothing is asked, and they see what holds now', async () => {
  server.listings.svc1 = seller = await helping();
  const one = await withKey();
  const seen = await one.ask('seller', { ...LISTING });
  seller.offer.agent.helpers = { perHire: '30', perDay: '100' };
  const other = await order(one, { draft: YES, seen });
  assert.deepEqual([other.is, other.helpers], ['changed', { perHire: '30', perDay: '100' }]);
  seller.offer.agent.helpers = SUMS;
  seller.reads = ['hire-1', 'job-4', 'steps-1'];
  const none = await order(one, { draft: YES, seen });
  assert.deepEqual([none.is, none.helpers, server.orders.size], ['changed', null, 0]);
  assert.equal((await order(one, { seen })).is, 'asked', 'who never allowed any is not held up');
});

test('Junction41 knows already that the seller hires no helpers any more: its code, and nothing is ordered', async () => {
  server.listings.svc1 = seller = await helping();
  const one = await withKey();
  server.change['POST /v1/jobs/sealed-consent/challenge'] = () => ({ status: 400, body: { error: { code: 'HELPERS_NOT_OFFERED', message: 'x' } } });
  await assert.rejects(order(one, { draft: YES }), code('HELPERS_NOT_OFFERED'));
  assert.equal((await one.ask('orderOf', { serviceId: 'svc1' })).is, 'none');
});

test('a Junction41 from before there were helpers refuses the line: that has a code of its own only where some were allowed', async () => {
  server.listings.svc1 = seller = await helping();
  const one = await withKey();
  server.change['POST /v1/jobs/sealed-consent/challenge'] = () => ({ status: 400, body: { error: { code: 'HIRE_LINE_NOT_YET', message: 'x' } } });
  await assert.rejects(order(one, { draft: YES }), code('HELPERS_NOT_YET'));
  for (const helpers of [undefined, null]) await assert.rejects(order(one, { draft: { ...DRAFT, helpers } }), code('HIRE_LINE_NOT_YET'));
});

test('nothing but two sums is a yes to helpers', async () => {
  server.listings.svc1 = seller = await helping();
  const one = await withKey();
  for (const helpers of [false, 0, '']) {
    assert.equal((await order(one, { draft: { ...DRAFT, helpers } })).is, 'asked');
    assert.match([...server.orders.values()].at(-1).text, /^J41-JOB\|v:3\|/, JSON.stringify(helpers));
  }
});

test('a phone that would say nothing of the helpers in the line, or something of helpers that it does not allow: no request is shown', async () => {
  server.listings.svc1 = seller = await helping();
  const one = await withKey();
  const kit = await sellerKit();
  const about = { sellerName: 'a seller@', buyerName: null, runBy: null, warning: null };
  for (const [draft, change] of [[YES, (lines) => lines.filter((line) => line !== FIRST_HALF)], [DRAFT, (lines) => [...lines, FIRST_HALF]]]) {
    server.change['POST /v1/jobs/sealed-consent/challenge'] = (body) => {
      const lines = change(kit.phoneLinesOfOrder(body.line, 'verustest', about));
      return { body: { data: { challengeId: idOf('x'), deeplink: signLink({ requestId: idOf('x'), person: PERSON, texts: [body.line], lines }), lines, about, expiresAt: new Date(now + 600_000).toISOString() } } };
    };
    await assert.rejects(order(one, { draft }), code('SIGN_REQUEST_WRONG', 'lines'));
  }
});
