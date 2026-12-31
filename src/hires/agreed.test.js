import { test } from 'node:test';
import assert from 'node:assert/strict';
import { payTo } from '../utils/payCode.js';
import { sealedJob } from '../test-utils/sealedJobs.js';
import { agreedJob, whyNotPaid } from './agreed.js';

const FEE = 'RFeeOfJunction41';
const job = (over = {}, payment = {}) => sealedJob({ status: 'accepted', hire: { text: 'J41-JOB|v:3|x', form: 'signdata' }, amount: 99, payment: { address: 'iLiar', platformFeeAddress: FEE, feeAmount: 42, ...payment }, ...over });
const agreed = { payTo: 'iSeller', amount: '3.5', fee: '0.175', currency: 'VRSCTEST' };
const open = { is: 'open', seller: 'taken', agreed };

test('address, price and fee are those of the signed order, whatever else stands in the job', () => {
  const one = agreedJob(job(), open);
  assert.deepEqual([payTo(one), one.amount, one.currency, one.payment.feeAmount], [{ agent: 'iSeller', fee: FEE }, 3.5, 'VRSCTEST', 0.175]);
  assert.equal(whyNotPaid(job(), open), null);
});

test('nobody is paid before the hire was held against what was signed, each time with its reason', () => {
  const problem = (code, field) => ({ is: 'failed', agreed: null, problem: { code, field } });
  for (const [hire, why] of [
    [{ is: 'looking' }, /Holding the price and the address/],
    [{ is: 'locked', byProgram: false }, /Open this hire first/],
    [{ is: 'open', seller: 'waiting', agreed: null }, /hasn't taken your order yet/],
    [problem('HIRE_VIEW_DIFFERS', 'PayTo'), /^Don't pay\..*PayTo/],
    [{ ...open, agreed: null, problem: { code: 'ACCEPT_UNSIGNED' } }, /^Don't pay\./],
    [problem('UNREACHABLE'), /./],
    [problem('no-worker'), /too old/],
    [{ is: 'locked', byProgram: true }, /The program that made this hire pays for it/],
  ]) {
    assert.deepEqual(payTo(agreedJob(job(), hire)), { agent: null, fee: null }, JSON.stringify(hire));
    assert.match(whyNotPaid(job(), hire), why);
  }
});

test('while Junction41 says that the address is unknown, nobody is paid, and a hire that is no sealed one is left as it is', () => {
  assert.equal(payTo(agreedJob(job({}, { addressUnknown: true }), open)).agent, null);
  const plain = { id: 'x', payment: { address: 'iPay' } };
  assert.equal(agreedJob(plain, null), plain);
  assert.equal(whyNotPaid(plain, null), null);
});

const SALE = { stage: 'sealed', kind: null, buy: null, edition: null, deliveryNumber: 1 };
const sold = (over) => job({ serviceType: 'dataset', sale: { ...SALE, ...over } });
const bought = { datasetId: 'tidy-notes', kind: 'package', edition: 3, buy: 'whole', rows: 0, bytes: 900, lines: ['Skill: tidy-notes'], fault: null };

test('what was bought comes out of the order that is open here, and Junction41 only says how far it is', () => {
  const one = agreedJob(sold(), { ...open, sale: bought });
  assert.deepEqual(one.sale, { ...SALE, kind: 'package', buy: 'whole', edition: 3, rows: 0, bytes: 900, isOpenHere: true });
  assert.equal(agreedJob(sold(), { ...open, agreed: null, sale: bought }).sale.isOpenHere, true, 'also before there is anything to pay');
  // An order that can't be read, one whose texts are gone, and one that isn't open here say nothing.
  for (const sale of [{ ...bought, datasetId: null }, null, undefined]) assert.equal(agreedJob(sold(), { ...open, sale }).sale.isOpenHere, undefined);
  assert.equal('sale' in agreedJob(job(), open), false);
});

test('data and skills: while what the seller sealed doesn\'t fit the order nothing is paid, and while it isn\'t there yet either', () => {
  const why = (more) => whyNotPaid(sold(), { ...open, agreed: null, sale: bought, ...more });
  assert.match(why({ sale: { ...bought, fault: { code: 'HIRE_SALE_LIST' } } }), /^Don't pay/);
  assert.match(why({ sale: { ...bought, fault: { code: 'HIRE_SALE_PARTS' } } }), /pay/);
  assert.match(why(), /The seller is getting it ready/);
  assert.match(why({ seller: 'waiting' }), /hasn't taken your order yet/);
  assert.equal(whyNotPaid(sold(), { ...open, sale: bought }), null);
});
