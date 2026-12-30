// Task 2 (authenticity follow-ups): every copy-paste signing command the dashboard shows quotes its arguments
// POSIX-safely, so the shell hands verus the exact bytes the server verifies. The proof is a real shell: each
// hostile string goes through `bash -c`, a history-expanding bash (as typed at a prompt) and POSIX `sh`, and
// must come back byte for byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { shellQuote, sendFromAnyCommand, signMessageCommand, SHELL_HINT } from './shellQuote.js';

const HOSTILE = {
  dollar: 'Amt:$5 $HOME ${PATH} $(id)',
  backtick: 'run `id` now',
  backslash: 'C:\\path\\n\\\\ end\\',
  bang: 'great job!! !! !-1 !$',
  single: "it's Bob's 'quoted' ''",
  double: 'say "hi" ""',
  newline: 'line one\nline two\n',
  nonAscii: 'café ünïcødé 日本語 🦀',
  everything: "J41-REVIEW|$x|`y`|\\z|!!|'q'|\"d\"|\nnext|é🦀",
  empty: '',
};
const ENV = { PATH: process.env.PATH || '/usr/bin:/bin', HOME: '/nonexistent', HISTFILE: '/dev/null' };
const viaShell = (shell, script) => execFileSync(shell, ['-c', script], { encoding: 'utf8', env: ENV });
// `bash -c` never expands `!`; a prompt does. Script on stdin with history + histexpand reproduces the prompt.
const viaHistoryBash = (line) => execFileSync('bash', ['-o', 'history', '-o', 'histexpand'], {
  input: `true\n${line}\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], env: ENV,
});

for (const [name, s] of Object.entries(HOSTILE)) {
  test(`shellQuote round trips through bash, history-expanding bash and sh: ${name}`, () => {
    assert.equal(viaShell('bash', `printf %s ${shellQuote(s)}`), s, 'bash -c');
    assert.equal(viaHistoryBash(`printf %s ${shellQuote(s)}`), s, 'bash with history expansion');
    assert.equal(viaShell('sh', `printf %s ${shellQuote(s)}`), s, 'sh');
  });
}

test("an embedded ' is written as '\\''", () => {
  assert.equal(shellQuote("a'b"), "'a'\\''b'");
});

test('the CLI command (./verus -testnet + signmessage) parses into exactly [signmessage, signer, message]', () => {
  for (const [name, msg] of Object.entries(HOSTILE)) {
    const cmd = signMessageCommand("bob's$id@", msg);
    assert.ok(cmd.startsWith('signmessage '), name);
    const cli = `./verus -testnet ${cmd}`; // what SignCopyButtons copies for the terminal
    const out = viaShell('bash', `cd /; verus() { printf '%s\\0' "$@"; }; ${cli.replace('./verus', 'verus')}`);
    assert.deepEqual(out.split('\0').slice(0, -1), ['-testnet', 'signmessage', "bob's$id@", msg], name);
  }
});

test('the hint names the shells the quoting is for, and the fallback', () => {
  assert.match(SHELL_HINT, /bash\/zsh/);
  assert.match(SHELL_HINT, /Windows/);
  assert.match(SHELL_HINT, /Copy message/);
});

test('one payment out of whatever is in the wallet: all digits, the address quoted, and nothing that is no amount', () => {
  assert.equal(sendFromAnyCommand('other@', '0.00000012'), `sendcurrency '*' '[{"address":"other@","amount":0.00000012}]'`);
  assert.equal(sendFromAnyCommand("o'neil@", '5'), `sendcurrency '*' '[{"address":"o'\\''neil@","amount":5}]'`);
  for (const no of ['1e-7', '', '-1', '0.123456789', '1}]', undefined]) assert.throws(() => sendFromAnyCommand('other@', no), /digits/);
});
