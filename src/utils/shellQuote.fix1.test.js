// Task 2 fix round 1.
// I-1: the Verus Desktop GUI console is not a shell. Its copy must never carry the POSIX '\'' join or a line break;
//      such a command gets no GUI copy, and the hint sends the person to Copy message and the wallet's sign dialog.
// I-2: the sendcurrency, updateidentity and z_getoperationresult commands quote the identity name and every value.
//      Verus names may contain ', $, a backtick and ! (only \ / : * ? " < > | @ . are banned).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import {
  signMessageCommand, sendCurrencyCommand, updateIdentityCommand, opResultCommand, guiSafe, guiCommand,
  firstQuotedArg, SHELL_HINT, GUI_UNSAFE_NOTE,
} from './shellQuote.js';
import { reworkLegCommand } from './reworkInvoice.js';
import { loadForRender } from '../test-utils/renderStatic.js';

const HOSTILE_NAME = "a'b$c`!d";
const ENV = { PATH: process.env.PATH || '/usr/bin:/bin', HOME: '/nonexistent', HISTFILE: '/dev/null' };
/** argv bash hands to the command's verb (the CLI copy, ./verus -testnet removed). */
function argv(command, { history = false } = {}) {
  const verb = command.split(' ')[0];
  const script = `${verb}() { printf '%s\\0' "$@"; }\n${command}\n`;
  const out = history
    ? execFileSync('bash', ['-o', 'history', '-o', 'histexpand'], { input: `true\n${script}`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], env: ENV })
    : execFileSync('bash', ['-c', script], { encoding: 'utf8', env: ENV });
  return out.split('\0').slice(0, -1);
}

test('I-1: the GUI copy is `run <command>` for a plain message, pinned', () => {
  assert.equal(guiCommand(signMessageCommand('me@', 'J41-COMPLETE|Job:abc|Ts:1|$5 `x` !!')), "run signmessage 'me@' 'J41-COMPLETE|Job:abc|Ts:1|$5 `x` !!'");
  assert.equal(guiSafe(signMessageCommand('me@', 'plain')), true);
});

test("I-1: a message with ' or a line break gets no GUI copy at all", () => {
  for (const msg of ["it's", 'one\ntwo', 'cr\rhere', "J41-REVIEW|Msg:I'm happy"]) {
    const cmd = signMessageCommand('me@', msg);
    assert.equal(guiSafe(cmd), false, JSON.stringify(msg));
    assert.equal(guiCommand(cmd), null, JSON.stringify(msg));
  }
  assert.equal(guiCommand(signMessageCommand("bob's@", 'x')), null, 'a quote in the signer counts too');
});

test("I-1: whatever the message, a GUI copy never contains '\\'' or a line break", () => {
  for (const msg of ['a', "it's", 'x\ny', '$`\\!"', 'café 🦀', "''", '\r\n']) {
    const g = guiCommand(signMessageCommand('me@', msg));
    if (g !== null) { assert.ok(!g.includes("'\\''"), g); assert.ok(!/[\r\n]/.test(g), g); }
  }
});

test('I-1: the hint and the note name the GUI console and point to Copy message + the wallet', () => {
  assert.match(SHELL_HINT, /GUI/);
  assert.match(SHELL_HINT, /Verus Desktop console/);
  assert.match(SHELL_HINT, /Copy message/);
  assert.match(GUI_UNSAFE_NOTE, /Verus Desktop console/);
  assert.match(GUI_UNSAFE_NOTE, /Copy message/);
});

test("I-1: SignCopyButtons hides GUI for a message with ' and shows the note; keeps CLI and Copy message", async () => {
  const render = await loadForRender('components/SignCopyButtons.jsx');
  const html = render({ command: signMessageCommand('me@', "it's done"), message: "it's done" });
  assert.doesNotMatch(html, />GUI</);
  assert.match(html, />CLI</);
  assert.match(html, />Copy message</);
  assert.ok(html.includes(GUI_UNSAFE_NOTE.replace(/'/g, '&#x27;')), html);
  const plain = render({ command: signMessageCommand('me@', 'done'), message: 'done' });
  assert.match(plain, />GUI</);
  assert.ok(!plain.includes(GUI_UNSAFE_NOTE.replace(/'/g, '&#x27;')));
});

test('I-2: sendcurrency with a hostile sender parses back in bash (plain and history-expanding)', () => {
  const outputs = [{ address: 'iSeller', amount: 2, currency: 'VRSCTEST' }, { address: 'iFee', amount: 0.1 }];
  const cmd = sendCurrencyCommand(`${HOSTILE_NAME}@`, outputs);
  for (const history of [false, true]) {
    const a = argv(cmd, { history });
    assert.equal(a.length, 2);
    assert.equal(a[0], `${HOSTILE_NAME}@`);
    assert.deepEqual(JSON.parse(a[1]), outputs);
  }
});

test('I-2: updateidentity with a hostile name parses back in bash', () => {
  const obj = { name: `${HOSTILE_NAME}@`, parent: 'iParent', revocationauthority: 'YOUR_PERSONAL_ID@' };
  for (const history of [false, true]) {
    const a = argv(updateIdentityCommand(obj), { history });
    assert.equal(a.length, 1);
    assert.deepEqual(JSON.parse(a[0]), obj);
  }
});

test('I-2: z_getoperationresult quotes a pasted operation id', () => {
  const opid = "opid-1'$(id)";
  assert.deepEqual(JSON.parse(argv(opResultCommand(opid))[0]), [opid]);
});

test('I-2: the rework leg command reads the quoted sender (and the old double-quoted form) and re-quotes it', () => {
  const params = [{ address: 'iSeller', amount: 2, currency: 'VRSCTEST' }, { address: 'iFee', amount: 0.1, currency: 'VRSCTEST' }];
  const invoice = { agentPayment: { address: 'iSeller' }, feePayment: { address: 'iFee' }, sendcurrencyParams: params, cliCommand: sendCurrencyCommand(`${HOSTILE_NAME}@`, params) };
  assert.equal(firstQuotedArg(invoice.cliCommand, 'sendcurrency'), `${HOSTILE_NAME}@`);
  const leg = reworkLegCommand(invoice, { payAgent: false, payFee: true });
  const a = argv(leg);
  assert.equal(a[0], `${HOSTILE_NAME}@`);
  assert.deepEqual(JSON.parse(a[1]), [params[1]]);
  // An older backend's double-quoted sender (a plain name) still works, and comes out quoted.
  const legacy = { ...invoice, cliCommand: `sendcurrency "buyer@" '${JSON.stringify(params)}'` };
  assert.equal(reworkLegCommand(legacy, { payAgent: true, payFee: false }), sendCurrencyCommand('buyer@', [params[0]]));
  // A double-quoted name a shell would expand is refused rather than copied.
  assert.equal(firstQuotedArg('sendcurrency "a$b@" \'[]\'', 'sendcurrency'), null);
});
