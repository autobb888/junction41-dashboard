import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

// The Verus library is the SDK's build, byte for byte, and shared/ is the SDK's src/sovdata. Neither is edited here:
// scripts/make-verus-glue.mjs copies the first, the SDK's scripts/export-sovdata.mjs the second.
const read = (name) => fs.readFileSync(new URL(name, import.meta.url));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('the WebAssembly file is the pinned build', () => {
  assert.equal(sha256(read('veruszsupport_bg.wasm')), 'c13568dde37dce899f24dbb5dd19d90bf1c8a077311e08d63454f7864d34da4b');
});

test('verusGlue.js is the pinned glue in a wrapper, and nothing else', () => {
  const [, head, glue, tail] = read('verusGlue.js').toString().match(/^((?:.*\n){2})([^]*)(\}\n)$/);
  assert.equal(head, '// Made by scripts/make-verus-glue.mjs: do not edit.\nexport function runGlue(exports, require, module, __dirname) {\n');
  assert.equal(tail, '}\n');
  assert.equal(sha256(glue), '30059450ca6b03f8333ad4bc6e819681c0e3a0590e0064cdf46a78fa043a6718');
});

test('shared/ holds the files SOURCE.json names, unchanged, and no other', () => {
  const { files } = JSON.parse(read('shared/SOURCE.json'));
  const there = fs.readdirSync(new URL('shared/', import.meta.url)).filter((name) => name !== 'SOURCE.json');
  assert.ok(there.length > 0);
  assert.deepEqual(Object.fromEntries(there.map((name) => [name, sha256(read(`shared/${name}`))])), files);
});
