// Odd data has one right answer in every program: a value, or refused. The examples are the SDK's (its rules/odd), and here they go through what this website
// itself reads: offers, listings in the older form, and packages of skills. Of a sealed hire it reads nothing, and who runs a sovagent is Junction41's to say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { sha256 } from '@noble/hashes/sha2.js';
import { loadModule } from './test-utils/loadModule.js';
import { profileFormFromDecoded } from './utils/profileUpdate.js';
import { pickerFromTurnaround, sessionMinutesFromTurnaround } from './utils/sessionLength.js';

const { canRead, offerOf, promisesOf } = await loadModule('utils/promises.js');
const { priceNow } = await loadModule('utils/newOrder.js');
const { checkSkill } = await loadModule('sovdata/skillCheck.js');
const { compareNeeds, ordersIn, readPackage } = await loadModule('sovskills/index.ts');

const ODD = new URL('./rules/odd/', import.meta.url);
/** The examples of one folder that have this field. There are at least `least`, so an empty folder isn't a pass. */
function examples(folder, field, least) {
  const all = fs.readdirSync(new URL(folder, ODD)).sort().map((name) => ({ name: `${folder}/${name}`, ...JSON.parse(fs.readFileSync(new URL(`${folder}/${name}`, ODD), 'utf8')) })).filter((o) => field in o);
  assert.ok(all.length >= least, `${folder}: ${all.length} with ${field}`);
  return all;
}
const hashOf = (bytes) => Buffer.from(sha256(bytes)).toString('hex');
const COIN = 'VRSCTEST';

test('one offer is read as it is, or not at all, and it costs what it says', () => {
  for (const { name, what, text, read, hire } of examples('offers', 'read', 55)) {
    const facts = { form: 'offer', value: Buffer.from(text, 'utf8').toString('hex'), termsHash: hashOf(Buffer.from(text, 'utf8')), currency: COIN };
    assert.equal(canRead(offerOf(facts)), read.ok === true, `${name}: ${what}`);
    if (hire) assert.equal(priceNow(facts), hire.isForHire && hire.least !== null ? Number(hire.least) : null, `${name}: ${what}`);
  }
});

test('for how much helpers may be hired is said with both sums, or not at all', () => {
  for (const { name, what, text, helpers } of examples('offers', 'helpers', 5)) {
    const offer = offerOf({ form: 'offer', value: Buffer.from(text, 'utf8').toString('hex'), termsHash: hashOf(Buffer.from(text, 'utf8')) });
    const said = promisesOf({ reads: ['helpers-1', 'job-4'] }, offer, null).lines.filter((line) => /helper/i.test(line));
    assert.equal(said.length, helpers ? 1 : 0, `${name}: ${what}`);
    if (helpers) assert.ok(said[0].includes(`at most ${helpers.perHire} ${COIN} `) && said[0].includes(`at most ${helpers.perDay} a day`), `${name}: ${said[0]}`);
  }
});

test('a listing in the older form costs what the rules read there, or nothing that can be said', () => {
  const wrong = [];
  for (const { name, what, serviceType, pricing, prices } of examples('listings', 'pricing', 19)) {
    const facts = { form: 'entry', value: JSON.stringify({ name: 'it', serviceType, pricing }), currency: COIN };
    const is = priceNow(facts);
    const right = prices.find((p) => p.currency === COIN)?.price ?? null;
    if (is !== right) wrong.push(`${name}: ${what} ${is}, not ${right}`);
  }
  assert.deepEqual(wrong, []);
});

test('the form of a profile starts with the price that buyers pay', () => {
  for (const { name, what, serviceType, pricing, prices } of examples('listings', 'pricing', 19).filter((o) => o.prices.length === 1 && o.pricing.length === 1)) {
    const [listing] = profileFormFromDecoded({ '(agent.services)': [{ name: 'it', serviceType, pricing }] }).services;
    assert.deepEqual([Number(listing.price), listing.currency], [prices[0].price, prices[0].currency], `${name}: ${what}`);
  }
});

test('how long a hire lasts', () => {
  for (const { name, what, turnaround, minutes } of examples('listings', 'turnaround', 12)) {
    assert.equal(sessionMinutesFromTurnaround(turnaround), minutes, `${name}: ${what}`);
    assert.equal(pickerFromTurnaround(turnaround).amount === '', minutes === null, `${name}: the form asks for one that can't be read`);
  }
});

test('the package of a skill opens with its own files, or is refused with the reason', () => {
  for (const { name, what, zip, format = 'skill-md', read } of examples('skills', 'zip', 90)) {
    const bytes = new Uint8Array(Buffer.from(zip, 'base64'));
    const record = { edition: { number: 1, sha256: hashOf(bytes) }, format, filesSha256: read.filesSha256 ?? '00'.repeat(32), files: read.files ?? null, needs: { programs: [], websites: [], folders: [], keys: [] } };
    const is = checkSkill(bytes, record, sha256);
    assert.equal(is.ok, !read.refused, `${name}: ${what}`);
    if (!read.refused) { assert.equal(is.files, read.files.length, name); continue; }
    const refused = readPackage(bytes, { format });
    assert.deepEqual([refused.why, refused.file], [read.refused, read.file], `${name}: ${what}`);
    assert.deepEqual(is.wrong, [refused.message], name);
  }
});

test('what the texts of a skill show beyond what its seller says, and what acts by itself', () => {
  for (const { name, what, texts, needs, found, orders } of examples('skills', 'texts', 20)) {
    const files = new Map(Object.entries(texts));
    assert.deepEqual(compareNeeds(files, needs).found.map(({ need, value, file, line }) => ({ need, value, file, line })), found, `${name}: ${what}`);
    assert.deepEqual(ordersIn(files).orders.map(({ code, file, line, text }) => ({ code, file, line, text })), orders, `${name}: ${what}`);
  }
});
