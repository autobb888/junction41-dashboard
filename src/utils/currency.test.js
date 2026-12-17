import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addAmounts, amountText } from './currency.js';

test('two amounts are added digit by digit, never as rounded numbers', () => {
  for (const [a, b, sum] of [
    ['0.214', '0.0107', '0.2247'], ['0.1', '0.2', '0.3'], ['1.5', '0.5', '2'], ['0.00065', '0.0000325', '0.0006825'], ['5', '0', '5'],
    ['0.00000001', '0.00000001', '0.00000002'], ['9007199254740993', '0.00000001', '9007199254740993.00000001'], ['0.9999', '0.0001', '1'], ['10', '20', '30'],
  ]) {
    assert.equal(addAmounts(a, b), sum);
    assert.equal(addAmounts(b, a), sum);
  }
});

test('an amount prints all its digits, however small it is', () => {
  for (const [amount, text] of [[0.0214, '0.0214'], [4, '4'], ['0.10', '0.10'], [1e-7, '0.0000001'], [0.00000012, '0.00000012'], ['0.00000012', '0.00000012'], [0, '0']]) assert.equal(amountText(amount), text);
});
