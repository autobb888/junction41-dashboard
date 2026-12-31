// What a payment code pays is read from the code itself, and it is shown only if that is what the hire on the page says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeEnds, lastBlockOf, payTo, paysThis, readPayCode, toSats } from './payCode.js';
import { FEE_R, GOLDEN, GOLDEN_END, GOLDEN_SIGNER, SELLER_R, SIGNER, bareCode, encode, invoiceBytes, payCode, signedCode, testId } from '../test-utils/payCodes.js';
import { RUN_BY } from '../test-utils/runBy.js';

const SELLER = testId('seller');
const COIN = { true: 'VRSCTEST', false: 'VRSC' };
const read = (uri) => { try { return readPayCode(uri); } catch { return null; } };

test("the server's codes are read back, in both forms, to both kinds of address, for 1 satoshi and 50 coins", () => {
  for (const [address, amountSats, testnet, bare, signed] of GOLDEN) {
    for (const [uri, signer] of [[bare, null], [signed, GOLDEN_SIGNER]]) assert.deepEqual(readPayCode(uri), { address, amountSats, currency: COIN[testnet], testnet, lastBlock: null, signer });
  }
  const { uri, address, sats, lastBlock } = GOLDEN_END;
  assert.deepEqual(readPayCode(uri), { address, amountSats: sats, currency: 'VRSCTEST', testnet: true, lastBlock, signer: SIGNER });
});

test("the codes that the tests make are the server's, byte for byte", () => {
  for (const [address, sats, testnet, bare, signed] of GOLDEN) {
    const invoice = invoiceBytes({ address, sats, testnet });
    assert.equal(bareCode(invoice), bare);
    assert.equal(signedCode(invoice, { testnet, signature: sats === 2140000 ? 300 : 70, signer: GOLDEN_SIGNER }), signed);
  }
  const { address, sats, lastBlock, uri } = GOLDEN_END;
  assert.equal(signedCode(invoiceBytes({ address, sats, lastBlock }), { signature: -75, requestId: 'i5w5MuNik5NtLcYmNzcvaoixooEebB6MGV', madeAt: 1798300000, answers: false }), uri);
});

test('any amount, to the last satoshi', () => {
  for (const sats of [1, 252, 253, 65535, 65536, 107000, 123456789, 4294967295, 4294967296, 5e9, 1e14, 2100000000000000]) {
    const invoice = invoiceBytes({ address: SELLER_R, sats });
    for (const uri of [bareCode(invoice), signedCode(invoice)]) assert.equal(readPayCode(uri).amountSats, sats);
  }
});

test('a cut code, one with something left over, or with one byte changed is never read as the same payment', () => {
  for (const [address, amountSats, , bare, signed] of GOLDEN.slice(0, 4)) {
    for (const uri of [bare, signed, GOLDEN_END.uri]) {
      const start = uri.lastIndexOf('/') + 1;
      const bytes = [...atob(uri.slice(start).replace(/-/g, '+').replace(/_/g, '/'))].map((c) => c.charCodeAt(0));
      const again = (list) => uri.slice(0, start) + encode(list);
      assert.equal(again(bytes), uri);
      for (let n = 0; n < bytes.length; n++) assert.equal(read(again(bytes.slice(0, n))), null, `cut at ${n}`);
      for (let n = start; n < uri.length; n++) assert.equal(read(uri.slice(0, n)), null, `text cut at ${n}`);
      assert.equal(read(again([...bytes, 0])), null);
      for (const more of ['=', '?x=1', '#', ' ', '/x']) assert.equal(read(uri + more), null);
    }
    // In the bare code every byte says something of the payment.
    const start = bare.lastIndexOf('/') + 1;
    const bytes = [...atob(bare.slice(start).replace(/-/g, '+').replace(/_/g, '/'))].map((c) => c.charCodeAt(0));
    bytes.forEach((byte, n) => {
      for (const other of [byte ^ 1, byte ^ 128]) {
        const is = read(bare.slice(0, start) + encode(bytes.with(n, other)));
        assert.ok(!is || is.address !== address || is.amountSats !== amountSats, `byte ${n}`);
      }
    });
  }
});

test('anything that the server never makes is not read', () => {
  const one = { address: SELLER, sats: 5e8 };
  const invoice = invoiceBytes(one);
  // Any amount, any address, another coin, an end, a tag, a burn … (VerusPayInvoiceDetails).
  for (const flag of [0, 2, 4, 8, 16, 32, 64, 256, 512, 1024, 2048, 4096, 2 ** 31, 2 ** 32, 2 ** 32 + 8]) for (const testnet of [true, false]) {
    const odd = invoiceBytes({ ...one, testnet, flags: (testnet ? 128 : 0) + (flag && 1 + flag) });
    for (const uri of [bareCode(odd), signedCode(odd, { testnet })]) assert.equal(read(uri), null, `flag ${flag}, testnet ${testnet}`);
  }
  assert.equal(read(bareCode(invoiceBytes({ ...one, coin: testId('another coin') }))), null);
  assert.equal(read(bareCode(invoiceBytes({ ...one, flags: 1 }))), null, 'the coin of one network and the mark of the other');
  assert.equal(read(signedCode(invoice, { flags: 167 })), null, 'the mark of the request and of its invoice differ');

  const detail = [1, 1, invoice.length, ...invoice];
  assert.equal(read(signedCode(null, { details: detail })).amountSats, 5e8);
  assert.equal(read(signedCode(null, { details: [2, ...detail, ...detail], flags: 183 | 8 })), null, 'two invoices');
  assert.equal(read(signedCode(null, { details: [...detail, ...detail] })), null, 'a second one behind the first');
  assert.equal(read(signedCode(null, { details: [9, 1, invoice.length, ...invoice] })), null, 'not an invoice');
  assert.equal(read(signedCode(invoice, { after: [0] })), null);

  // The same payment written in another way: a number longer than it has to be, or bits behind the last byte.
  const bare = bareCode(invoice);
  assert.equal(read(bareCode([129, 0xff, 0, 101, 205, 29, 0, 0, 0, 0, ...invoice.slice(6)])), null);
  assert.equal(bare.at(-1), '0');
  assert.equal(read(`${bare.slice(0, -1)}1`), null);
  for (const uri of [undefined, null, '', 7, {}, 'verus://1/', 'verus://pay', 'verus://2/AbcAEA', 'javascript:alert(1)', bare.replace('://', ':'), bare.replace('iEETy7', 'iEETy8'), ` ${bare}`]) assert.equal(read(uri), null, String(uri));
});

test('it is shown only if it pays this address this amount in the coin of this website', () => {
  const pays = (order, uri = bareCode(invoiceBytes({ address: SELLER, sats: 214000 }))) => paysThis(uri, order, 'VRSCTEST');
  assert.equal(pays({ address: SELLER, amountSats: 214000 }), 'yes');
  for (const order of [
    { address: SELLER, amountSats: 214001 }, { address: SELLER, amountSats: 213999 }, { address: SELLER_R, amountSats: 214000 },
    { address: SELLER, amountSats: NaN }, { address: SELLER }, { amountSats: 214000 }, {}, undefined,
  ]) assert.equal(pays(order), 'no', JSON.stringify(order));
  assert.equal(pays({ address: SELLER, amountSats: 214000 }, bareCode(invoiceBytes({ address: SELLER, sats: 214000, testnet: false }))), 'no', 'the other network');
  const nothing = bareCode(invoiceBytes({ address: SELLER, sats: 0 }));
  assert.equal(pays({ address: SELLER, amountSats: 0 }, nothing), 'no');
  assert.equal(pays({ address: SELLER, amountSats: 214000 }, 'verus://2/AbcAEA'), 'unread');
});

test('a signed code has to name Junction41 as its signer, with an end and without one', () => {
  const order = { address: SELLER, amountSats: 214000 };
  for (const lastBlock of [null, 1400090]) {
    const by = (signer, more) => paysThis(signedCode(invoiceBytes({ address: SELLER, sats: 214000, lastBlock }), { signer, answers: lastBlock === null, ...more }), order, 'VRSCTEST');
    assert.equal(by(SIGNER), 'yes');
    assert.equal(by(SIGNER, { chain: 'i5w5MuNik5NtLcYmNzcvaoixooEebB6MGV' }), 'unread', 'signed for another chain than the one it is paid on');
    for (const other of [SELLER, testId('signer'), testId('somebody else')]) assert.equal(by(other), 'no', other);
  }
  const other = signedCode(invoiceBytes({ address: SELLER, sats: 214000, testnet: false }), { testnet: false });
  assert.equal(paysThis(other, order, 'VRSC'), 'no', 'this page knows no signer for that coin');
});

test('an end and an answer address never come together, and a code of Junction41 that nobody signed has no end', () => {
  const [ends, open] = [1400090, null].map((lastBlock) => invoiceBytes({ address: SELLER, sats: 5e8, lastBlock }));
  assert.equal(read(signedCode(ends, { answers: false })).lastBlock, 1400090);
  for (const uri of [signedCode(ends), signedCode(open, { answers: false }), signedCode(ends, { answers: false, flags: 183 }), signedCode(open, { flags: 55 }), signedCode(invoiceBytes({ address: SELLER, sats: 5e8, lastBlock: 0, flags: 137 }), { answers: false })]) assert.equal(read(uri), null);
  assert.equal(paysThis(bareCode(ends), { address: SELLER, amountSats: 5e8 }, 'VRSCTEST'), 'no', 'only this page writes such a code, and then it knows the end');
  assert.deepEqual([codeEnds(payCode(SELLER, 5, { lastBlock: 1400090 })), codeEnds(payCode(SELLER, 5)), codeEnds(null), codeEnds({ deeplink: 'x' })], [true, false, false, false]);
  assert.deepEqual([payCode(SELLER, 5, { lastBlock: 1400090 }), payCode(SELLER, 5), null].map(lastBlockOf), [1400090, null, null]);
});

test("whom a hire pays: the address in it, or the seller's VerusID where an older one has none", () => {
  assert.deepEqual(payTo({ sellerVerusId: SELLER, payment: { address: SELLER_R, platformFeeAddress: FEE_R } }), { agent: SELLER_R, fee: FEE_R });
  assert.deepEqual(payTo({ sellerVerusId: SELLER, payment: { address: null, platformFeeAddress: FEE_R } }), { agent: SELLER, fee: FEE_R });
  assert.deepEqual(payTo(null), { agent: undefined, fee: undefined });
  // Whose the address is can't be told at the moment: nobody is paid, and never the VerusID in its place.
  for (const address of [null, SELLER_R]) assert.deepEqual(payTo({ sellerVerusId: SELLER, payment: { address, addressUnknown: true, platformFeeAddress: FEE_R } }), { agent: null, fee: null });
});

test('a sovagent that somebody runs for its owner: the owner is paid, or nobody', () => {
  const pays = (payment, runBy = RUN_BY) => payTo({ sellerVerusId: SELLER, runBy, payment: { platformFeeAddress: FEE_R, ...payment } });
  assert.deepEqual(pays({ address: RUN_BY.owner }), { agent: RUN_BY.owner, fee: FEE_R });
  // The sovagent's own address, a stranger's, the host's, and none: the host has the key of the first, so that is never taken instead.
  for (const address of [SELLER, SELLER_R, RUN_BY.host, null, undefined, '']) assert.deepEqual(pays({ address }), { agent: null, fee: null }, String(address));
  assert.deepEqual(pays({ address: RUN_BY.owner, addressUnknown: true }), { agent: null, fee: null });
  for (const owner of [undefined, null, '']) assert.deepEqual(pays({ address: owner }, { ...RUN_BY, owner }), { agent: null, fee: null }, 'no owner is named');
});

test('coins become satoshis as the server makes them', () => {
  for (const [coins, sats] of [[0.002, 200000], [0.1, 1e7], [0.0001, 10000], [1.23456789, 123456789], ['0.06172839', 6172839], [0.00065, 65000], [1.1, 110000000], [50, 5e9]]) assert.equal(toSats(coins), sats);
  assert.ok(Number.isNaN(toSats(undefined)));
});
