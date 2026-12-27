// The texts of the steps that move money: what is signed, what the page says of it, and what gets no yes.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadModule } from '../test-utils/loadModule.js';
import { answer, BUYER, SELLER, steps, texts } from '../test-utils/orders.js';

const { answerStep, askForTime, askStep, isSignedOffer, reworkYes, signsSteps, timeToSign, yesToAsk } = await loadModule('utils/signedSteps.js');
const REF = 'ab'.repeat(32);
const job = { id: 'j1', jobHash: REF, amount: 2, currency: 'VRSCTEST', buyerVerusId: BUYER, sellerVerusId: SELLER, signedSteps: true };
const seconds = () => Math.floor(Date.now() / 1000);
const askText = (more = {}) => steps.buildMoreV1({ ref: REF, what: 'time', amount: '1.5', fee: '0.075', currency: 'VRSCTEST', minutes: 45, wordsHash: texts.wordsHash(REF, 'Two more pages'), ts: seconds(), ...more });
const ask = (more, row = {}) => ({ id: 'e1', amount: 1.5, reason: 'Two more pages', signed: { text: askText(more), signature: 's' }, ...row });
const offerText = (more = {}) => steps.buildDisputeAnswerV1({ ref: REF, action: 'rework', percent: null, amount: '0.5', currency: 'VRSCTEST', wordsHash: texts.wordsHash(REF, 'I do it again'), ts: seconds(), ...more });
const offer = (more, row = {}) => ({ action: 'rework', rework_cost: 0.5, response: 'I do it again', answer_text: offerText(more), ...row });
afterEach(() => { delete globalThis.fetch; });

test('only a hire that says so has signed steps', () => {
  assert.deepEqual([job, {}, null, { signedSteps: 'yes' }].map(signsSteps), [true, false, false, false]);
  assert.deepEqual([isSignedOffer(job, offer()), isSignedOffer(job, offer({}, { answer_text: null })), isSignedOffer({ ...job, signedSteps: undefined }, offer())], [true, false, false]);
});

test('a request for more time names the hire, the amount, the fee, the minutes and the words, and the page says them', () => {
  const { text, says } = askStep(job, { what: 'time', isBuyer: true, amount: 1.5, minutes: 45, reason: 'Two more pages' });
  const { ts, ...it } = steps.readMoreV1(text);
  assert.deepEqual(it, { ref: REF, what: 'time', amount: '1.5', fee: '0.075', currency: 'VRSCTEST', minutes: 45, wordsHash: texts.wordsHash(REF, 'Two more pages') });
  assert.ok(Math.abs(ts - seconds()) < 3);
  assert.match(says.join(' '), /You ask the seller for more time.*you pay 1\.5 VRSCTEST to the seller and 0\.075 VRSCTEST to Junction41.*adds 45 minutes.*Two more pages/);
  const plain = askStep(job, { what: 'time', isBuyer: false, amount: 1, minutes: null, reason: '' });
  assert.equal(steps.readMoreV1(plain.text).wordsHash, null);
  assert.match(plain.says.join(' '), /You ask the buyer for more money.*the buyer pays 1 VRSCTEST to you.*adds no time.*no reason/);
  for (const amount of [0, -1, 0.123456789, Number.NaN]) assert.throws(() => askStep(job, { what: 'time', isBuyer: true, amount, minutes: null }), /This amount can't be signed/, String(amount));
  assert.throws(() => askStep(job, { what: 'time', isBuyer: true, amount: 1, minutes: null, reason: '\ud83d' }), /half a character/);
});

test('a yes names the very text that the other side signed, and its amount', () => {
  const theirs = ask();
  const { text, says } = yesToAsk(job, { what: 'time', isBuyer: true, ask: theirs });
  const it = steps.readMoreYesV1(text);
  assert.deepEqual([it.ref, it.line, it.amount, it.currency], [REF, steps.stepHash(theirs.signed.text), '1.5', 'VRSCTEST']);
  assert.match(says.join(' '), /You say yes to what the seller asks.*You then pay 1\.5 VRSCTEST to the seller and 0\.075 VRSCTEST to Junction41.*45 minutes/);
  assert.match(yesToAsk(job, { what: 'time', isBuyer: false, ask: theirs }).says.join(' '), /what the buyer asks.*The buyer then pays 1\.5 VRSCTEST to you/);
});

test('no yes to a text that is not what the page shows', () => {
  const no = (theirs, why, what = 'time', of = job) => assert.throws(() => yesToAsk(of, { what, isBuyer: true, ask: theirs }), why);
  no(ask({ ref: 'cd'.repeat(32) }), /it is for another hire.*Don't pay for it/);
  no(ask({ currency: 'VRSC' }), /another coin/);
  no(ask({}, { amount: 1 }), /another amount/);
  no(ask({ amount: '15', fee: '0.75' }), /another amount/);
  no(ask({ fee: '0.5' }), /the fee isn't 5%/);
  no(ask({}, { reason: 'Something else' }), /the words are other ones/);
  no(ask({ wordsHash: null }), /the words are other ones/);
  no(ask(), /asks for something else/, 'budget');
  for (const signed of [undefined, null, {}, { text: 'J41-MORE|v:1|x' }, { text: offerText() }]) no(ask({}, { signed }), /can't be read/);
  // In a sealed hire the words are a sealed message, which this page can't open: the text names it, and nothing here is held against it.
  assert.ok(yesToAsk({ ...job, sealed: { v: 2 } }, { what: 'time', isBuyer: true, ask: ask({ wordsHash: 'ef'.repeat(32) }, { reason: null }) }).text);
});

test('an answer to a dispute has the share in coins, the words and nothing of the other answers', () => {
  const read = (what) => steps.readDisputeAnswerV1(answerStep(job, { ts: 1_800_000_000, message: 'Sorry', ...what }).text);
  assert.deepEqual(read({ action: 'refund', percent: 35, cost: 9 }), { ref: REF, action: 'refund', percent: 35, amount: '0.7', currency: 'VRSCTEST', wordsHash: texts.wordsHash(REF, 'Sorry'), ts: 1_800_000_000 });
  assert.deepEqual([read({ action: 'rework', percent: 35, cost: 0.5 })].map((a) => [a.action, a.percent, a.amount]), [['rework', null, '0.5']]);
  assert.deepEqual([read({ action: 'rework', cost: 0 }).amount, read({ action: 'rejected', percent: 35, cost: 3 }).amount], ['0', null]);
  const says = (what) => answerStep(job, { ts: 1, message: 'Sorry', ...what }).says.join(' ');
  assert.match(says({ action: 'refund', percent: 35 }), /You give back 35% of what the buyer paid you: 0\.7 VRSCTEST\..*Sorry/);
  assert.match(says({ action: 'rework', cost: 0.5 }), /for 0\.5 VRSCTEST more.*0\.025 VRSCTEST to Junction41/);
  assert.match(says({ action: 'rework', cost: 0 }), /do the work again, for nothing/);
  assert.match(says({ action: 'rejected', message: '' }), /You say no to the dispute, and give nothing back\. You write nothing/);
  assert.throws(() => answerStep(job, { action: 'rework', cost: -1, ts: 1 }), /This amount can't be signed/);
});

test('a yes to a rework names the offer that the page shows, or there is none', () => {
  const theirs = offer();
  const { text, says } = reworkYes(job, theirs, 1_800_000_000);
  assert.deepEqual(steps.readReworkYesV1(text), { ref: REF, line: steps.stepHash(theirs.answer_text), amount: '0.5', currency: 'VRSCTEST', ts: 1_800_000_000 });
  assert.match(says.join(' '), /You then pay 0\.5 VRSCTEST to the seller and 0\.025 VRSCTEST to Junction41/);
  assert.match(reworkYes({ ...job, runBy: { ownerName: 'mia@' } }, theirs, 1_800_000_000).says.join(' '), /You then pay \S+ VRSCTEST to the owner of this sovagent and/);
  assert.match(reworkYes(job, offer({ amount: 0 }, { rework_cost: null }), 1).says.join(' '), /costs you nothing/);
  const no = (dispute, why) => assert.throws(() => reworkYes(job, dispute, 1), why);
  no(offer({}, { rework_cost: 0.4 }), /another amount/);
  no(offer({}, { response: 'For nothing' }), /the words are other ones/);
  no(offer({ ref: 'cd'.repeat(32) }), /another hire/);
  no(offer({ action: 'refund', percent: 25 }), /it offers something else/);
});

test('the minutes come from Junction41, once, and a refusal keeps its code and its number', async () => {
  const asked = [];
  let reply = () => answer({ minutes: 45 });
  globalThis.fetch = async (url, init = {}) => { asked.push([init.method ?? 'GET', url, init.body && JSON.parse(init.body)]); return reply(); };
  const { text } = await timeToSign(job, { amount: '1.50', reason: 'Two more pages', isBuyer: true });
  assert.deepEqual([steps.readMoreV1(text).minutes, steps.readMoreV1(text).amount], [45, '1.5']);
  assert.equal(steps.readMoreV1((await timeToSign(job, { amount: 1, isBuyer: true, minutes: null })).text).minutes, null);
  assert.equal(asked.length, 1);
  for (const data of [{}, { minutes: '45' }, { minutes: 4.5 }]) { reply = () => answer(data); await assert.rejects(timeToSign(job, { amount: 1, isBuyer: true }), /can't say how much time/); }
  asked.length = 0;
  reply = () => answer({ code: 'MINUTES_DIFFER', message: 'x', minutes: 40 }, 409);
  await assert.rejects(askForTime(job, { amount: '1.5', reason: 'Two more pages', signed: { text, signature: 'S' } }), (err) => err.code === 'MINUTES_DIFFER' && err.minutes === 40 && /now adds 40 minutes/.test(err.message));
  reply = () => answer({ id: 'e1', status: 'pending' });
  assert.deepEqual(await askForTime(job, { amount: '1.5', reason: '' }), { id: 'e1', status: 'pending' });
  assert.deepEqual(asked.map(([, , body]) => body), [{ text, signature: 'S', reason: 'Two more pages' }, { amount: 1.5 }]);
});
