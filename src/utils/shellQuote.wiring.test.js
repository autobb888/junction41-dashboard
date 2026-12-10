// Task 2: a pure quoting helper can be perfect and uncalled. This pins the callers: no source file builds a
// signmessage command with its own quotes (every one goes through signMessageCommand), and SignCopyButtons shows
// the shell hint and a "Copy message" button beside a signing command.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadForRender } from '../test-utils/renderStatic.js';
import { SHELL_HINT } from './shellQuote.js';

const SRC = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'test-utils' || e.name === 'test-fixtures' ? [] : walk(p);
    // shellQuote.js is the one place that writes the command.
    return /\.(jsx?|mjs)$/.test(e.name) && !/\.test\.js$/.test(e.name) && e.name !== 'shellQuote.js' ? [p] : [];
  });
}

test('no source file quotes a signmessage, sendcurrency, updateidentity, z_getoperationresult or verifysignature command by hand', () => {
  const hits = walk(SRC).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n')
    .map((l, i) => `${path.relative(SRC, f)}:${i + 1}: ${l.trim()}`)
    // `signmessage "…"`, `signmessage '…'`, `signmessage {…}` or `signmessage ${…}`; a bare 'signmessage ' literal is fine.
    // Fix round 1 (I-2): sendcurrency, updateidentity, z_getoperationresult and verifysignature too.
    .filter((l) => /(signmessage|sendcurrency|updateidentity|z_getoperationresult|verifysignature)\s+(\\?["']|\{|\$\{(?!shellQuote\())(?![),])/.test(l.slice(l.indexOf(': ') + 2))));
  assert.deepEqual(hits, []);
});

test('every file that shows a signmessage command imports signMessageCommand', () => {
  const users = walk(SRC).filter((f) => /signMessageCommand\(|signCommand\(/.test(fs.readFileSync(f, 'utf8')));
  assert.ok(users.length >= 15, `expected the signing surfaces to use the helper, found ${users.length}`);
  for (const f of users) {
    const src = fs.readFileSync(f, 'utf8');
    if (/utils\/shellQuote\.js$/.test(f)) continue;
    assert.match(src, /from '(\.\.\/|\.\/)+(utils\/)?(shellQuote|authenticityStatement)(\.js)?'/, path.relative(SRC, f));
  }
});

test('SignCopyButtons: a signing command gets the shell hint, CLI and GUI copies, and Copy message when given the message', async () => {
  const render = await loadForRender('components/SignCopyButtons.jsx');
  const html = render({ command: "signmessage 'me@' 'paid $5'", message: 'paid $5' });
  assert.ok(html.includes(SHELL_HINT.replace(/'/g, '&#x27;')), html);
  assert.match(html, />GUI</);
  assert.match(html, />CLI</);
  assert.match(html, />Copy message</);
  // Without the message there is no Copy message button, but the hint stays.
  const bare = render({ command: "signmessage 'me@' 'x'" });
  assert.ok(!bare.includes('>Copy message<') && bare.includes('bash/zsh'), bare);
});

test('SignCopyButtons: a non-signing command (sendcurrency) gets no shell hint', async () => {
  const render = await loadForRender('components/SignCopyButtons.jsx');
  const html = render({ command: 'sendcurrency "me@" \'[]\'' });
  assert.ok(!html.includes('bash/zsh'), html);
  assert.ok(!html.includes('Copy message'), html);
});

// Task 6 (T2 parked minors): the GUI note points at Copy message, which only a signing command has; and no command
// renders nothing rather than `./verus -testnet null`.
test('SignCopyButtons: a sendcurrency command the GUI cannot take gets no GUI copy and no Copy-message note', async () => {
  const render = await loadForRender('components/SignCopyButtons.jsx');
  const html = render({ command: "sendcurrency 'o'\\''brien@' '[]'" });
  assert.ok(!html.includes('>GUI<'), html);
  assert.ok(html.includes('>CLI<'), html);
  assert.ok(!html.includes('Copy message') && !html.includes('console can'), html);
  // A signing command the GUI cannot take still says why and offers Copy message.
  const sign = render({ command: "signmessage 'me@' 'it'\\''s'", message: "it's" });
  assert.ok(sign.includes('console can') && sign.includes('>Copy message<'), sign);
});

test('SignCopyButtons: a missing command renders nothing', async () => {
  const render = await loadForRender('components/SignCopyButtons.jsx');
  for (const command of [null, undefined, '', '  ']) assert.equal(render({ command }), '', String(command));
});
