// Who can read a hire, from the job's own data and in the SDK's words. Never a guess: what doesn't fit is said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { loadModule } from '../test-utils/loadModule.js';
import { hireLine } from '../test-utils/hireLine.js';

const { readersWords, sayReaders } = await loadModule('utils/readers.js');
const { HELPERS, READERS, SELLERS } = await loadModule('readers/index.ts');
const HERE = `${HELPERS.other} This page asks Junction41 whether there is a warning about a helper that the seller's program names. So Junction41 can see that the helper works on your hire.`;
const CANT_SAY = "This page can't say who can read this hire";
const open = { id: 'j', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', description: 'Work' };
const sealed = (toBuyer, toSeller, over = {}) => ({ ...open, description: '', sealed: { v: 2, accepted: true, sovguard: { toBuyer, toSeller }, sovguardAway: null, last: 0, ...over } });
const says = (job) => { const r = readersWords(job); return [r.short, r.lock, r.who]; };
const text = (job) => { const r = readersWords(job); return [r.short, r.aside, ...r.more, ...r.others, r.kept].join(' '); };

test('src/readers holds the files SOURCE.json names, unchanged, and no other', () => {
  const read = (name) => fs.readFileSync(new URL(`../readers/${name}`, import.meta.url));
  const { files } = JSON.parse(read('SOURCE.json'));
  const there = fs.readdirSync(new URL('../readers/', import.meta.url)).filter((name) => name !== 'SOURCE.json');
  assert.ok(there.length > 0);
  assert.deepEqual(Object.fromEntries(there.map((name) => [name, createHash('sha256').update(read(name)).digest('hex')])), files);
});

test('the line for every right combination of the data', () => {
  assert.deepEqual(says(open), ['Junction41 can read this hire', 'open', 'junction41']);
  assert.deepEqual(says(sealed('j41', null)), ["Junction41's SovGuard reads what comes in to the buyer", 'open', 'sovguard']);
  assert.deepEqual(says(sealed(null, 'j41')), ["Junction41's SovGuard reads what comes in to the seller", 'open', 'sovguard']);
  assert.deepEqual(says(sealed('j41', 'j41')), ["Junction41's SovGuard reads what comes in to both", 'open', 'sovguard']);
  assert.deepEqual(says(sealed(null, null)), ['No server of Junction41 can read this hire', 'closed', 'nobody']);
});

test('data that does not fit says that the page can not say it, without a lock', () => {
  const values = [undefined, null, '', 'J41', 'own', true, 1, {}, [], ['j41']];
  const pairs = values.flatMap((bad) => [[bad, null], [null, bad], [bad, 'j41'], ['j41', bad]]).filter(([a, b]) => !(a === null && b === null) && !(a === 'j41' && b === null) && !(a === null && b === 'j41'));
  const cant = [CANT_SAY, null, 'unknown'];
  for (const [a, b] of pairs) assert.deepEqual(says(sealed(a, b)), cant, JSON.stringify([a, b]));
  for (const bad of [null, false, true, 0, 1, '', 'j41', [], {}, { v: 2 }, { v: 2, sovguard: null }, { v: 2, sovguard: [] }, { v: 2, sovguard: {} }]) {
    assert.deepEqual(says({ ...open, sealed: bad }), cant, JSON.stringify(bad));
  }
  for (const v of [undefined, null, 1, 3, '2']) assert.deepEqual(says(sealed(null, null, { v })), cant, `v ${v}`);
  // Somebody who isn't in the hire gets it without such data.
  const { buyerVerusId, ...others } = open;
  assert.ok(buyerVerusId);
  for (const nothing of [others, null, undefined, 'x', [], {}]) assert.deepEqual(says(nothing), cant);
  assert.match(text({}), /doesn't have/);
  assert.match(text({ buyerVerusId: 'iMe', sealed: { v: 3 } }), /is sealed, but .* doesn't fit together/); // to its own buyer or seller too
});

test('the lock is closed, and "no server can read it" said, only of a sealed hire with nothing wrong in its data', () => {
  const parts = [undefined, null, 'j41', 'x', 0, {}];
  for (const v of [1, 2, 3]) for (const a of parts) for (const b of parts) {
    const right = v === 2 && a === null && b === null;
    const { short, lock } = readersWords(sealed(a, b, { v }));
    assert.deepEqual([short === 'No server of Junction41 can read this hire', lock === 'closed'], [right, right], JSON.stringify([v, a, b]));
    assert.notEqual(short, 'Junction41 can read this hire');
  }
  for (const over of [{}, { serviceType: 'dataset', sale: {} }, { serviceType: 'gpu-rental' }, { serviceType: 'api-endpoint' }, { bountyId: 'b' }]) assert.equal(readersWords({ ...open, ...over }).lock, 'open', JSON.stringify(over));
});

test('what is hidden and what is not, in words', () => {
  const none = text(sealed(null, null));
  for (const word of ['messages', 'files', 'delivery', 'who', 'how much', 'when', 'how large']) assert.match(none, new RegExp(word));
  assert.doesNotMatch(none, /SovGuard/);
  assert.match(none, /In a dispute each of the two can show single messages or the order.*Junction41 can read those from then on/);
  const guard = text(sealed('j41', null));
  assert.match(guard, /In a dispute each of the two can show/);
  assert.match(guard, /SovGuard.*what the seller sends to the buyer/);
  assert.doesNotMatch(guard, /what the buyer sends to the seller/);
  assert.match(text(sealed('j41', 'j41')), /what the buyer and the seller send each other/);
  const plain = text(open);
  assert.match(plain, /can read the order, the messages, the files, the delivery/);
  assert.match(plain, /encrypted, but it has the key, so it can read them/);
  assert.doesNotMatch(plain, /sealed|In a dispute each/i);
});

test('an order for data, a computer, a model and a hire from a bounty have their own words', () => {
  const sale = text({ ...open, serviceType: 'dataset', sale: { stage: 'wait' } });
  assert.match(sale, /^Junction41 can read this order, but not its data Junction41 reads the question and the messages, and in a dispute the data too/);
  assert.match(sale, /It can't open the data without a key of the buyer/);
  assert.doesNotMatch(sale, /the delivery/);
  const skill = text({ ...open, serviceType: 'dataset', sale: { stage: 'wait', kind: 'package' } });
  assert.match(skill, /^Junction41 can read this order, but not the skill Junction41 reads the messages, and in a dispute the skill too/);
  assert.match(skill, /It can't open the skill without a key of the buyer\. Everybody can read the list of its files\./);
  assert.doesNotMatch(skill, /\bdata\b/);
  assert.equal(readersWords({ ...open, serviceType: 'dataset' }).short, 'Junction41 can read this hire'); // a dataset that isn't sold as data
  assert.match(text({ ...open, serviceType: 'gpu-rental' }), /has the login to the computer/);
  const model = text({ ...open, serviceType: 'api-endpoint' });
  assert.match(model, /^Junction41 can read this hire, but not your calls {2}Your calls go straight to the seller's own address, and not through Junction41/);
  assert.match(model, /The order and the messages of the hire go through Junction41/);
  assert.match(text({ ...open, bountyId: 'b' }), /^Junction41 can read this hire .*An award is a sealed hire for each winner now\. This hire is from before that\./);
});

test('a sealed hire of a computer or a model says what it is, for its own program and in the browser', () => {
  const kinds = (serviceType) => [false, true].map((isInBrowser) => readersWords({ ...sealed(null, null), serviceType }, 'iBuyer', isInBrowser).what);
  assert.deepEqual(kinds('gpu-rental'), [READERS['sealed-computer'].what, READERS['browser-computer'].what]);
  assert.deepEqual(kinds('agent'), [READERS['sealed-hire'].what, READERS['browser-hire'].what]);
  // A browser can't use a model: that hire is one of a program, whoever looks at it.
  assert.deepEqual(kinds('api-endpoint'), [READERS['sealed-model'].what, READERS['sealed-model'].what]);
  const computer = readersWords({ ...sealed(null, null), serviceType: 'gpu-rental' }, 'iBuyer', true);
  assert.deepEqual([computer.lock, computer.who], ['closed', 'nobody']);
  assert.match(computer.others.join(' '), /The owner of the computer, who can see what you do there/);
  assert.match(text({ ...sealed(null, null), serviceType: 'api-endpoint' }), /whose program reads your calls and sees your internet address/);
  // With SovGuard on, the lock is open there too.
  assert.deepEqual(says({ ...sealed('j41', null), serviceType: 'gpu-rental' }), ["Junction41's SovGuard reads what comes in to the buyer", 'open', 'sovguard']);
  assert.deepEqual(says({ ...sealed('x', null), serviceType: 'gpu-rental' }), [CANT_SAY, null, 'unknown']);
});

test('a kind alone', () => {
  assert.deepEqual([sayReaders({ kind: 'wanted' }).who, sayReaders({ kind: 'sealed-hire' }).who], ['junction41', 'nobody']);
  assert.throws(() => sayReaders({ kind: 'letters' }), RangeError);
});

test('helpers that the buyer allows stand behind the seller, and the lock stays closed', () => {
  const [plain, helped] = [false, true].map((helpers) => sayReaders({ kind: 'browser-hire', helpers }));
  assert.deepEqual(helped.others, [plain.others[0], HERE, ...plain.others.slice(1)], 'and what this page itself tells Junction41 of them');
  assert.deepEqual([helped.lock, helped.short], [plain.lock, plain.short]);
  assert.ok(!plain.others.some((line) => /helper/i.test(line)));
});

test('of a hire that is there, its own signed line says whether helpers read parts of it', () => {
  const others = (hire) => readersWords({ ...sealed(null, null), hire }, 'iBuyer', true).others.includes(HERE);
  assert.equal(others({ text: hireLine({ helpers: true }) }), true);
  for (const text of [hireLine({ helpers: false }), hireLine({ helpers: true }).replace('Helpers:yes', 'Helpers:maybe'), 'Helpers:yes', undefined]) assert.equal(others({ text }), false, text);
  assert.equal(others(undefined), false);
  // Where the page doesn't open the hire it asks for nothing: for its seller, and for a buyer with a program of their own.
  assert.ok(readersWords({ ...sealed(null, null), hire: { text: hireLine({ helpers: true }) } }).others.includes(HELPERS.other));
});

test('a sealed order for data or a skill: for its own program and in the browser, and never that Junction41 can\'t tell what it was', () => {
  const sale = (kind, isInBrowser) => readersWords({ ...sealed(null, null), serviceType: 'dataset', sale: { kind } }, 'iBuyer', isInBrowser);
  const whats = (kind) => [false, true].map((isInBrowser) => sale(kind, isInBrowser).what);
  assert.deepEqual(whats('rows'), [READERS['sealed-data'].what, READERS['browser-data'].what]);
  assert.deepEqual(whats('package'), [READERS['sealed-skill'].what, READERS['browser-skill'].what]);
  assert.deepEqual(whats(null), whats('rows'), 'a seller, and whoever hasn\'t opened it, reads it for data');
  assert.equal(sale(null).who, 'nobody');
  assert.match(text({ ...sealed(null, null), serviceType: 'dataset', sale: { kind: null } }), /what you bought can often be narrowed down/);
});

const SOLD = [
  ['sealed-data', { serviceType: 'dataset', sale: { kind: 'rows' } }], ['sealed-skill', { serviceType: 'dataset', sale: { kind: 'package' } }],
  ['sealed-computer', { serviceType: 'gpu-rental' }], ['sealed-model', { serviceType: 'api-endpoint' }],
];
test('whoever sells it reads the seller\'s sentences, and everybody else the buyer\'s: by the hire and who is signed in', () => {
  assert.deepEqual(SOLD.map(([kind]) => kind), Object.keys(SELLERS));
  const lines = ({ what, short, aside, more, can, cannot }) => ({ what, short, aside, more, can, cannot });
  for (const [kind, over] of SOLD) {
    const job = { ...sealed(null, null), ...over };
    const theirs = { ...READERS[kind], ...SELLERS[kind] };
    assert.notDeepEqual(theirs, READERS[kind]);
    assert.deepEqual(lines(readersWords(job, 'iSeller')), lines(theirs), kind);
    assert.deepEqual(readersWords(job, 'iSeller').others, theirs.others, kind);
    assert.deepEqual([readersWords(job, 'iSeller').who, readersWords(job, 'iSeller').lock], ['nobody', 'closed']);
    for (const me of ['iBuyer', 'iHost', null, undefined, '']) assert.deepEqual(lines(readersWords(job, me)), lines(READERS[kind]), `${kind} ${me}`);
    // The same person, in a hire where they buy.
    assert.deepEqual(lines(readersWords({ ...job, buyerVerusId: 'iSeller', sellerVerusId: 'iOther' }, 'iSeller')), lines(READERS[kind]));
    // Nobody is signed in, and the hire doesn't say who sells.
    for (const nobody of [null, undefined]) assert.deepEqual(lines(readersWords({ ...job, sellerVerusId: nobody }, nobody)), lines(READERS[kind]));
  }
  // What is written for both stays as it is.
  for (const job of [open, sealed(null, null), { ...open, serviceType: 'gpu-rental' }]) assert.deepEqual(readersWords(job, 'iSeller'), readersWords(job, 'iBuyer'));
  // SovGuard stays named.
  assert.equal(readersWords({ ...sealed(null, 'j41'), serviceType: 'dataset', sale: { kind: 'rows' } }, 'iSeller').short, "Junction41's SovGuard reads what comes in to the seller");
});
