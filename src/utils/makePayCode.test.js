import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, GOLDEN, invoiceBytes, testId } from '../test-utils/payCodes.js';
import { makePayCodes } from './makePayCode.js';
import { paysThis, readPayCode } from './payCode.js';

// Made with verus-typescript-primitives at d5e3068, the library of Verus Mobile 1.1.1: a GenericRequest with one VerusPayInvoiceDetails and nothing
// else, no signature (the wallet asks for none where all that a request holds is a payment).
const LIBRARY = [
  ['RQFAMp22fG1Knfv9CY2zuucmVW28D7gac3', 1, 'VRSCTEST', 'verus://1/ARABASyBAQIUpCeerkeqp0F9piQ0eVoBHMsOyHCm756iNWNeMoEk_zQp25-ekbZOLQ'],
  ['iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP', 350000000, 'VRSCTEST', 'verus://1/ARABATCB_oCT3BQEFKQnnq5HqqdBfaYkNHlaARzLDshwpu-eojVjXjKBJP80KdufnpG2Ti0'],
  ['iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP', 5000000000, 'VRSCTEST', 'verus://1/ARABATSB_wDyBSoBAAAABBSkJ56uR6qnQX2mJDR5WgEcyw7IcKbvnqI1Y14ygST_NCnbn56Rtk4t'],
  ['RS4MowV4jaCMR7QZkpooNNwjhCtkXU9FaT', 17500000, 'VRSCTEST', 'verus://1/ARABATCB_mAHCwECFLgM2q6bMiu6Kjj9OWKZeCpMxrSgpu-eojVjXjKBJP80KdufnpG2Ti0'],
  ['RQFAMp22fG1Knfv9CY2zuucmVW28D7gac3', 5000000000, 'VRSC', 'verus://1/AQABATQB_wDyBSoBAAAAAhSkJ56uR6qnQX2mJDR5WgEcyw7IcBr1uAFcZNOatExg6tgxf59am2xM'],
];

test('the codes that this page writes are those of the Verus library, byte for byte', () => {
  for (const [address, amountSats, coin, uri] of LIBRARY) assert.equal(makePayCodes({ address, amountSats }, coin).genericRequestDeeplink, uri);
  for (const [address, amountSats, testnet, bare] of GOLDEN) assert.equal(makePayCodes({ address, amountSats }, testnet ? 'VRSCTEST' : 'VRSC').deeplink, bare);
});

// The same library, with an end: address, amount, last block, and both codes.
const LIBRARY_END = [
  ['RQFAMp22fG1Knfv9CY2zuucmVW28D7gac3', 17501234, 1400090, 'verus://1/ARABATWJ_jIMCwECFKQnnq5HqqdBfaYkNHlaARzLDshwpu-eojVjXjKBJP80KdufnpG2Ti3-Gl0VAA', 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BDWJ_jIMCwECFKQnnq5HqqdBfaYkNHlaARzLDshwpu-eojVjXjKBJP80KdufnpG2Ti3-Gl0VAA'],
  ['iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP', 5000001, 251, 'verus://1/ARABATGJ_kFLTAAEFKQnnq5HqqdBfaYkNHlaARzLDshwpu-eojVjXjKBJP80KdufnpG2Ti37', 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BDGJ_kFLTAAEFKQnnq5HqqdBfaYkNHlaARzLDshwpu-eojVjXjKBJP80KdufnpG2Ti37'],
];

test('a code of this page can have an end, and is held against it', () => {
  for (const [address, amountSats, lastBlock, genericRequestDeeplink, deeplink] of LIBRARY_END) {
    const order = { address, amountSats, lastBlock };
    assert.deepEqual(makePayCodes(order, 'VRSCTEST'), { genericRequestDeeplink, deeplink });
    for (const uri of [genericRequestDeeplink, deeplink]) {
      assert.deepEqual([readPayCode(uri).lastBlock, readPayCode(uri).signer], [lastBlock, null]);
      assert.equal(paysThis(uri, order, 'VRSCTEST'), 'yes');
      for (const other of [{ ...order, lastBlock: null }, { address, amountSats }, { ...order, lastBlock: lastBlock + 1 }, { ...order, amountSats: amountSats + 1 }]) assert.equal(paysThis(uri, other, 'VRSCTEST'), 'no', JSON.stringify(other));
    }
    for (const uri of Object.values(makePayCodes({ address, amountSats }, 'VRSCTEST'))) assert.equal(paysThis(uri, order, 'VRSCTEST'), 'no', 'one without the end that it should have');
  }
  const [[address, amountSats]] = LIBRARY_END;
  for (const lastBlock of [0, -1, 1.5, NaN, '9']) assert.equal(makePayCodes({ address, amountSats, lastBlock }, 'VRSCTEST'), null, `${lastBlock}`);
});

test('what it writes says that payment and nothing else, for sizes of every kind', () => {
  for (const amountSats of [1, 252, 253, 65535, 65536, 4294967295, 4294967296, 1e15]) {
    for (const version of [60, 102]) {
      const address = testId(`${amountSats}`, version);
      for (const coin of ['VRSCTEST', 'VRSC']) {
        for (const uri of Object.values(makePayCodes({ address, amountSats }, coin))) {
          const { address: to, amountSats: much, currency, signer, lastBlock } = readPayCode(uri);
          assert.deepEqual([to, much, currency, signer, lastBlock], [address, amountSats, coin, null, null]);
        }
      }
    }
  }
});

test('a request without a signature is read only if it is written like this, for the network that its invoice names', () => {
  const uri = LIBRARY[1][3];
  const bytes = [...atob(uri.slice(10).replace(/-/g, '+').replace(/_/g, '/'))].map((c) => c.charCodeAt(0));
  const written = (all) => `verus://1/${encode(all)}`;
  assert.equal(written(bytes), uri);
  assert.ok(readPayCode(written(bytes)));
  for (const other of [bytes.with(1, 0), bytes.with(1, 24), bytes.with(2, 2), [...bytes, 0], bytes.slice(0, -1)]) assert.throws(() => readPayCode(written(other)));
  const noEnd = invoiceBytes({ address: LIBRARY[1][0], sats: 5, lastBlock: 0, flags: 137 });
  assert.throws(() => readPayCode(written([1, 16, 1, 1, noEnd.length, ...noEnd])), 'marked as one with an end, and it has none');
});

test('there is no code for an address with a typo in it, an amount that is none, or another coin', () => {
  const [address] = LIBRARY[0];
  for (const [to, amountSats, coin] of [[`${address.slice(0, -1)}4`, 1, 'VRSCTEST'], [null, 1, 'VRSCTEST'], ['', 1, 'VRSCTEST'], ['i0OIl', 1, 'VRSCTEST'], [testId('x', 85), 1, 'VRSCTEST'], [address, 0, 'VRSCTEST'], [address, 1.5, 'VRSCTEST'], [address, NaN, 'VRSCTEST'], [address, 1, 'toString'], [address, 1, 'BTC']]) {
    assert.equal(makePayCodes({ address: to, amountSats }, coin), null, `${to} ${amountSats} ${coin}`);
  }
});
