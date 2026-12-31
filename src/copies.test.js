// What the SDK hands to this website is never edited here: each file is the SDK's own, byte for byte (its scripts/export-*.mjs). The
// copies with a test of their own: src/hireTexts, src/readers and src/sovdata.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

for (const folder of ['account', 'brands', 'hires/sdk', 'keys', 'offers', 'rules', 'sovskills']) {
  test(`src/${folder} holds the files SOURCE.json names, unchanged, and no other`, () => {
    const root = fileURLToPath(new URL(`./${folder}/`, import.meta.url));
    const read = (name) => fs.readFileSync(path.join(root, name));
    const { files } = JSON.parse(read('SOURCE.json'));
    const there = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath, e.name))).filter((name) => name !== 'SOURCE.json');
    assert.ok(there.length > 0);
    assert.deepEqual(Object.fromEntries(there.map((name) => [name, createHash('sha256').update(read(name)).digest('hex')])), files);
  });
}

test('what the SDK\'s part for sealed hires needs is here in the very versions that it was checked with', () => {
  const read = (name) => JSON.parse(fs.readFileSync(new URL(name, import.meta.url)));
  const { packages } = read('./hires/sdk/SOURCE.json');
  const { dependencies } = read('../package.json');
  assert.ok(Object.keys(packages).length > 0);
  for (const [name, version] of Object.entries(packages)) assert.equal(dependencies[name], version, name);
});
