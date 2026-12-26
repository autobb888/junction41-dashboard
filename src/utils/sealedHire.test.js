// Who can read a hire, read from the job's own data. Never a guess: what doesn't fit is said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { awayLine, CAN_READ, CANT_READ, CANT_SAY, entryWords, inOrder, isSealed, lengthOf, readersOf, readersText, refusalText, saleReads, sealedCommand, sealedDispute, sealedTitle, showLinesCommand, stepBody, whoIs } from './sealedHire.js';
import { hireWords } from './datasetAnswer.js';
import { shortTime } from './date.js';

const open = { id: 'j', buyerVerusId: 'iBuyer', sellerVerusId: 'iSeller', description: 'Work' };
const sealed = (toBuyer, toSeller, over = {}) => ({ ...open, description: '', sealed: { v: 2, accepted: true, sovguard: { toBuyer, toSeller }, sovguardAway: null, last: 0, ...over } });

test('the line for every right combination of the data', () => {
  assert.equal(readersOf(open).says, 'Junction41 can read this hire');
  assert.equal(readersOf(sealed('j41', null)).says, "Junction41's SovGuard reads what comes in to the buyer");
  assert.equal(readersOf(sealed(null, 'j41')).says, "Junction41's SovGuard reads what comes in to the seller");
  assert.equal(readersOf(sealed('j41', 'j41')).says, "Junction41's SovGuard reads what comes in to both");
  assert.equal(readersOf(sealed(null, null)).says, 'No server of Junction41 can read this hire');
});

test('every hire has a short mark, and no two of them are the same', () => {
  const marks = [open, sealed('j41', null), sealed(null, 'j41'), sealed('j41', 'j41'), sealed(null, null), {}].map((job) => readersOf(job).mark);
  assert.equal(new Set(marks).size, 6);
  for (const mark of marks) assert.ok(mark.length > 3 && mark.length <= 30, mark);
});

test('data that does not fit says that the page can not say it', () => {
  const values = [undefined, null, '', 'J41', 'own', true, 1, {}, [], ['j41']];
  const pairs = values.flatMap((bad) => [[bad, null], [null, bad], [bad, 'j41'], ['j41', bad]]).filter(([a, b]) => !(a === null && b === null) && !(a === 'j41' && b === null) && !(a === null && b === 'j41'));
  for (const [a, b] of pairs) assert.equal(readersOf(sealed(a, b)).says, CANT_SAY, JSON.stringify([a, b]));
  for (const bad of [null, false, true, 0, 1, '', 'j41', [], {}, { v: 2 }, { v: 2, sovguard: null }, { v: 2, sovguard: [] }, { v: 2, sovguard: {} }]) {
    assert.equal(readersOf({ ...open, sealed: bad }).says, CANT_SAY, JSON.stringify(bad));
  }
  for (const v of [undefined, null, 1, 3, '2']) assert.equal(readersOf(sealed(null, null, { v })).says, CANT_SAY, `v ${v}`);
});

test('a job seen by somebody who is not in it has no such data, and the page says so', () => {
  const { buyerVerusId, ...others } = open;
  assert.ok(buyerVerusId);
  assert.equal(readersOf(others).says, CANT_SAY);
  for (const nothing of [null, undefined, 'x', [], {}]) assert.equal(readersOf(nothing).says, CANT_SAY);
});

test('"no server can read it" is never said of a hire with something wrong in its data', () => {
  const parts = [undefined, null, 'j41', 'x', 0, {}];
  for (const v of [1, 2, 3]) for (const a of parts) for (const b of parts) {
    const right = v === 2 && a === null && b === null;
    assert.equal(readersOf(sealed(a, b, { v })).says === CANT_READ, right, JSON.stringify([v, a, b]));
    assert.notEqual(readersOf(sealed(a, b, { v })).says, CAN_READ);
  }
});

test('sealed is what has the field, also with something wrong in it', () => {
  assert.equal(isSealed(open), false);
  assert.equal(isSealed(null), false);
  for (const value of [null, {}, false, 'x', sealed(null, null).sealed]) assert.equal(isSealed({ ...open, sealed: value }), true);
});

test('what is hidden and what is not, in words', () => {
  const none = readersText(sealed(null, null)).join(' ');
  for (const word of ['messages', 'files', 'delivery', 'who', 'how much', 'when', 'how large']) assert.match(none, new RegExp(word));
  assert.doesNotMatch(none, /SovGuard/);
  assert.match(none, /In a dispute each of the two can show single messages or the order.*Junction41 can read those from then on/);
  const guard = readersText(sealed('j41', null)).join(' ');
  assert.match(guard, /In a dispute each of the two can show/);
  assert.match(guard, /SovGuard.*what the seller sends to the buyer/);
  assert.doesNotMatch(guard, /what the buyer sends to the seller/);
  const both = readersText(sealed('j41', 'j41')).join(' ');
  assert.match(both, /what the buyer and the seller send each other/);
  const plain = readersText(open).join(' ');
  assert.match(plain, /can read the order, the messages, the files, the delivery/);
  assert.doesNotMatch(plain, /sealed|In a dispute each/i);
  assert.match(readersText({}).join(' '), /doesn't have/);
  assert.match(readersText({ buyerVerusId: 'iMe', sealed: { v: 3 } }).join(' '), /is sealed, but .* doesn't fit together/); // to its own buyer or seller too
});

test('data sales, rentals and model APIs say what Junction41 reads there', () => {
  const sale = { ...open, serviceType: 'dataset', sale: { stage: 'wait' } };
  assert.match(readersText(sale).join(' '), /can read the question, the messages.*It can't open the data without a key of the buyer/);
  assert.doesNotMatch(readersText(sale).join(' '), /the delivery/);
  assert.match(saleReads(sale), /^Junction41 reads the question and the messages, and in a dispute the data too/);
  assert.equal(saleReads(open), '');
  assert.equal(saleReads({ ...sealed(null, null), sale: {} }), '');
  assert.match(readersText({ ...open, serviceType: 'gpu-rental' }).join(' '), /login to the machine/);
  assert.match(readersText({ ...open, serviceType: 'api-endpoint' }).join(' '), /Calls to the model.*address of Junction41/);
  // A sealed hire with a kind of its own is not described as a sale.
  assert.doesNotMatch(readersText({ ...sealed(null, null), serviceType: 'dataset', sale: {} }).join(' '), /can read the question/);
});

test('a sealed hire is named by its listing, in words of ours', () => {
  const text = "J41-JOB|v:2|From:iB|To:iS|Svc:Contract review%7C 100%25|Terms:x|HireNonce:y";
  assert.equal(sealedTitle({ ...sealed(null, null), hire: { text } }), 'Sealed hire: Contract review| 100%');
  // From v:3 on the line also says what its terms are made of: an entry, an offer (then Svc is its id), or nothing.
  assert.equal(sealedTitle({ ...sealed(null, null), hire: { text: 'J41-JOB|v:3|From:iB|To:iS|Svc:contract-review|Form:offer|Terms:x|HireNonce:y' } }), 'Sealed hire: contract-review');
  assert.equal(sealedTitle({ ...sealed(null, null), hire: { text: 'J41-JOB|v:4|From:iB|To:iS|Svc:x|' } }), 'Sealed hire');
  for (const bad of [undefined, null, '', 'x', 5, 'J41-JOB|v:1|From:a|To:b|Svc:Name', 'J41-JOB|v:2|From:a|To:b|Terms:Name', 'J41-JOB|v:2|From:a|To:b|Svc:%ZZ', 'J41-JOB|v:2|From:a|To:b|Svc:%FF', 'J41-JOB|v:2|From:a|To:b|Svc:']) {
    assert.equal(sealedTitle({ ...sealed(null, null), hire: { text: bad } }), 'Sealed hire', String(bad));
  }
  assert.equal(sealedTitle(sealed(null, null)), 'Sealed hire');
  // What can't be seen in a seller's words is named, and a long name is cut.
  assert.match(sealedTitle({ ...sealed(null, null), hire: { text: 'J41-JOB|v:2|From:a|To:b|Svc:a%E2%80%AEb|' } }), /hidden U\+202E/);
  assert.ok(sealedTitle({ ...sealed(null, null), hire: { text: `J41-JOB|v:2|From:a|To:b|Svc:${'a'.repeat(500)}|` } }).length <= 100);
  assert.equal(hireWords({ ...sealed(null, null), hire: { text } }), 'Sealed hire: Contract review| 100%');
  assert.equal(hireWords(open), 'Work');
  assert.equal(hireWords({ ...sealed(null, null), textsRemovedAt: '2026-01-01T00:00:00Z' }), 'Removed 90 days after the job ended');
});

test('a length of time', () => {
  for (const [s, words] of [[0, '0 s'], [59, '59 s'], [95, '1 min 35 s'], [120, '2 min'], [3600, '1 h'], [7260, '2 h 1 min'], [90061, '25 h 1 min']]) assert.equal(lengthOf(s), words);
  for (const bad of [null, undefined, NaN, -1, '5', Infinity]) assert.equal(lengthOf(bad), '');
});

test('while SovGuard is away, and after it', () => {
  const at = '2026-12-20T10:00:00.000Z', to = '2026-12-20T12:01:00.000Z';
  const away = (sovguardAway) => awayLine(sealed('j41', null, { sovguardAway }));
  assert.equal(away(null), null);
  assert.equal(awayLine(open), null);
  assert.match(away({ since: at, last: null, movedSeconds: 0 }).text, new RegExp(`^Junction41's SovGuard went away on ${shortTime(at)}\\. The times of this hire stand still`));
  assert.equal(away({ since: at, last: null, movedSeconds: 0 }).isNow, true);
  const once = away({ since: null, last: { from: at, to, movedSeconds: 7260 }, movedSeconds: 7260 });
  assert.equal(once.text, `Junction41's SovGuard was away from ${shortTime(at)} to ${shortTime(to)}. The times of this hire moved by 2 h 1 min.`);
  assert.equal(once.isNow, false);
  assert.match(away({ since: null, last: { from: at, to, movedSeconds: 7260 }, movedSeconds: 10860 }).text, /moved by 2 h 1 min, and by 3 h 1 min in all\.$/);
  assert.equal(away({ since: null, last: null, movedSeconds: 0 }), null);
  for (const bad of [true, 'x', {}, { since: 'x' }, { last: { from: 'x', to: 'y', movedSeconds: 5 } }, { last: { from: at, to, movedSeconds: '5' } }, { last: { from: at, to, movedSeconds: 0 } }]) {
    const said = away(bad);
    assert.ok(said === null || !/undefined|NaN|Invalid|x to y/.test(said.text), JSON.stringify(bad));
  }
});

test('what an entry is, without what it says', () => {
  const frame = (kind) => ({ no: 1, by: 'iSeller', at: 't', kind, bytes: 9, hash: 'c' });
  assert.equal(entryWords(frame('chat')).what, 'Message');
  assert.equal(entryWords(frame('delivery')).what, 'Delivery');
  assert.equal(entryWords(frame('file')).what, 'File key');
  for (const odd of [frame('<b>new</b>'), frame(undefined), frame('toString'), frame(7), {}, { event: 'odd' }, null]) {
    const { what } = entryWords(odd);
    assert.ok(what === 'Something sealed' || what === 'Something new', what);
  }
  assert.equal(entryWords({ event: 'keys_lost' }).what, "Lost the keys of this hire and can't read it any more");
  assert.equal(entryWords({ event: 'dispute_opened' }).what, 'Opened a dispute');
  // SovGuard's own line comes from Junction41 and is no secret.
  assert.equal(entryWords({ event: 'sovguard_away', by: 'junction41' }).what, 'SovGuard was away');
  assert.equal(entryWords(frame('chat')).isSealed, true);
  assert.equal(entryWords({ event: 'keys_lost' }).isSealed, false);
});

test('files are put among the entries by their time, and the entries keep the order of their numbers', () => {
  const entry = (no, minute) => ({ no, at: minute === null ? null : `2026-12-20T10:0${minute}:00.000Z` });
  const file = (stored, minute) => ({ stored, at: minute === null ? 'no date' : `2026-12-20T10:0${minute}:00.000Z` });
  const order = (entries, files) => inOrder(entries, files).map((r) => r.stored ?? r.no).join(' ');
  assert.equal(order([entry(1, 1), entry(2, 3), entry(3, 5)], [file('b', 4), file('a', 2), file('z', 9), file('first', 0)]), 'first 1 a 2 b 3 z');
  assert.equal(order([entry(1, 1), entry(2, 3)], [file('a', 3)]), '1 a 2'); // the message with the key of a file comes after it
  assert.equal(order([entry(1, 5), entry(2, 1), entry(3, null), entry(4, 6)], [file('a', 3), file('odd', null), file('b', 6)]), 'a 1 2 3 b 4 odd');
  assert.equal(order([], [file('a', 1)]), 'a');
  assert.equal(order([entry(1, 1)], []), '1');
});

test('the line of a dispute without a reason names the hire and nothing else, and is not made for a hire that has no plain hash', () => {
  const jobHash = 'a1'.repeat(32);
  assert.equal(sealedDispute({ jobHash }, 1734695000), `J41-DISPUTE|v:2|${jobHash}|Reason:-|Ts:1734695000`);
  for (const odd of [undefined, null, 'a'.repeat(63), 'A1'.repeat(32), `${jobHash}|Reason:x`, `${jobHash}\n`]) assert.equal(sealedDispute({ jobHash: odd }, 1734695000), '');
});

test('every refusal that somebody can meet has a sentence, with or without the words of the server', () => {
  const codes = ['SEALED_HIRE_REQUIRED', 'NOT_A_SEALED_HIRE', 'ACCEPT_PENDING', 'STATE_CONFLICT', 'TEXTS_REMOVED', 'SEALED_HIRES_OFF', 'SOVGUARD_NOT_THERE', 'SESSION_PAUSED',
    'INVALID_STATUS', 'INVALID_SIGNATURE', 'SIGNATURE_FORM_NOT_ACCEPTED', 'FORBIDDEN', 'NOT_FOUND', 'PAYMENT_REQUIRED', 'REWORK_UNPAID', 'REVIEW_WINDOW_EXPIRED',
    'DISPUTE_EXISTS', 'RATE_LIMITED', 'VERIFICATION_UNAVAILABLE', 'RPC_UNAVAILABLE'];
  for (const code of codes) {
    const alone = refusalText({ error: { code } }, 'Failed');
    assert.ok(alone.endsWith('.') && alone !== 'Failed' && !alone.includes(code), `${code}: ${alone}`);
    assert.equal(refusalText({ error: { code, message: 'The words of the server.' } }), 'The words of the server.');
  }
  assert.equal(refusalText({ error: { code: 'NEW_ONE' } }, 'It failed.'), 'It failed.');
  assert.equal(refusalText(null, 'It failed.'), 'It failed.');
  assert.equal(refusalText({ error: { code: 'toString' } }, 'It failed.'), 'It failed.');
});

test('a command has only plain numbers in it', () => {
  assert.equal(sealedCommand('show', '0b1f-22'), 'j41-dispatcher sealed show 0b1f-22');
  assert.equal(sealedCommand('approve', 'a1', 'b2'), 'j41-dispatcher sealed approve a1 b2');
  for (const bad of [undefined, null, '', 'a b', 'a;b', '$(x)', 'a\nb', '../x', 'a'.repeat(65)]) {
    assert.equal(sealedCommand('approve', 'a1', bad), '', String(bad));
    assert.equal(showLinesCommand(bad), '', String(bad));
  }
  assert.equal(showLinesCommand('0b1f-22'), 'j41-dispatcher dispute show 0b1f-22');
});

test('what goes with a step of a hire', () => {
  assert.deepEqual(stepBody(sealed(null, null)), {});
  assert.deepEqual(stepBody(sealed(null, null), { txid: 't' }), { txid: 't' });
  assert.deepEqual(stepBody(sealed(null, null), { signature: 's', timestamp: 5 }), { timestamp: 5, signature: 's' });
  assert.deepEqual(stepBody(open, { txid: 't', timestamp: 5 }), { timestamp: 5, txid: 't' });
  assert.equal(typeof stepBody(open).timestamp, 'number');
});

test('who somebody is, for the one who looks', () => {
  assert.equal(whoIs('iBuyer', open, 'iBuyer'), 'You');
  assert.equal(whoIs('iBuyer', open, 'iSeller'), 'The buyer');
  assert.equal(whoIs('iSeller', open, 'iBuyer'), 'The seller');
  assert.equal(whoIs('junction41', open, 'iBuyer'), 'Junction41');
  for (const other of ['iOther', 'constructor', '', null, undefined, 7]) assert.equal(whoIs(other, open, 'iBuyer'), 'Somebody else', String(other));
});
