import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

// The signed texts of a hire are the SDK's own files, byte for byte (its scripts/export-hire-texts.mjs and
// export-sealed-hire.mjs). They are never edited here: a text that differs by one letter is a signature that nobody takes.
const read = (name) => fs.readFileSync(new URL(name, import.meta.url));

for (const folder of ['signing', 'sealed-hire/format']) {
  test(`${folder}/ holds the files SOURCE.json names, unchanged, and no other`, () => {
    const { files } = JSON.parse(read(`${folder}/SOURCE.json`));
    const there = fs.readdirSync(new URL(`${folder}/`, import.meta.url)).filter((name) => name !== 'SOURCE.json');
    assert.ok(there.length > 0);
    assert.deepEqual(Object.fromEntries(there.map((name) => [name, createHash('sha256').update(read(`${folder}/${name}`)).digest('hex')])), files);
  });
}
