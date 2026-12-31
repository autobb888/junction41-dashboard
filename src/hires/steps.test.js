import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { hireSeller } from '../test-utils/hireSeller.js';
import { hireServer, tinyLocks } from '../test-utils/hireServer.js';
import { agree } from '../test-utils/hireSteps.js';
import { hireTab, verusLib } from '../test-utils/hireTab.js';
import { holds } from '../test-utils/holds.js';
import { idOf, signLink, wallet } from '../test-utils/phone.js';
import { tinyIdb } from '../test-utils/tinyIdb.js';

const PERSON = idOf('a buyer');
const OTHER_ADDRESS = idOf('somebody else');
const jobId = 'job-1';
let now, server, seller, idb, locks;
const realFetch = globalThis.fetch;
beforeEach(async () => {
  now = Date.parse('2026-12-28T12:00:00Z');
  seller = await hireSeller('a seller', { now: () => Math.floor(now / 1000) });
  server = hireServer({ person: PERSON, now: () => now, listings: { svc1: seller } });
  globalThis.fetch = (...a) => server.fetch(...a);
  [idb, locks] = [tinyIdb(), tinyLocks()];
});
afterEach(() => { globalThis.fetch = realFetch; });

const tab = (more = {}) => hireTab({ idb, locks, now: () => now, ...more });
/** A hire that was ordered, taken and paid: `{ one, hire }`. */
async function running() {
  const one = await tab();
  await one.ask('askKey', {});
  const [requestId, request] = [...server.requests].at(-1);
  server.answer(requestId, wallet(await verusLib(), 'the wallet').answer({ ...request, requestId }));
  await one.ask('key', {});
  const which = { serviceId: 'svc1', seller: seller.id };
  const { ref } = await one.ask('order', { ...which, draft: { text: 'Translate it.', day: '', time: '' }, deadline: null, seen: await one.ask('seller', which) });
  await server.phoneSigns('a buyer');
  await one.ask('orderAt', { ref });
  const hire = server.hires.get(jobId);
  await seller.takes(hire);
  hire.paid();
  return { one, hire };
}
const steps = (one) => one.ask('steps', { jobId });
const code = (expected, field) => (e) => { assert.deepEqual([e.code, e.field], [expected, field]); return true; };
const PAY = { payTo: null, amount: '1.5', fee: '0.075', currency: 'VRSCTEST' };

// ── The money ──────────────────────────────────────────────────────────────

test('more time that was agreed is paid by what the seller wrote and signed, to the address of the order, and nothing of it comes from the bill of Junction41', async () => {
  const { one, hire } = await running();
  server.invoice = { agentPayment: { address: OTHER_ADDRESS, amount: 9 }, feePayment: { address: OTHER_ADDRESS, amount: 9 }, cliCommand: `sendcurrency to ${OTHER_ADDRESS}` };
  const row = await seller.asks(hire, { amount: 1.5 });
  assert.deepEqual((await steps(one)).toPay, [], 'nobody agreed to it yet');
  agree(hire, 'time', row.id);
  assert.deepEqual((await steps(one)).toPay, [{ id: row.id, what: 'time', ...PAY, payTo: seller.id, paid: { agent: false, fee: false } }]);
  assert.ok(!server.asked.some(({ path }) => path.includes('extension-invoice')));
});

test('a higher price that was agreed goes on under another row, and is paid once', async () => {
  const { one, hire } = await running();
  const asked = await seller.asks(hire, { what: 'budget', amount: 1.5 });
  agree(hire, 'budget', asked.id);
  const [{ id, what, amount }] = (await steps(one)).toPay;
  assert.deepEqual([id, what, amount], [hire.extensions[0].id, 'budget', '1.5']);
  hire.extensions[0].agentTxid = 'ab'.repeat(32);
  assert.deepEqual((await steps(one)).toPay[0].paid, { agent: true, fee: false });
  hire.extensions[0].status = 'paid';
  assert.deepEqual((await steps(one)).toPay, []);
});

test('an amount that Junction41 changed is not to be paid, whichever way it is changed', async () => {
  const { one, hire } = await running();
  const row = await seller.asks(hire, { amount: 1.5 });
  agree(hire, 'time', row.id);
  row.amount = 15;
  assert.deepEqual((await steps(one)).toPay, [{ id: row.id, what: 'time', code: 'HIRE_AMOUNT_DIFFERS' }]);
  row.amount = 1.5;
  row.signed = null;
  hire.wants('time', seller.id, { amount: 7 }).status = 'approved';
  const { toPay } = await steps(one);
  assert.deepEqual(toPay.map((p) => p.code ?? p.amount), ['1.5', 'HIRE_ASK_NONE'], 'one that nobody asked for has no words');
});

test('the same request under a second row is not paid a second time, in another tab either', async () => {
  const { one, hire } = await running();
  const row = await seller.asks(hire, { amount: 1.5 });
  agree(hire, 'time', row.id);
  assert.equal((await steps(one)).toPay[0].amount, '1.5');
  row.id = 'another';
  for (const which of [one, await tab()]) assert.deepEqual((await steps(which)).toPay, [{ id: 'another', what: 'time', code: 'HIRE_ASK_AGAIN' }]);
});

test('work again for a price is paid by what the seller signed in their answer', async () => {
  const { one, hire } = await running();
  Object.assign(hire, { status: 'disputed', dispute: { raised_by: PERSON, action: 'pending', deadline_owner: 'seller' } });
  await seller.answers(hire, { action: 'rework', cost: '1.5' });
  Object.assign(hire.dispute, { rework_accepted: true });
  hire.status = 'rework';
  const row = hire.wants('time', seller.id, { amount: 1.5, kind: 'rework' });
  row.status = 'approved';
  assert.deepEqual((await steps(one)).toPay, [{ id: row.id, what: 'rework', ...PAY, payTo: seller.id, paid: { agent: false, fee: false } }]);
  Object.assign(row, { amount: 3 });
  Object.assign(hire.dispute, { rework_cost: '3' });
  assert.deepEqual((await steps(one)).toPay, [{ id: row.id, what: 'rework', code: 'HIRE_ANSWER_DIFFERS' }]);
});

// ── The steps ──────────────────────────────────────────────────────────────

const RAIL = '/v1/jobs/sealed-consent';
const WHY = 'The marmalade is missing.';
const posts = (path) => server.asked.filter((a) => a.method === 'POST' && a.path.startsWith(path)).map(({ body }) => JSON.parse(body));
/** The steps that Junction41 was asked to have signed. */
const toSign = () => posts(`${RAIL}/challenge`).filter(({ action }) => action !== 'order');
const step = (one, action, more = {}) => one.ask('step', { jobId, action, ...more });
const stepAt = (one) => one.ask('stepAt', { jobId });
/** Asks for it, and the phone approves it. */
async function signed(one, action, more) {
  assert.equal((await step(one, action, more)).is, 'asked');
  await server.phoneSigns('a buyer');
  assert.deepEqual(await stepAt(one), { is: 'done', action });
}
const heard = async (hire, kind) => (await seller.hears(hire)).filter((m) => m.kind === kind).map(({ text }) => text);

test('the work is accepted by the phone, and only work that the seller signed for', async () => {
  const { one, hire } = await running();
  assert.equal((await steps(one)).can.complete, false);
  await assert.rejects(step(one, 'complete'), code('HIRE_NOT_NOW'));
  await seller.delivers(hire, 'Here it is.');
  assert.equal((await steps(one)).can.complete, true);
  const asked = await step(one, 'complete');
  assert.deepEqual([asked.is, asked.action, asked.lines.slice(0, 2)], ['asked', 'complete', ['You accept the work.', "You can't take this back."]]);
  assert.ok(asked.deeplink.startsWith('verus://1/'));
  assert.equal((await stepAt(one)).is, 'asked');
  assert.equal(hire.status, 'delivered');
  await server.phoneSigns('a buyer');
  assert.deepEqual(await stepAt(one), { is: 'done', action: 'complete' });
  assert.equal(hire.status, 'completed');

  hire.status = 'delivered';
  hire.delivered.signature = seller.program('something else');
  await assert.rejects(step(one, 'complete'), code('DELIVERY_UNPROVEN'));
});

const REVIEW = { rating: 4, words: "Good, and quick.\nI'd hire them again." };
const REVIEWED = ['You accept the work.', "You can't take this back.", 'Your review: 4 of 5 stars. Everybody can read it.'];

test('a review goes along with the yes to the work: one request with two texts, also after a reload, and it is saved', async () => {
  const { one, hire } = await running();
  await seller.delivers(hire, 'Here it is.');
  const asked = await step(one, 'complete', { review: REVIEW });
  assert.deepEqual([asked.is, asked.review, asked.words, asked.lines.slice(0, 3)], ['asked', REVIEW, null, REVIEWED]);
  const { review, text } = toSign().at(-1);
  assert.deepEqual(review, { rating: 4, message: REVIEW.words, prosePublic: true }, 'the words are for everybody, and that is said');
  assert.match(text, /^J41-COMPLETE\|/);
  const two = await tab();
  assert.deepEqual((await steps(two)).asked.review, REVIEW);
  await server.phoneSigns('a buyer');
  assert.deepEqual(await stepAt(two), { is: 'done', action: 'complete', review: { isSaved: true } });
  assert.deepEqual(await stepAt(one), { is: 'done', action: 'complete', review: { isSaved: true } }, 'the other tab hears the same');
  assert.deepEqual([hire.status, hire.review.rating, hire.review.message], ['completed', 4, REVIEW.words]);
});

test('stars alone are said to be public too, but not those of a hire that was paid in private; and they go without the key of the hire', async () => {
  const { hire } = await running();
  await seller.delivers(hire, 'Here it is.');
  idb = tinyIdb();
  const one = await tab();
  hire.view = { payment: { kind: 'shielded' } };
  assert.equal((await step(one, 'complete', { review: { rating: 2, words: '' } })).lines[2], 'Your review: 2 of 5 stars.');
  hire.view = { payment: { kind: 'transparent' } };
  const asked = await step(one, 'complete', { review: { rating: 2, words: '' } });
  assert.equal(asked.lines[2], 'Your review: 2 of 5 stars. Everybody can read it.');
  assert.deepEqual(toSign().at(-1).review, { rating: 2 });
  await server.phoneSigns('a buyer');
  assert.deepEqual(await stepAt(one), { is: 'done', action: 'complete', review: { isSaved: true } });
});

test('the work is accepted and its review is not saved: that is said, with the reason where there is one', async () => {
  const { one, hire } = await running();
  for (const [review, expected] of [[{ state: 'refused', code: 'RATING_ALREADY_SET' }, { isSaved: false, code: 'RATING_ALREADY_SET' }], [undefined, { isSaved: false }]]) {
    await seller.delivers(hire, 'Here it is.');
    await step(one, 'complete', { review: REVIEW });
    await server.phoneSigns('a buyer');
    server.change[`POST ${RAIL}/confirm/`] = () => ({ body: { data: { action: 'complete', jobId, updated: true, review } } });
    assert.deepEqual(await stepAt(one), { is: 'done', action: 'complete', review: expected });
  }
  server.change = { [`POST ${RAIL}/challenge`]: () => ({ body: { data: { id: jobId, status: 'completed' } } }) };
  assert.deepEqual(await step(one, 'complete', { review: REVIEW }), { is: 'done', action: 'complete', review: { isSaved: false } }, 'this yes was given before');
});

test('a payment has lost its block since the phone approved the step: the request stands, the page can say why, and it is done once the payment has a block again', async () => {
  const { one, hire } = await running();
  await seller.delivers(hire, 'Here it is.');
  const { deeplink } = await step(one, 'complete');
  await server.phoneSigns('a buyer');
  server.change[`POST ${RAIL}/confirm/`] = () => ({ status: 409, body: { error: { code: 'PAYMENT_NOT_MINED', message: 'unmined' } } });
  for (let look = 0; look < 2; look += 1) {
    const at = await stepAt(one);
    assert.deepEqual([at.is, at.outage, at.deeplink], ['asked', 'PAYMENT_NOT_MINED', deeplink]);
  }
  server.change = {};
  assert.equal((await stepAt(one)).is, 'done');
  assert.equal(hire.status, 'completed');
});

test('Junction41 can\'t store the review at this moment: it is asked again for a minute, also in another tab, and only then it counts as not saved', async () => {
  for (const isBack of [true, false]) {
    const { one, hire } = await running();
    await seller.delivers(hire, 'Here it is.');
    await step(one, 'complete', { review: REVIEW });
    await server.phoneSigns('a buyer');
    server.review = { state: 'pending', code: 'RPC_UNAVAILABLE' };
    const { is, isSaving, review } = await stepAt(one);
    assert.deepEqual([is, isSaving, review, hire.status], ['asked', true, REVIEW, 'completed']);
    const two = await tab();
    now += 50_000;
    assert.equal((await stepAt(two)).isSaving, true);
    if (isBack) server.review = null;
    else now += 15_000;
    const end = { is: 'done', action: 'complete', review: isBack ? { isSaved: true } : { isSaved: false, code: 'RPC_UNAVAILABLE' } };
    assert.deepEqual([await stepAt(two), await stepAt(one)], [end, end]);
    [idb, server.hires, server.review] = [tinyIdb(), new Map(), null];
  }
});

test('no phone is asked for another review than the one on the page, nor for one that the page does not show', async () => {
  const { one, hire } = await running();
  await seller.delivers(hire, 'Here it is.');
  const { sellerKit } = await import('../test-utils/hireSeller.js');
  const kit = await sellerKit();
  const NOBODY = { sellerName: null, buyerName: null, runBy: null, warning: null };
  const given = (body, texts, shown) => ({ body: { data: { challengeId: idOf('x'), about: NOBODY, deeplink: signLink({ requestId: idOf('x'), person: PERSON, texts, lines: kit.phoneLinesOfStep(body.text, hire.body.line, 'verustest', NOBODY, shown) }) } } });
  const OPEN = { ...REVIEW, isPublic: true };
  const text = (body, review) => kit.reviewOfStep(body.text, hire.body.line, review);
  const wrong = [
    [REVIEW, 'text', (body) => given(body, [body.text, text(body, { ...OPEN, rating: 1 })], OPEN)],
    [REVIEW, 'text', (body) => given(body, [body.text, text(body, { ...OPEN, words: 'Bad.' })], OPEN)],
    [REVIEW, 'text', (body) => given(body, [body.text], OPEN)],
    [REVIEW, 'text', (body) => given(body, [body.text, text(body, OPEN), 'and this'], OPEN)],
    [REVIEW, 'lines', (body) => given(body, [body.text, text(body, OPEN)])],
    [REVIEW, 'lines', (body) => given(body, [body.text, text(body, OPEN)], { ...OPEN, words: '', isPublic: false })],
    [undefined, 'text', (body) => given(body, [body.text, text(body, OPEN)])],
  ];
  const before = one.said.length;
  for (const [review, field, answer] of wrong) {
    server.change[`POST ${RAIL}/challenge`] = answer;
    await assert.rejects(step(one, 'complete', { review }), code('SIGN_REQUEST_WRONG', field), field);
  }
  assert.ok(one.said.slice(before).every((said) => !said.deeplink));
  assert.equal((await steps(one)).asked, null);
});

test("the person's own steps are held against their own keys too; while those can't be read, the hire is open all the same", async () => {
  const { one, hire } = await running();
  await signed(one, 'dispute', { text: WHY });
  const codes = async (tab) => (await tab.ask('hire', { jobId })).items.filter((i) => i.type === 'step').map((i) => [i.event, i.isMine, i.code]);
  assert.deepEqual(await codes(one), [['dispute_opened', true, null]]);
  hire.log.at(-1).signature = `dp1:${seller.phone(hire.log.at(-1).text)}`;
  assert.deepEqual(await codes(await tab()), [['dispute_opened', true, 'HIRE_EVENT_UNPROVEN']], 'nobody else can say it for them');
  server.change[`GET /v1/identity/${server.person}/keys`] = () => ({ status: 503, body: {} });
  assert.deepEqual(await codes(await tab()), [['dispute_opened', true, 'HIRE_SIGNATURE_UNCHECKED']]);
});

test('a complaint has its words with the seller first, sealed, and the phone signs which ones; nobody else gets them', async () => {
  const { one, hire } = await running();
  const asked = await step(one, 'dispute', { text: WHY });
  assert.deepEqual([asked.is, asked.words, asked.lines[0]], ['asked', WHY, 'You open a dispute.']);
  assert.equal(hire.status, 'in_progress', 'and it is no complaint before the phone has approved it');
  const again = (await steps(await tab())).asked;
  assert.deepEqual([again.action, again.words, again.deeplink], ['dispute', WHY, asked.deeplink], 'another tab goes on with it');
  const during = structuredClone(idb.all());
  assert.ok(Object.hasOwn(during, `step/${jobId}`), 'and there was a step to search');
  for (const [where, all] of Object.entries({ requests: server.asked, during })) assert.ok(!holds(all, 'marmalade'), where);
  await server.phoneSigns('a buyer');
  assert.deepEqual(await stepAt(one), { is: 'done', action: 'dispute' });
  assert.deepEqual(await heard(hire, 'dispute_reason'), [WHY]);
  const { asked: none, can } = await steps(one);
  assert.deepEqual([hire.status, none, can.dispute, can.dispute_withdraw], ['disputed', null, false, true]);
  await signed(one, 'dispute_withdraw');
  assert.equal(hire.status, 'resolved_rejected');
});

test('a complaint is taken back only while nobody has answered it, and one of the seller never', async () => {
  const { one, hire } = await running();
  await signed(one, 'dispute', { text: WHY });
  await seller.answers(hire, { action: 'refund', percent: 40 });
  hire.dispute.deadline_owner = 'seller';
  for (const is of [{}, { action: 'pending', raised_by: seller.id }]) {
    Object.assign(hire.dispute, is);
    assert.equal((await steps(one)).can.dispute_withdraw, false);
    await assert.rejects(step(one, 'dispute_withdraw'), code('HIRE_NOT_NOW'));
  }
});

test('words that are with the seller already are not said twice for the same step, and are said anew for another one', async () => {
  const { one, hire } = await running();
  await step(one, 'dispute', { text: WHY });
  now += 600_000;
  assert.deepEqual(await stepAt(one), { is: 'ended', isSure: true });
  await step(one, 'dispute', { text: WHY });
  assert.deepEqual(await heard(hire, 'dispute_reason'), [WHY]);
  await one.ask('dropStep', { jobId });
  await signed(one, 'dispute', { text: 'Something else.' });
  assert.deepEqual(await heard(hire, 'dispute_reason'), ['Something else.']);
  await seller.answers(hire, { action: 'rework' });
  Object.assign(hire, { status: 'in_progress', dispute: null });
  await signed(one, 'dispute', { text: 'Something else.' });
  assert.deepEqual(await heard(hire, 'dispute_reason'), ['Something else.'], 'this one is a new complaint');
});

test('for a step that cannot be taken no word goes to the seller', async () => {
  const { one, hire } = await running();
  hire.status = 'disputed';
  hire.dispute = { raised_by: PERSON, action: 'pending', deadline_owner: 'seller' };
  await assert.rejects(step(one, 'dispute', { text: WHY }), code('HIRE_NOT_NOW'));
  await assert.rejects(step(one, 'more', { text: WHY, amount: '1.5' }), code('HIRE_NOT_NOW'));
  assert.deepEqual([hire.log.length, toSign()], [0, []]);
});

test('no phone is asked for anything but this very step', async () => {
  const { one, hire } = await running();
  const real = (body, { texts = [body.text], ...how } = {}) => ({ body: { data: { challengeId: idOf('x'), deeplink: signLink({ requestId: idOf('x'), person: PERSON, texts, ...how }), about: { sellerName: null, buyerName: null, runBy: null, warning: null } } } });
  const before = one.said.length;
  const wrong = {
    text: (body) => real(body, { texts: [`J41-COMPLETE|Job:${hire.ref}|Ts:${Math.floor(now / 1000)}|I confirm the work has been delivered satisfactorily.`] }),
    person: (body) => real(body, { person: idOf('somebody else') }),
    signer: (body) => real(body, { signer: idOf('another platform') }),
    lines: (body) => real(body, { lines: ['You ask for nothing.'] }),
  };
  for (const [field, answer] of Object.entries(wrong)) {
    server.change[`POST ${RAIL}/challenge`] = answer;
    await assert.rejects(step(one, 'dispute', { text: WHY }), code('SIGN_REQUEST_WRONG', field), field);
  }
  assert.equal((await steps(one)).asked, null);
  assert.ok(one.said.slice(before).every((said) => !said.deeplink), 'and no such link went out');
});

test('a request that this tab still looks at is not taken for the one that another tab asked for meanwhile', async () => {
  const { one, hire } = await running();
  await seller.delivers(hire, 'Here it is.');
  await step(one, 'dispute', { text: WHY });
  const two = await tab();
  const route = `GET ${RAIL}/status/`;
  server.change[route] = async () => {
    delete server.change[route];
    await two.ask('dropStep', { jobId });
    await step(two, 'complete');
    return { body: { data: { status: 'expired', action: 'dispute' } } };
  };
  assert.deepEqual(await stepAt(one), { is: 'ended', isSure: true });
  assert.equal((await steps(one)).asked.action, 'complete');
  await server.phoneSigns('a buyer');
  assert.deepEqual(await stepAt(two), { is: 'done', action: 'complete' });
});

test('taken back: nobody confirms it any more, whatever the phone does', async () => {
  const { one, hire } = await running();
  await step(one, 'dispute', { text: WHY });
  await one.ask('dropStep', { jobId });
  await server.phoneSigns('a buyer');
  assert.deepEqual(await stepAt(one), { is: 'dropped' });
  assert.equal(hire.status, 'in_progress');
});

// ── More time, a higher price ──────────────────────────────────────────────

test('what the seller asks for comes in their own words and numbers, and the yes to it is signed on the phone', async () => {
  const { one, hire } = await running();
  const time = await seller.asks(hire, { amount: 1.5, text: 'It is longer.' });
  const price = await seller.asks(hire, { what: 'budget', amount: 2, text: 'It is harder.' });
  const shown = { currency: 'VRSCTEST', tokens: null, code: null };
  assert.deepEqual((await steps(one)).asks, [
    { ...shown, id: time.id, what: 'time', amount: '1.5', fee: '0.075', text: 'It is longer.' },
    { ...shown, id: price.id, what: 'budget', amount: '2', fee: '0.1', text: 'It is harder.' },
  ]);
  const asked = await step(one, 'more_yes', { askId: price.id });
  assert.deepEqual([asked.words, asked.lines.slice(0, 2)], [null, ['You say yes to their request for more time or a bigger budget.', 'Price: 2 VRSCTEST, plus 0.1 VRSCTEST fee']]);
  await server.phoneSigns('a buyer');
  await stepAt(one);
  const { asks, toPay } = await steps(one);
  assert.deepEqual([asks.map((a) => a.id), toPay.map((p) => p.amount)], [[time.id], ['2']]);

  time.amount = 9;
  assert.equal((await steps(one)).asks[0].code, 'HIRE_AMOUNT_DIFFERS');
  await assert.rejects(step(one, 'more_yes', { askId: time.id }), code('HIRE_AMOUNT_DIFFERS'));
  assert.equal(toSign().length, 1);
});

test('more time is asked for with words, and the minutes that Junction41 names are in what is signed', async () => {
  const { one, hire } = await running();
  assert.equal((await steps(one)).can.time, true);
  const asked = await step(one, 'more', { text: WHY, amount: '1.50' });
  assert.deepEqual([asked.words, asked.lines.slice(0, 3)], [WHY, ['You ask for more time.', 'Price: 1.5 VRSCTEST, plus 0.075 VRSCTEST fee', 'More time: 60 minutes']]);
  await server.phoneSigns('a buyer');
  assert.deepEqual(await stepAt(one), { is: 'done', action: 'more' });
  assert.deepEqual(await heard(hire, 'extension_reason'), [WHY]);
  const [row] = hire.extensions;
  const { mine, asks, toPay } = await steps(one);
  assert.deepEqual([mine, asks, toPay], [[{ id: row.id, what: 'time', amount: '1.5' }], [], []]);
  agree(hire, 'time', row.id);
  const now_ = await steps(one);
  assert.deepEqual([now_.mine, now_.toPay.map((p) => p.amount)], [[], ['1.5']]);
});

test('in a hire without signed steps the phone is not asked: the words are sealed and the rest goes with the session', async () => {
  const { one, hire } = await running();
  hire.view = { signedSteps: false };
  const row = await seller.asks(hire, { amount: 1.5, isSigned: false });
  assert.deepEqual(await step(one, 'more_yes', { askId: row.id }), { is: 'done', action: 'more_yes' });
  assert.equal(row.status, 'approved');
  assert.deepEqual(await step(one, 'more', { text: WHY, amount: '2' }), { is: 'done', action: 'more' });
  assert.deepEqual([posts(`/v1/jobs/${jobId}/extensions`).at(-1), toSign()], [{ amount: 2 }, []]);
  assert.deepEqual(await heard(hire, 'extension_reason'), [WHY]);
});

// ── The answer to a complaint ──────────────────────────────────────────────

test('a yes to the work again is signed for the price that the seller signed, and for no other', async () => {
  const { one, hire } = await running();
  await signed(one, 'dispute', { text: WHY });
  assert.equal((await steps(one)).answer, null);
  await seller.answers(hire, { action: 'rework', cost: '1.5' });
  const { answer, can } = await steps(one);
  assert.deepEqual([answer, can.rework_accept], [{ action: 'rework', refundPercent: null, reworkCost: '1.5', fee: '0.075', currency: 'VRSCTEST', code: null }, true]);
  hire.dispute.rework_cost = '9';
  assert.equal((await steps(one)).answer.code, 'HIRE_ANSWER_DIFFERS');
  await assert.rejects(step(one, 'rework_accept'), code('HIRE_ANSWER_DIFFERS'));
  hire.dispute.rework_cost = '1.5';
  await signed(one, 'rework_accept');
  assert.deepEqual([hire.status, (await steps(one)).toPay.map((p) => [p.what, p.amount])], ['rework', [['rework', '1.5']]]);
});

// ── A hire that nobody can open any more ───────────────────────────────────

test('without the key of the hire its work can be accepted, a complaint opened without words and taken back, and nothing is paid', async () => {
  const { hire } = await running();
  idb = tinyIdb();
  const one = await tab();
  await seller.delivers(hire, 'Here it is.');
  assert.deepEqual(await steps(one), { can: { complete: true, dispute: true, dispute_withdraw: false }, toPay: [], asks: [], mine: [], answer: null, asked: null });
  await assert.rejects(step(one, 'dispute', { text: WHY }), code('HIRE_OTHER_KEY'));
  await assert.rejects(step(one, 'dispute', { withProof: true }), code('HIRE_OTHER_KEY'), 'a proof that nobody here can make isn\'t left out in silence');
  await assert.rejects(step(one, 'more_yes', { askId: 'x' }), code('HIRE_OTHER_KEY'));
  await signed(one, 'dispute');
  assert.match(hire.log.at(-1).text, /\|Reason:-\|/);
  await signed(one, 'dispute_withdraw');
  hire.status = 'delivered';
  await signed(one, 'complete');
  assert.equal(hire.status, 'completed');
});

test('that the keys are lost is said once, and never by a browser that opens the hire', async () => {
  const { one, hire } = await running();
  await assert.rejects(step(one, 'keys_lost'), code('HIRE_NOT_NOW'));
  idb = tinyIdb();
  const two = await tab();
  await signed(two, 'keys_lost');
  assert.equal(hire.log.at(-1).event, 'keys_lost');
  assert.deepEqual(await step(two, 'keys_lost'), { is: 'done', action: 'keys_lost' });
  assert.equal(hire.log.length, 1);
});

test("the list of requests comes with the look, and only a yes to one of them needs it: \"Accept the work\" goes also when Junction41 refuses that list", async () => {
  const { one, hire } = await running();
  const row = await seller.asks(hire, { amount: 1.5 });
  assert.deepEqual((await steps(one)).extensions.map(({ id, status }) => [id, status]), [[row.id, 'pending']]);
  await seller.delivers(hire, 'Here it is.');
  server.change[`GET /v1/jobs/${jobId}/extensions`] = () => ({ status: 429, body: { error: { code: 'RATE_LIMITED' } } });
  await assert.rejects(steps(one), code('RATE_LIMITED'), 'it is never said that there are none');
  await assert.rejects(step(one, 'more_yes', { askId: row.id }), code('RATE_LIMITED'));
  assert.equal((await step(one, 'complete')).is, 'asked');
  hire.status = 'completed';
  server.change = {};
  assert.equal((await steps(one)).extensions, null, 'a hire that is over: not asked for here');
});
