import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reworkPayment, reworkLegCommand, isReworkExtension } from './reworkInvoice.js';
import * as reworkInvoice from './reworkInvoice.js';

// WS5: a priced rework is paid before it starts.

const inv = { extensionId: 'e1', amount: 2, fee: 0.1, status: 'approved', legsRecorded: { agent: false, fee: false }, awaitingConfirmation: false };

test('the buyer of a rework job with an unpaid invoice gets the pay step for both legs', () => {
  assert.deepEqual(reworkPayment({ status: 'rework', reworkInvoice: inv }, true),
    { extensionId: 'e1', amount: 2, fee: 0.1, total: 2.1, payAgent: true, payFee: true, confirming: false, late: false });
});

test('no panel for the seller, a paid or missing invoice, or a job out of rework', () => {
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: inv }, false), null);
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: { ...inv, status: 'paid' } }, true), null);
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: null }, true), null);
  assert.equal(reworkPayment({ status: 'disputed', reworkInvoice: inv }, true), null);
  assert.equal(reworkPayment(null, true), null);
});

test('a malformed amount never shows a payable panel', () => {
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: { ...inv, amount: 'x' } }, true), null);
  assert.equal(reworkPayment({ status: 'rework', reworkInvoice: { ...inv, amount: 0 } }, true), null);
});

test('I5: a late payment (unpaid) or both legs recorded is "confirming": no pay step', () => {
  const late = reworkPayment({ status: 'rework', reworkInvoice: { ...inv, status: 'unpaid', awaitingConfirmation: true } }, true);
  assert.equal(late.confirming, true);
  assert.equal(late.payAgent || late.payFee, false);
  const both = reworkPayment({ status: 'rework', reworkInvoice: { ...inv, legsRecorded: { agent: true, fee: true }, awaitingConfirmation: true } }, true);
  assert.equal(both.confirming, true);
  assert.equal(both.payAgent || both.payFee, false);
});

test('I5: one leg recorded → pay only the missing leg (never the recorded one again)', () => {
  const r = reworkPayment({ status: 'rework', reworkInvoice: { ...inv, legsRecorded: { agent: true, fee: false }, awaitingConfirmation: true } }, true);
  assert.deepEqual([r.confirming, r.payAgent, r.payFee], [false, false, true]);
  const f = reworkPayment({ status: 'rework', reworkInvoice: { ...inv, legsRecorded: { agent: false, fee: true }, awaitingConfirmation: true } }, true);
  assert.deepEqual([f.confirming, f.payAgent, f.payFee], [false, true, false]);
});

test('I5: an invoice from an older backend (no legsRecorded) is treated as nothing recorded', () => {
  // Final fix wave (lane C M6): build the old shape without unused bindings (no-unused-vars).
  const old = Object.fromEntries(Object.entries(inv).filter(([k]) => k !== 'legsRecorded' && k !== 'awaitingConfirmation'));
  assert.deepEqual(reworkPayment({ status: 'rework', reworkInvoice: old }, true).payAgent, true);
});

const extInvoice = {
  agentPayment: { address: 'iSeller', amount: 2 },
  feePayment: { address: 'iFee', amount: 0.1 },
  currency: 'VRSCTEST',
  sendcurrencyParams: [{ address: 'iSeller', amount: 2, currency: 'VRSCTEST' }, { address: 'iFee', amount: 0.1, currency: 'VRSCTEST' }],
  cliCommand: `sendcurrency "buyer@" '[{"address":"iSeller","amount":2,"currency":"VRSCTEST"},{"address":"iFee","amount":0.1,"currency":"VRSCTEST"}]'`,
};

test('I5: the command pays only the legs still missing', () => {
  assert.equal(reworkLegCommand(extInvoice, { payAgent: true, payFee: true }), extInvoice.cliCommand);
  // Re-quoted with shellQuote (Task 2 fix round 1, I-2), from the older double-quoted form as well.
  assert.equal(reworkLegCommand(extInvoice, { payAgent: false, payFee: true }), `sendcurrency 'buyer@' '[{"address":"iFee","amount":0.1,"currency":"VRSCTEST"}]'`);
  assert.equal(reworkLegCommand(extInvoice, { payAgent: true, payFee: false }), `sendcurrency 'buyer@' '[{"address":"iSeller","amount":2,"currency":"VRSCTEST"}]'`);
  assert.equal(reworkLegCommand(extInvoice, { payAgent: false, payFee: false }), null);
});

// Task 8 fix round 1 (M6): reworkPayBody sent one txid as both legs; the pay body is utils/legPay.legPayBody now.
test('M6: reworkPayBody is gone (one txid is never sent as both legs)', () => {
  assert.equal(reworkInvoice.reworkPayBody, undefined);
});

test('minor: the "first approved extension" fallbacks skip rework invoices', () => {
  assert.equal(isReworkExtension({ id: 'e', kind: 'rework' }), true);
  assert.equal(isReworkExtension({ id: 'e', kind: 'extension' }), false);
  assert.equal(isReworkExtension({ id: 'e' }), false);
});

test('minor: both JobActions fallbacks and the rework pay body are wired', () => {
  const src = readFileSync(new URL('../components/JobActions.jsx', import.meta.url), 'utf8');
  // Fix round 1 (M7): the pay fallback filters the approved non-rework extensions and refuses more than one.
  assert.equal((src.match(/extList\.data\?\.find\(/g) || []).length, 0, 'no first-match guess');
  const fallbacks = src.match(/\(extList\.data \|\| \[\]\)\.filter\(e => [^)]*\)/g) || [];
  assert.equal(fallbacks.length, 2, fallbacks.join('\n'));
  for (const f of fallbacks) assert.match(f, /e\.status === 'approved' && !isReworkExtension\(e\)/);
  assert.equal((src.match(/if \(approved\.length > 1\) \{ setError\(LEG_COPY\.moreThanOne\); return false; \}/g) || []).length, 2);
  // Follow-up Task 8: the rework panel offers only its open legs (LegPayPanel open=…) and sends what legPayBody built.
  // Fix round 1 (I4): a half-paid extension (resume) opens on the legs not yet recorded.
  assert.match(src, /open=\{rework \? \{ agent: rework\.payAgent, fee: rework\.payFee \} : resume \? openFromRecorded\(resume\.legsRecorded\) : \{ agent: true, fee: true \}\}/);
  assert.match(src, /const submitLegPayment = async \(body\) => \{[\s\S]*?body: JSON\.stringify\(body\),/);
  assert.match(src, /if \(rework\?\.confirming\) \{/);
  assert.match(src, /const payCommand = rework \? reworkLegCommand\(invoice, rework\) : \(invoice\?\.cliCommand \|\| null\);/);
  // Task 6: the pay panel shows payCommand, or PAY_COMMAND_MISSING when it is null.
  assert.match(src, /\{resumeOwed \? null : payCommand \? \([\s\S]*?<SignCopyButtons command=\{payCommand\} \/>[\s\S]*?\{PAY_COMMAND_MISSING\}/);
});
