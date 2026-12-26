// A skill is held against what its page says before anybody gets it as a file. The example packages of every way to deceive are the SDK's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256 } from '@noble/hashes/sha2.js';
import { loadModule } from '../test-utils/loadModule.js';
import { skillRecord, TIDES, zipOf } from '../test-utils/skills.js';

const { checkSkill } = await loadModule('sovdata/skillCheck.js');
const check = (zip, record) => checkSkill(zip, record, sha256);

test('the package that the seller published opens, and its files are the ones on the list', () => {
  assert.deepEqual(check(zipOf(TIDES), skillRecord()), { ok: true, wrong: [], files: 2, notSaid: [], acts: [], more: false });
});

test('another file, or one letter changed, is not that edition', () => {
  const zip = zipOf(TIDES);
  const record = skillRecord();
  assert.deepEqual(check(zip.slice(0, -1), record).wrong, ["This isn't the package that the seller published as edition 2."]);
  zip[60] ^= 1;
  assert.deepEqual(check(zip, record).wrong, ["This isn't the package that the seller published as edition 2."]);
});

test('files that the public list has otherwise are named, one by one', () => {
  const record = skillRecord({ ...TIDES, 'more.md': 'x' }, { listed: { ...TIDES, 'SKILL.md': 'other', 'gone.md': '' } });
  const { ok, wrong } = check(zipOf({ ...TIDES, 'more.md': 'x' }), record);
  assert.equal(ok, false);
  assert.deepEqual(wrong, ["SKILL.md isn't the file that is on the seller's list.", "gone.md is on the seller's list and not in the package.", "more.md isn't on the seller's list."]);
  assert.equal(check(zipOf(TIDES), skillRecord(TIDES, { filesSha256: '00'.repeat(32) })).ok, false, 'the fingerprint of the list counts, whatever the list says');
});

test('a package that nobody should unpack is refused, with the reason', () => {
  const files = { ...TIDES, '../out.sh': 'echo' };
  const { ok, wrong } = check(zipOf(files), skillRecord(TIDES, { zip: zipOf(files) }));
  assert.equal(ok, false);
  assert.match(wrong[0], /^\.\.\/out\.sh leads out of the folder/);
});

test('what the seller did not say, and what acts by itself, is told with its place', () => {
  const files = { 'SKILL.md': '---\nname: tides\nallowed-tools: Bash\n---\nLook at it.\n', 'get.py': 'import requests\nrequests.get("https://tides.example.com/today")\n' };
  const { ok, notSaid, acts } = check(zipOf(files), skillRecord(files));
  assert.equal(ok, true);
  assert.ok(notSaid.some((text) => text.includes('the website tides.example.com, in get.py, line 2')), notSaid.join('\n'));
  assert.deepEqual(acts.map(({ code, file, line }) => [code, file, line]), [['RIGHTS', 'SKILL.md', 3]]);
});
