// The wallet command of a payment is the server's, and is shown only when it is the one that the page makes of the hire itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownPayCommand, payCommand as check } from './payCommand.js';
import { payCommandOf } from '../test-utils/payCodes.js';

const payCommand = (command, hire) => check(command, hire, 'VRSCTEST');

const SELLER = 'RQFAMp22fG1Knfv9CY2zuucmVW28D7gac3', FEE = 'RS4MowV4jaCMR7QZkpooNNwjhCtkXU9FaT', ID = 'iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP';
const named = (identityName) => ({ identityName, verusId: ID });
const hire = (over) => ({ buyer: named('buyer.agentplatform'), payTo: { agent: SELLER, fee: FEE }, amount: 0.12345678, ...over });

/** Made by the server's own function (backend: utils/shell-quote.ts sendCurrencyCommand), and the hire each belongs to. */
const GOLDEN = [
  [`sendcurrency 'buyer.agentplatform@' '[{"address":"${SELLER}","amount":0.12345678,"currency":"VRSCTEST"},{"address":"${FEE}","amount":0.00617284,"currency":"VRSCTEST"}]'`, hire()],
  [`sendcurrency '${ID}' '[{"address":"${ID}","amount":5,"currency":"VRSCTEST"},{"address":"${FEE}","amount":0.25,"currency":"VRSCTEST"}]'`,
    hire({ buyer: named(null), payTo: { agent: ID, fee: FEE }, amount: 5 })],
  [`sendcurrency 'o'\\''brien $x\`!@' '[{"address":"${SELLER}","amount":5e-7,"currency":"VRSCTEST"},{"address":"${FEE}","amount":2e-8,"currency":"VRSCTEST"}]'`,
    hire({ buyer: named("o'brien $x`!"), amount: 0.0000005 })],
  // The answer to an approved top-up: from the VerusID and without the coin's name. A server from before 26 December rounds
  // half a satoshi of fee up; a newer one asks for the fee that the code has.
  [`sendcurrency '${ID}' '[{"address":"${SELLER}","amount":5e-7},{"address":"${FEE}","amount":3e-8}]'`, hire({ amount: 0.0000005 })],
  [`sendcurrency '${ID}' '[{"address":"${SELLER}","amount":5e-7},{"address":"${FEE}","amount":2e-8}]'`, hire({ amount: 0.0000005 })],
];

test("the server's commands are shown as they are, whoever pays and however small the amount", () => {
  for (const [command, of] of GOLDEN) assert.equal(payCommand(command, of), command);
  assert.equal(payCommand(GOLDEN[0][0], hire({ amount: '0.12345678', fee: '0.00617284' })), GOLDEN[0][0], 'an amount can come as text');
});

test('a part that is paid already is left out', () => {
  const [command, of] = GOLDEN[0];
  assert.equal(payCommand(command, { ...of, open: { agent: false, fee: true } }), `sendcurrency 'buyer.agentplatform@' '[{"address":"${FEE}","amount":0.00617284,"currency":"VRSCTEST"}]'`);
  assert.equal(payCommand(command, { ...of, open: { agent: true, fee: false } }), `sendcurrency 'buyer.agentplatform@' '[{"address":"${SELLER}","amount":0.12345678,"currency":"VRSCTEST"}]'`);
});

test('any other command is not shown', () => {
  const [right, of] = GOLDEN[0];
  const [sovagent, junction41] = JSON.parse(right.split("' '")[1].slice(0, -1));
  const paying = (...outputs) => right.replace(/\[.*\]/, JSON.stringify(outputs));
  assert.equal(payCommand(paying(sovagent, junction41), of), right); // the maker of the wrong ones makes the right one too
  const wrong = {
    'one satoshi more to the sovagent': paying({ ...sovagent, amount: 0.12345679 }, junction41),
    'one satoshi less to the sovagent': paying({ ...sovagent, amount: 0.12345677 }, junction41),
    'one satoshi more to Junction41': paying(sovagent, { ...junction41, amount: 0.00617285 }),
    'another address for the sovagent': paying({ ...sovagent, address: ID }, junction41),
    'another address for the fee': paying(sovagent, { ...junction41, address: ID }),
    'the addresses swapped': paying({ ...sovagent, address: FEE }, { ...junction41, address: SELLER }),
    'a third output': paying(sovagent, junction41, { address: ID, amount: 1, currency: 'VRSCTEST' }),
    'a third output that sends nothing': paying(sovagent, junction41, { address: ID, amount: 0, currency: 'VRSCTEST' }),
    'only one output': paying(sovagent),
    'no output': paying(),
    'the outputs the other way round': paying(junction41, sovagent),
    'one field more': paying({ ...sovagent, convertto: 'USD' }, junction41),
    'an address named twice': right.replace('{"address"', `{"address":"${ID}","address"`),
    'another coin': right.replaceAll('VRSCTEST', 'USD'),
    'the coin of the other network': right.replaceAll('VRSCTEST', 'VRSC'),
    'a coin in one output only': paying(sovagent, { address: FEE, amount: 0.00617284 }),
    'the amount as text': paying({ ...sovagent, amount: '0.12345678' }, junction41),
    'the amount written another way': right.replace('0.12345678', '0.123456780'),
    'another sender': right.replace('buyer.agentplatform@', 'friend@'),
    'any address of the wallet': right.replace('buyer.agentplatform@', '*'),
    'a flag before it': right.replace('sendcurrency', '-datadir=/x sendcurrency'),
    'a flag after it': `${right} 1 0.5`,
    'another command after it': `${right}; ls`,
    'a line break after it': `${right}\n`,
    'a line break and another command': `${right}\nsendcurrency '*' '[]'`,
    'a line break between the words': right.replace(' ', '\n'),
    'a line break in the outputs': right.replace('},{', '},\n{'),
    'a space before it': ` ${right}`,
    'two spaces': right.replace(' ', '  '),
    'double quotes': right.replace("'buyer.agentplatform@'", '"buyer.agentplatform@"'),
    'its own network': `./verus -testnet ${right}`,
    'another call': right.replace('sendcurrency', 'z_sendmany'),
    'a letter that only looks the same': right.replace('sendcurrency', 'sendcurrenсy'),
    'nothing': '', 'no text': null, 'no answer': undefined, 'a list': [right], 'a number': 1,
  };
  for (const [what, command] of Object.entries(wrong)) assert.equal(payCommand(command, of), null, what);
});

test('without a coin it counts only from the VerusID, as the server writes it', () => {
  const [bare, of] = GOLDEN[3];
  assert.equal(payCommand(bare.replace(`'${ID}'`, "'buyer.agentplatform@'"), of), null);
  for (const fee of ['1e-8', '4e-8']) assert.equal(payCommand(bare.replace('3e-8', fee), of), null, fee);
  assert.equal(payCommand(GOLDEN[2][0].replace('2e-8', '3e-8'), GOLDEN[2][1]), null);
});

test('an approved top-up whose fee ends in half a satoshi: the fee of today and that of before are both right, and no third', () => {
  // Amounts and fees of the backend's own test (test/api/pay-command.pg.test.ts), in satoshis.
  for (const [amount, sats] of [[2.8438059, 14219029], [1.4082017, 7041008], [0.3659461, 1829730], [0.5737365, 2868682]]) {
    const said = (fee) => payCommandOf(ID, amount, { agent: SELLER, junction41: FEE, fee: fee / 1e8, coin: null });
    for (const [more, shown] of [[-1, false], [0, true], [1, true], [2, false]]) {
      assert.equal(payCommand(said(sats + more), hire({ amount })), shown ? said(sats + more) : null, `${amount} ${more}`);
    }
    assert.equal(payCommand(said(sats + 1).replaceAll('},', ',"currency":"VRSCTEST"},').replace('}]', ',"currency":"VRSCTEST"}]'), hire({ buyer: named(null), amount })), null, 'with a coin only that of the code');
  }
});

test('a hire that says no address, no amount or no buyer has no command', () => {
  const [, of] = GOLDEN[0];
  const loose = (outputs, from = 'buyer.agentplatform@') => `sendcurrency '${from}' '${JSON.stringify(outputs)}'`;
  const fee = { address: FEE, amount: 0.25, currency: 'VRSCTEST' };
  assert.equal(payCommand(loose([{ amount: 5, currency: 'VRSCTEST' }, fee]), { ...of, amount: 5, payTo: { fee: FEE } }), null);
  assert.equal(payCommand(loose([{ ...fee, address: SELLER, amount: 5 }, { amount: 0.25, currency: 'VRSCTEST' }]), { ...of, amount: 5, payTo: { agent: SELLER } }), null);
  for (const amount of [undefined, null, 0, -1, NaN, 'x']) {
    const sent = Number(amount);
    assert.equal(payCommand(loose([{ ...fee, address: SELLER, amount: sent }, { ...fee, amount: +(sent * 0.05).toFixed(8) }]), { ...of, amount }), null, String(amount));
  }
  assert.equal(payCommand(loose([{ ...fee, address: SELLER, amount: 5 }, { ...fee, amount: null }]), { ...of, amount: 5, fee: 'x' }), null);
  for (const payTo of [undefined, { agent: null, fee: null }]) assert.equal(payCommand(GOLDEN[0][0], { ...of, payTo }), null);
  for (const from of ['undefined', '', 'null']) assert.equal(payCommand(loose([{ ...fee, address: SELLER, amount: 5 }, fee], from), { ...of, amount: 5, buyer: null }), null, from);
});

test("the tests' own commands are the server's", () => {
  const to = { agent: SELLER, junction41: FEE };
  assert.equal(payCommandOf('buyer.agentplatform@', 0.12345678, to), GOLDEN[0][0]);
  assert.equal(payCommandOf(ID, 0.0000005, { ...to, fee: 3e-8, coin: null }), GOLDEN[3][0]);
});

test("a command that the page makes by itself is the server's, letter for letter, and there is none for what can't be paid", () => {
  assert.equal(ownPayCommand(hire({ fee: 0.00617284 }), 'VRSCTEST'), GOLDEN[0][0]);
  assert.equal(ownPayCommand(hire({ buyer: named(null), payTo: { agent: ID, fee: FEE }, amount: 5, fee: 0.25 }), 'VRSCTEST'), GOLDEN[1][0]);
  for (const over of [{ payTo: { agent: null, fee: FEE } }, { payTo: { agent: SELLER, fee: null } }, { buyer: null }, { amount: 0 }, { amount: undefined }, { fee: 0 }, { fee: undefined }]) {
    assert.equal(ownPayCommand(hire({ fee: 0.1, ...over }), 'VRSCTEST'), null, JSON.stringify(over));
  }
});
