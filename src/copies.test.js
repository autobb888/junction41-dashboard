// What the SDK hands to this website is never edited here: each file is the SDK's own, byte for byte (its scripts/export-*.mjs). The
// copies with a test of their own: src/hireTexts, src/readers and src/sovdata.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

for (const folder of ['brands', 'offers', 'rules', 'sovskills']) {
  test(`src/${folder} holds the files SOURCE.json names, unchanged, and no other`, () => {
    const read = (name) => fs.readFileSync(new URL(`./${folder}/${name}`, import.meta.url));
    const { files } = JSON.parse(read('SOURCE.json'));
    const there = fs.readdirSync(new URL(`./${folder}/`, import.meta.url), { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name !== 'SOURCE.json').map((e) => e.name);
    assert.ok(there.length > 0);
    assert.deepEqual(Object.fromEntries(there.map((name) => [name, createHash('sha256').update(read(name)).digest('hex')])), files);
  });
}
