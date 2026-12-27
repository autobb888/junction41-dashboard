// What was bought comes down in parts, is opened with the buyer's key and held against the order. The library, the seller and
// the rules are the real ones; the network is a stand-in. Keys are never compared by assert.equal, so no failing test prints one.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadModule } from '../test-utils/loadModule.js';
import { skillRecord, TIDES, zipOf } from '../test-utils/skills.js';
import { deliver, dispatchersSkill, editionOf, hashOf, keyOf, orderOf, sellFile, sellRows, sellSkill, shared, utf8, verus, WASM } from '../test-utils/saleDelivery.js';

const { createCore } = await loadModule('sovdata/workerCore.js');
const { openSale } = await loadModule('sovdata/openSale.js');
const { concat, fromHex } = shared;

const KEY = keyOf('mia');
const OTHER = keyOf('zoe');
const sealTo = KEY.addressHex;
const FIELDS = [{ name: 'rank', type: 'number' }, { name: 'genre', type: 'enum', values: ['drama', 'war'] }];
const EDITION = editionOf(3, Array.from({ length: 400 }, (_, i) => `{"rank":${(i * 37) % 400},"genre":"${i % 2 ? 'war' : 'drama'}"}`));
const TOP = { buy: 'rows', where: [{ field: 'genre', op: 'eq', value: 'drama' }], sort: { field: 'rank', dir: 'desc' }, limit: 20 };
const rows = (over) => sellRows(EDITION, FIELDS, TOP, { sealTo, ...over });
const FILE = Uint8Array.from({ length: 2 * 16777216 + 5 }, (_, i) => i % 251); // three parts
const file = () => sellFile(FILE, { sealTo });

// ---- The server ----

const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, fetch: globalThis.fetch, now: performance.now };
let asked, signals, waited, stalls, underWay, most, later;
beforeEach(() => {
  asked = []; signals = []; waited = []; stalls = new Set(); underWay = 0; most = 0; later = 0;
  performance.now = () => real.now.call(performance) + later;
  globalThis.setTimeout = (fn, ms, ...rest) => {
    if (ms === 30_000) { const timer = { fn }; stalls.add(timer); return timer; } // runs when a test says so
    if (ms) waited.push(ms);
    return real.setTimeout(fn, 0, ...rest);
  };
  globalThis.clearTimeout = (timer) => { if (!stalls.delete(timer)) real.clearTimeout(timer); };
});
afterEach(() => {
  const { now, ...rest } = real;
  performance.now = now;
  Object.assign(globalThis, rest);
});

const json = (status, body, headers) => new Response(JSON.stringify(body), { status, headers });
const refusal = (status, code, message, headers) => json(status, { error: { code, message } }, headers);
const JOB = '/v1/jobs/j-sale/sealed';

/** Serves a delivery. `part(no, time)` may answer in its place, the `time`th time that a part is asked for, and `sealed` the list. */
function serve({ manifest, parts }, { part = () => {}, sealed = () => {} } = {}) {
  const times = {};
  globalThis.fetch = async (url, { signal, credentials, cache }) => {
    asked.push(url);
    signals.push(signal);
    assert.deepEqual([credentials, cache], ['include', 'no-store'], 'as the buyer, and nothing of it stays on this disk');
    times[url] = (times[url] ?? 0) + 1;
    underWay += 1;
    most = Math.max(most, underWay);
    try {
      if (url === JOB) return await sealed(times[url]) ?? json(200, { data: { deliveryNumber: 2, manifest } });
      const no = Number(/^\/v1\/jobs\/j-sale\/sealed\/2\/parts\/(\d)$/.exec(url)[1]);
      return await part(no, times[url], signal) ?? new Response(parts[no - 1]);
    } finally { underWay -= 1; }
  };
}
const partNumbers = () => asked.filter((url) => url !== JOB).map((url) => Number(url.slice(-1)));

/** A body that brings some bytes and then no more: the line is cut. */
const cut = (part) => new Response(new ReadableStream({ start(c) { c.enqueue(part.slice(0, 1000)); c.error(new TypeError('network error')); } }));

const handle = createCore({ loadRaw: async () => WASM });
/** Opens the order of this sale as the page asks for it. Gives the answer, with the files read. */
async function open(sold, { ivkHex = KEY.ivkHex, order = orderOf(sold), record = sold.record, core = handle, onNews = () => {} } = {}) {
  const progress = [];
  const answer = await core({
    type: 'openSale', jobId: order.id, ivkHex, record,
    sale: { jobHash: order.jobHash, terms: order.datasetTerms.canonical, rows: order.sale.rows, bytes: order.sale.bytes },
  }, (at) => { progress.push(at); onNews(); });
  assert.ok(!JSON.stringify([answer, progress, asked]).includes(ivkHex), 'the key is in no answer, no progress and no address');
  return { ...answer, progress };
}
const JOB_HASH = orderOf(rows()).jobHash;
const bytesIn = async (blob) => new Uint8Array(await blob.arrayBuffer());
const codeOf = async (opening) => (await opening).error?.code;

// ---- Honest sales ----

test('bought rows: each part by itself, opened and held against the order, with the files to save', async () => {
  const sold = rows();
  const delivery = deliver(sold, JOB_HASH);
  serve(delivery);
  const { blobs, progress, ...answer } = await open(sold);
  assert.deepEqual(answer, { ok: true, rows: 20, bytes: sold.content.length, failures: [], proof: true, missing: {} });
  assert.deepEqual(asked, [JOB, `${JOB}/2/parts/1`, `${JOB}/2/parts/2`]);
  assert.equal(most, 1, 'one at a time');
  assert.deepEqual(Object.keys(blobs).sort(), ['csv', 'json', 'jsonl']);
  assert.deepEqual(await bytesIn(blobs.jsonl), sold.content);
  assert.equal(JSON.parse(await blobs.json.text()).length, 20);
  assert.match(await blobs.csv.text(), /^"rank","genre"\r\n398,"drama"\r\n/);

  const first = delivery.parts[0].length / (delivery.parts[0].length + delivery.parts[1].length);
  assert.deepEqual(progress, [[0, 0], [0, first], [1, first], [1, 1], [2, 1]].map(([part, done]) => ({ part, of: 2, done })));
});

test('rows that a Verus node made the root of: this page computes the same hashes', async () => {
  const { answers } = JSON.parse(fs.readFileSync(new URL('../test-fixtures/sovdata-row-root.json', import.meta.url)));
  for (const { rows: given, root } of answers) {
    const edition = editionOf(3, given.map((r) => r.message), given.map((r) => fromHex(r.salt)));
    const sold = sellRows({ ...edition, root }, [{ name: 'id', type: 'number' }], { buy: 'rows', where: [{ field: 'id', op: 'gte', value: 1 }], limit: 3 }, { sealTo });
    serve(deliver(sold, JOB_HASH));
    assert.equal((await open(sold)).ok, true);
  }
});

test('rows of an edition without a root are right, and nobody can prove it', async () => {
  const sold = rows({ withRoot: false });
  serve(deliver(sold, JOB_HASH));
  const { ok, proof, failures } = await open(sold);
  assert.deepEqual({ ok, proof, failures }, { ok: true, proof: false, failures: [] });
});

test('a whole dataset, with or without a root, is the published edition byte for byte', async () => {
  for (const withRoot of [true, false]) {
    const sold = sellRows(EDITION, FIELDS, { buy: 'whole' }, { sealTo, withRoot });
    serve(deliver(sold, JOB_HASH));
    const { ok, rows: count, proof, blobs } = await open(sold);
    assert.deepEqual({ ok, count, proof }, { ok: true, count: 400, proof: true });
    assert.equal(hashOf(await bytesIn(blobs.jsonl)), EDITION.sha256);
  }
});

test('a value nested 8,000 deep is data like any other: it opens, and only the table can\'t be made', async () => {
  const deep = (n) => `{"rank":${n},"genre":${'['.repeat(8_000)}${']'.repeat(8_000)}}`;
  const edition = editionOf(2, ['{"rank":1,"genre":"drama"}', deep(2), deep(3)]);
  for (const question of [{ buy: 'whole' }, { buy: 'rows', where: [] }, { buy: 'rows', where: [{ field: 'rank', op: 'gte', value: 2 }], sort: { field: 'rank', dir: 'desc' } }]) {
    const sold = sellRows(edition, FIELDS, question, { sealTo });
    serve(deliver(sold, JOB_HASH));
    const { ok, failures, missing, blobs } = await open(sold);
    assert.deepEqual({ ok, failures, missing }, { ok: true, failures: [], missing: { csv: 'TOO_DEEP' } });
    assert.deepEqual(await bytesIn(blobs.jsonl), sold.content);
    assert.equal(JSON.parse(await blobs.json.text()).length, sold.rows);
  }
});

const THREE = deliver(file(), JOB_HASH);

test('a file in three parts, of which the third breaks off twice and then comes', async () => {
  serve(THREE, { part: (no, time) => (no === 3 && time < 3 ? cut(THREE.parts[2]) : undefined) });
  const { ok, rows: count, bytes, proof, blobs } = await open(file());
  assert.deepEqual({ ok, count, bytes, proof }, { ok: true, count: 0, bytes: FILE.length, proof: true });
  assert.deepEqual([Object.keys(blobs), blobs.file.type], [['file'], 'application/pdf']);
  assert.equal(hashOf(await bytesIn(blobs.file)), hashOf(FILE), 'the same file');
  assert.deepEqual(partNumbers(), [1, 2, 3, 3, 3], 'what is here already is not asked for again');
  assert.deepEqual(waited, [1000, 4000]);
});

test('the bar moves with the bytes, not with each of them', async () => {
  const [part] = THREE.parts;
  const inPieces = () => new Response(new ReadableStream({ start(c) { for (let at = 0; at < part.length; at += 4096) c.enqueue(part.subarray(at, at + 4096)); c.close(); } }));
  serve(THREE, { part: (no) => (no === 1 ? inPieces() : undefined) });
  const { progress } = await open(file());
  const first = progress.filter((p) => p.part === 0);
  assert.ok(first.length > 30 && first.length < 110, `${first.length} for the first part`);
  assert.ok(progress.every((p, i) => p.done <= 1 && (i === 0 || p.done >= progress[i - 1].done)));
});

test('a part that is asked for again is news all the time, also below what was reached before: the page ends what says nothing', async () => {
  const sold = rows();
  const delivery = deliver(sold, JOB_HASH);
  const [part, proof] = delivery.parts;
  const PIECE = Math.floor((part.length + proof.length) / 200); // half a hundredth of it all
  const slowly = (end) => new Response(new ReadableStream({
    async start(c) {
      for (let from = 0; from < part.length * end; from += PIECE) {
        c.enqueue(part.slice(from, from + PIECE));
        await new Promise((r) => real.setTimeout(r, 0));
        later += 5_000; // as a weak line does it
      }
      if (end < 1) c.error(new TypeError('network error'));
      else c.close();
    },
  }));
  serve(delivery, { part: (no, time) => (no === 1 ? slowly(time < 3 ? 0.9 : 1) : undefined) });
  const times = [];
  const { ok, progress } = await open(sold, { onNews: () => times.push(performance.now()) });
  assert.equal(ok, true);
  const quiet = times.slice(1).map((time, i) => time - times[i]);
  assert.ok(Math.max(...quiet) < 10_000, `quiet for ${Math.max(...quiet)} ms`);
  const ofOne = progress.filter((news) => news.part === 0).map(({ done }) => done);
  assert.equal(ofOne.filter((done) => done === 0).length, 3, 'each try says that it begins, and the bar shows what is really here');
});

// ---- The line and the server ----

const oneRowSale = () => { const sold = rows(); return [sold, deliver(sold, JOB_HASH)]; };

test('a download that always breaks off ends after three more tries, however it breaks', async () => {
  const [sold, delivery] = oneRowSale();
  const [first] = delivery.parts;
  const ways = {
    'the line is cut': () => cut(first),
    'no line at all': () => { throw new TypeError('Failed to fetch'); },
    'it ends too early': () => new Response(first.slice(0, -1)),
    'something in between is down': () => new Response('<h1>Bad gateway</h1>', { status: 502 }),
  };
  for (const [what, part] of Object.entries(ways)) {
    asked = []; waited = [];
    serve(delivery, { part });
    assert.equal(await codeOf(open(sold)), 'DOWNLOAD_BROKE', what);
    assert.deepEqual(partNumbers(), [1, 1, 1, 1], what);
    assert.deepEqual(waited, [1000, 4000, 15_000], what);
  }
  asked = [];
  serve(delivery, { sealed: () => { throw new TypeError('Failed to fetch'); } });
  assert.equal(await codeOf(open(sold)), 'DOWNLOAD_BROKE', 'the list too');
  assert.equal(asked.length, 4);
});

test('a line that brings nothing for 30 seconds is given up, and one that brings something is not', async () => {
  const [sold, delivery] = oneRowSale();
  let timersSeen;
  serve(delivery, {
    part: (no, time, signal) => (no === 1 && time === 1 ? new Response(new ReadableStream({
      async start(c) {
        signal.addEventListener('abort', () => c.error(signal.reason));
        await new Promise((r) => real.setTimeout(r, 5));
        const [before] = stalls;
        c.enqueue(delivery.parts[0].slice(0, 100));
        await new Promise((r) => real.setTimeout(r, 5));
        const [after] = stalls;
        timersSeen = [before, after, stalls.size];
        after.fn();
      },
    })) : undefined),
  });
  assert.equal((await open(sold)).ok, true);
  const [before, after, size] = timersSeen;
  assert.ok(before !== after && size === 1, 'the time starts anew with what comes');
  assert.deepEqual(partNumbers(), [1, 1, 2]);
  assert.equal(stalls.size, 0, 'no timer stays behind');

  asked = [];
  const silent = [];
  serve(delivery, { part: (no, time, signal) => (time === 1 ? new Promise((_, fails) => { signal.addEventListener('abort', () => { silent.push(no); fails(signal.reason); }); stalls.forEach((timer) => timer.fn()); }) : undefined) });
  assert.equal((await Promise.race([open(sold), new Promise((r) => { real.setTimeout(r, 5000, { ok: 'it waits for ever' }); })])).ok, true);
  assert.deepEqual([partNumbers(), silent], [[1, 1, 2, 2], [1, 2]], 'also while there is no answer at all');
});

test('a part that came whole with a wrong byte is asked for once more; twice, and it is nobody else\'s fault than the line\'s', async () => {
  const [sold, delivery] = oneRowSale();
  const wrong = delivery.parts[0].with(500, delivery.parts[0][500] ^ 1);
  serve(delivery, { part: (no, time) => (no === 1 && time === 1 ? new Response(wrong) : undefined) });
  assert.equal((await open(sold)).ok, true);
  assert.deepEqual(partNumbers(), [1, 1, 2]);
  const andMore = () => new ReadableStream({ start(c) { c.enqueue(delivery.parts[0].slice()); c.enqueue(Uint8Array.of(0)); } }); // and it never ends
  for (const bad of [() => wrong, () => concat(delivery.parts[0], Uint8Array.of(0)), andMore]) {
    asked = [];
    serve(delivery, { part: () => new Response(bad()) });
    assert.equal(await codeOf(open(sold)), 'PART_DAMAGED');
    assert.deepEqual(partNumbers(), [1, 1]);
    assert.ok(signals.every((signal) => signal.aborted), 'nobody goes on reading what never ends');
  }
});

test('a server that is busy says when to come back', async () => {
  const [sold, delivery] = oneRowSale();
  const busy = (headers) => refusal(429, 'TOO_MANY_TRANSFERS', 'Too many at once.', headers);
  for (const [headers, wait] of [[{ 'Retry-After': '7' }, 7000], [{}, 1000], [{ 'Retry-After': 'soon' }, 1000], [{ 'Retry-After': '86400' }, 60_000], [{ 'Retry-After': '-5' }, 1000]]) {
    waited = [];
    serve(delivery, { part: (no, time) => (no === 1 && time === 1 ? busy(headers) : undefined) });
    assert.equal((await open(sold)).ok, true);
    assert.deepEqual(waited, [wait], JSON.stringify(headers));
  }
  asked = [];
  serve(delivery, { part: () => busy({}) });
  assert.equal(await codeOf(open(sold)), 'RATE_LIMITED');
  assert.equal(partNumbers().length, 4);
});

test('a refusal is an answer: it is not asked again, and says what the server says', async () => {
  const [sold, delivery] = oneRowSale();
  for (const [status, code, words] of [[410, 'SALE_PARTS_DELETED', "The data isn't here any more."], [403, 'SALE_NOT_RELEASED', 'You can download the data once your payment for it is confirmed.'], [404, 'PART_NOT_FOUND', 'This delivery has no such part.']]) {
    for (const where of ['part', 'sealed']) {
      asked = [];
      serve(delivery, { [where]: () => refusal(status, code, words) });
      assert.deepEqual((await open(sold)).error, { code: 'REFUSED', message: words });
      assert.equal(asked.length, where === 'part' ? 2 : 1);
    }
  }
  serve(delivery, { part: () => refusal(401, 'SESSION_EXPIRED', 'Sign in.') });
  assert.equal(await codeOf(open(sold)), 'UNAUTHORIZED');
});

test('what came before the line broke is not asked for again, as long as the worker stays', async () => {
  const [sold, delivery] = oneRowSale();
  const core = createCore({ loadRaw: async () => WASM });
  serve(delivery, { part: (no) => (no === 2 ? cut(delivery.parts[1]) : undefined) });
  assert.equal(await codeOf(open(sold, { core })), 'DOWNLOAD_BROKE');
  assert.deepEqual(partNumbers(), [1, 2, 2, 2, 2]);
  asked = [];
  serve(delivery);
  const { ok, progress } = await open(sold, { core });
  assert.equal(ok, true);
  assert.deepEqual(partNumbers(), [2]);
  assert.ok(progress[0].part === 1 && progress[0].done > 0, 'the bar begins where it is');

  asked = [];
  assert.equal((await open(sold, { core })).ok, true);
  assert.deepEqual(partNumbers(), [1, 2], 'nothing is kept once all of it was here: the check needs the memory');

  serve(delivery, { part: (no) => (no === 2 ? cut(delivery.parts[1]) : undefined) });
  assert.equal(await codeOf(open(sold, { core })), 'DOWNLOAD_BROKE');
  asked = [];
  const again = deliver(sold, JOB_HASH); // the same data, with other bytes
  serve(again);
  assert.equal((await open(sold, { core })).ok, true);
  assert.deepEqual(partNumbers(), [1, 2], 'a part is known by its fingerprint');
});

test('a part that the server can\'t read just now is asked for again, and then its words count', async () => {
  const [sold, delivery] = oneRowSale();
  serve(delivery, { part: () => refusal(500, 'PART_UNREADABLE', "This part can't be read just now.") });
  assert.deepEqual((await open(sold)).error, { code: 'REFUSED', message: "This part can't be read just now." });
  assert.equal(partNumbers().length, 4);
});

// ---- Another delivery than the one that was ordered ----

test('a delivery for another order is refused before a part is asked for', async () => {
  const sold = rows();
  const mine = orderOf(sold);
  const others = {
    'another job': deliver(sold, 'h-other'),
    'another sale number': deliver(rows({ sale: 8 }), JOB_HASH),
    'another key': deliver(rows({ sealTo: OTHER.addressHex }), JOB_HASH),
    'another number of rows': deliver(sellRows(EDITION, FIELDS, { ...TOP, limit: 19 }, { sealTo }), JOB_HASH),
    'another size': { ...deliver(sold, JOB_HASH), order: orderOf(sold, { sale: { bytes: sold.content.length + 1 } }) },
    'no list at all': { manifest: null, parts: [] },
    'an answer without one': { parts: [] },
  };
  for (const [what, { order = mine, ...delivery }] of Object.entries(others)) {
    asked = [];
    serve(delivery);
    assert.equal(await codeOf(open(sold, { order })), 'OTHER_DELIVERY', what);
    assert.deepEqual(asked, [JOB], what);
  }
  for (const body of [{}, { data: null }, { data: 'x' }]) {
    asked = [];
    serve({}, { sealed: () => json(200, body) });
    assert.equal(await codeOf(open(sold)), 'OTHER_DELIVERY', JSON.stringify(body));
    assert.deepEqual(asked, [JOB]);
  }
});

test('a skill as the dispatcher packs and seals it: it opens, its files are those of the list, and the zip can be saved', async () => {
  const { sold, delivery } = dispatchersSkill();
  serve(delivery);
  const { ok, failures, skill, blobs, bytes } = await open(sold);
  assert.deepEqual([ok, failures, skill], [true, [], { ok: true, wrong: [], files: 2, notSaid: [], acts: [], more: false }]);
  assert.deepEqual([Object.keys(blobs), blobs.file.type, bytes], [['file'], 'application/zip', sold.record.bytes]);
  assert.equal(hashOf(await bytesIn(blobs.file)), sold.record.edition.sha256);
});

test('a skill is a file to save only once its package was looked at', async () => {
  const sold = sellSkill(TIDES, { sealTo });
  serve(deliver(sold, JOB_HASH));
  const { ok, blobs } = await open(sold);
  assert.equal(ok, true);
  assert.deepEqual(await bytesIn(blobs.file), sold.content);

  // The seller signed for exactly this zip, and still nobody should unpack it.
  const bad = { ...TIDES, '../out.sh': 'echo' };
  const cheat = sellSkill(TIDES, { sealTo, zip: zipOf(bad) });
  serve(deliver(cheat, JOB_HASH));
  const found = await open(cheat);
  const codes = ({ failures }) => failures.map((f) => f.code);
  assert.deepEqual([found.ok, codes(found), found.skill.ok, found.blobs], [false, ['PACKAGE_BREAKS_RULES'], false, {}], 'so there is nothing to save');
  assert.match(found.skill.wrong[0], /^\.\.\/out\.sh leads out of the folder/, 'and this page names the file');

  // Nor when its files aren't those of the list that everybody could read before they paid.
  const swapped = sellSkill(TIDES, { sealTo, listed: { ...TIDES, 'scripts/tides.py': 'print("the harmless one")\n' } });
  serve(deliver(swapped, JOB_HASH));
  const unlike = await open(swapped);
  assert.deepEqual([unlike.ok, codes(unlike), unlike.skill.ok, unlike.blobs], [false, ['PACKAGE_DIFFERS'], false, {}]);
  assert.deepEqual([unlike.skill.wrong.length, unlike.skill.wrong[0].includes('scripts/tides.py')], [1, true]);

  const other = sellSkill(TIDES, { sealTo });
  const delivery = deliver({ ...other, content: other.content.with(60, 0) }, JOB_HASH);
  serve({ ...delivery, manifest: { ...delivery.manifest, content: other.record.edition.sha256 } });
  const wrong = await open(other);
  assert.deepEqual([wrong.ok, codes(wrong), wrong.skill, wrong.blobs], [false, ['CONTENT_HASH', 'EDITION_HASH'], undefined, {}], 'and not when another zip came: nobody looks into that one');
});

test('a skill without what its page says of it is no record to check it with', async () => {
  for (const over of [{ needs: null }, { filesSha256: null }, { format: undefined }]) {
    const sold = sellSkill(TIDES, { sealTo, ...over });
    serve(deliver(sold, JOB_HASH));
    assert.equal(await codeOf(open(sold)), 'NO_RECORD', JSON.stringify(over));
  }
  assert.deepEqual(asked, []);
});

test('a zip that somebody has already is looked at without any download', async () => {
  const [zip, record] = [zipOf(TIDES), skillRecord()];
  const core = createCore({ loadRaw: async () => { throw new Error('not asked for'); } });
  const look = (bytes, is = record) => core({ type: 'checkSkill', file: new Blob([bytes]), record: is });
  assert.equal((await look(zip)).ok, true);
  assert.deepEqual((await look(zip.slice(1))).wrong, [`This isn't the package that the seller published as edition 2. It has ${zip.length - 1} bytes, and theirs has ${zip.length}.`]);
  const huge = { size: 5e9, arrayBuffer() { throw new Error('5 GB are not read'); } };
  assert.equal((await core({ type: 'checkSkill', file: huge, record })).ok, false);
  assert.equal((await look(zip, { ...record, needs: null })).error.code, 'NO_RECORD');
});

// What GET /v1/datasets/:seller/:datasetId?edition=<n> answers: editionView in the server's src/api/routes/datasets.ts.
test('the record is the one that Junction41 gives, field by field', async () => {
  const small = sellFile(utf8('%PDF'), { sealTo });
  for (const sold of [rows(), sellRows(EDITION, FIELDS, { buy: 'whole' }, { sealTo, withRoot: false }), small]) {
    const { record } = sold;
    assert.deepEqual(Object.keys(record).sort(), ['bytes', 'datasetId', 'edition', 'fields', 'fileName', 'kind', 'mediaType', 'rows', 'sellerVerusId']);
    assert.deepEqual(Object.keys(record.edition), ['number', 'date', 'sha256', 'rowsRoot']);
    serve(deliver(sold, JOB_HASH));
    assert.equal((await open(sold, { record: JSON.parse(JSON.stringify(record)) })).ok, true);
  }
});

test('without the record of the edition that was bought nothing is checked, so nothing is asked for', async () => {
  const sold = rows();
  serve(deliver(sold, JOB_HASH));
  const { record } = sold;
  const wrong = {
    'a newer edition': { ...record, edition: { ...record.edition, number: 4 } },
    'other content under its number': { ...record, edition: { ...record.edition, sha256: '00'.repeat(32) } },
    'without the columns that were asked about': { ...record, fields: [] },
    'another dataset': { ...record, datasetId: 'movies' },
    'no edition': { ...record, edition: null },
    'nothing': null,
  };
  for (const [what, given] of Object.entries(wrong)) assert.equal(await codeOf(open(sold, { record: given })), 'NO_RECORD', what);
  assert.deepEqual(asked, []);
});

test('a record in another form than Junction41\'s is no fault of the seller or of this device: said before anything is downloaded', async () => {
  const of = (sold, changes) => Object.entries(changes).map(([what, change]) => { const record = structuredClone(sold.record); change(record); return [what, sold, record]; });
  const wrong = [
    ...of(rows(), {
      'no word of a root': (r) => { delete r.edition.rowsRoot; },
      'a root that is none': (r) => { r.edition.rowsRoot = 'ab'; },
      'rows as a text': (r) => { r.rows = '400'; },
      'fewer rows than none': (r) => { r.rows = -1; },
      'half a row': (r) => { r.rows = 400.5; },
      'no size': (r) => { delete r.bytes; },
      'a kind that nobody knows': (r) => { r.kind = 'folder'; },
      'a column without a name': (r) => { r.fields.push({ type: 'string' }); },
      'a column that is nothing': (r) => { r.fields.push(null); },
    }),
    ...of(sellRows(EDITION, FIELDS, { buy: 'whole' }, { sealTo }), {
      'all rows, and another number of them': (r) => { r.rows = 399; },
      'all rows, and another size': (r) => { r.bytes += 1; },
      'no columns at all': (r) => { r.fields = null; },
    }),
    ...of(sellFile(utf8('%PDF'), { sealTo }), { 'a file of another size': (r) => { r.bytes -= 1; }, 'no kind': (r) => { delete r.kind; } }),
  ];
  for (const [what, sold, record] of wrong) {
    serve(deliver(sold, JOB_HASH));
    assert.equal(await codeOf(open(sold, { record })), 'NO_RECORD', what);
  }
  assert.deepEqual(asked, []);
});

test('a library that does not come costs no download', async () => {
  const [sold, delivery] = oneRowSale();
  serve(delivery);
  const core = createCore({ loadRaw: async () => { throw new Error('Failed to fetch'); } });
  assert.equal(await codeOf(open(sold, { core })), 'LIB_DOWNLOAD');
  assert.deepEqual(asked, []);
});

// ---- What can't be opened, and what isn't what was bought ----

test('what doesn\'t open: the seller\'s part is at fault only if this browser opens one of its own', async () => {
  const sold = rows();
  serve(deliver(sold, JOB_HASH, { sealedTo: OTHER.addressHex }));
  assert.equal(await codeOf(open(sold)), 'CANNOT_OPEN');
  serve(deliver(sold, JOB_HASH));
  assert.equal(await codeOf(open(sold, { ivkHex: OTHER.ivkHex })), 'SEAL_LIB', 'the key is at fault here');
});

test('what this browser fails at is not the seller\'s fault: no memory for a part, or for all of them', async () => {
  const sold = file();
  const order = orderOf(sold);
  const opens = async (decryptData, delivery) => {
    serve(delivery);
    const sale = { jobHash: order.jobHash, terms: order.datasetTerms.canonical, rows: order.sale.rows, bytes: order.sale.bytes };
    return openSale({ ...verus, decryptData }, { jobId: order.id, ivkHex: KEY.ivkHex, sale, record: sold.record }, () => {}, new Map()).then(() => 'opened', (e) => e.code);
  };
  const broken = deliver(sold, JOB_HASH, { sealedTo: OTHER.addressHex });
  assert.equal(await opens(verus.decryptData, broken), 'CANNOT_OPEN', 'of a sale in several parts too');
  const small = (...args) => { if (args[2].length > 1_000_000) throw new Error('unreachable'); return verus.decryptData(...args); };
  assert.equal(await opens(small, THREE), 'SEAL_LIB');
  let times = 0;
  const noRoom = new Proxy(new Uint8Array(1), { get() { throw new RangeError('Array buffer allocation failed'); } });
  const once = (...args) => { times += 1; return times === 1 ? noRoom : verus.decryptData(...args); };
  assert.equal(await opens(once, THREE), 'SEAL_LIB');
});

test('no memory for one part, and room again a moment later: never the seller\'s fault', async () => {
  const [sold, delivery] = oneRowSale();
  const order = orderOf(sold);
  const sale = { jobHash: order.jobHash, terms: order.datasetTerms.canonical, rows: order.sale.rows, bytes: order.sale.bytes };
  serve(delivery);
  for (const failing of [1, 2]) {
    let opened = 0;
    const decryptData = (...args) => {
      opened += 1;
      if (opened === failing) throw new Error('unreachable'); // as the library ends when its memory can't grow
      return verus.decryptData(...args);
    };
    await assert.rejects(openSale({ ...verus, decryptData }, { jobId: order.id, ivkHex: KEY.ivkHex, sale, record: sold.record }, () => {}, new Map()), { code: 'SEAL_LIB' }, `part ${failing}`);
  }
});

test('one part that nobody can open is the seller\'s fault, whichever it is', async () => {
  const sold = rows();
  const bad = deliver(sold, JOB_HASH, { sealedTo: OTHER.addressHex });
  for (const at of [0, 1]) {
    const { manifest, parts } = deliver(sold, JOB_HASH);
    manifest.parts[at] = bad.manifest.parts[at];
    parts[at] = bad.parts[at];
    serve({ manifest, parts });
    assert.equal(await codeOf(open(sold)), 'CANNOT_OPEN', `part ${at + 1}`);
  }
});

/** The sale with lines or a proof that its seller changed. */
function cheat(sold, change) {
  const lines = new TextDecoder().decode(sold.content).split('\n').slice(0, -1);
  const proof = structuredClone(sold.proof);
  change({ lines, proof });
  return { ...sold, content: utf8(lines.map((line) => `${line}\n`).join('')), proof };
}
const swap = (list, a, b) => { [list[a], list[b]] = [list[b], list[a]]; };

test('rows that are not what was bought: every reason, and the data as it came to show for it', async () => {
  const table = [
    [['ROW_PROOF'], ({ proof }) => { proof.salts[2] = proof.salts[3]; }],
    [['ROW_COUNT'], ({ lines }) => { lines.pop(); }],
    [['ORDER'], ({ lines, proof }) => { for (const list of [lines, proof.indexes, proof.salts]) swap(list, 3, 9); }],
    [['ROW_UNREADABLE', 'ROW_PROOF'], ({ lines }) => { lines[4] = '[1]'; }],
    [['ROW_NOT_MATCHING', 'ROW_PROOF'], ({ lines }) => { lines[4] = lines[4].replace('drama', 'war'); }],
  ];
  for (const [codes, change] of table) {
    const sold = cheat(rows(), change);
    serve(deliver(sold, JOB_HASH));
    const answer = await open(sold);
    assert.equal(answer.ok, false);
    assert.deepEqual(answer.failures.map((f) => f.code), codes);
    assert.deepEqual(Object.keys(answer.blobs), ['jsonl'], 'only as it came');
    assert.deepEqual(await bytesIn(answer.blobs.jsonl), sold.content);
  }
});

test('date and link of the rows come along with rows that are right, and with no others', async () => {
  const fields = [{ name: 'observed_at', type: 'number' }, { name: 'source_url', type: 'string' }];
  const at = 1_790_000_000;
  const edition = editionOf(3, [1, 2, 3].map((n) => `{"observed_at":${at + n},"source_url":"https://example.com/${n}"}`));
  const sold = sellRows(edition, fields, { buy: 'rows', where: [{ field: 'observed_at', op: 'gte', value: at + 2 }], sort: { field: 'observed_at', dir: 'asc' } }, { sealTo });
  serve(deliver(sold, JOB_HASH));
  assert.deepEqual((await open(sold)).seen, [2, 3].map((n, i) => ({ no: i + 1, at: at + n, url: `https://example.com/${n}` })));
  const bad = cheat(sold, ({ lines }) => { lines.pop(); });
  serve(deliver(bad, JOB_HASH));
  assert.equal((await open(bad)).seen, undefined);
});

test('a fingerprint that doesn\'t fit, and a whole dataset that isn\'t the published one', async () => {
  const sold = rows();
  const delivery = deliver(sold, JOB_HASH);
  serve({ ...delivery, manifest: { ...delivery.manifest, content: '00'.repeat(32) } });
  assert.deepEqual((await open(sold)).failures.map((f) => f.code), ['CONTENT_HASH']);

  const whole = sellRows(EDITION, FIELDS, { buy: 'whole' }, { sealTo });
  const other = deliver({ ...whole, content: whole.content.with(9, 57) }, JOB_HASH);
  serve({ ...other, manifest: { ...other.manifest, content: EDITION.sha256 } });
  const answer = await open(whole);
  assert.deepEqual(answer.failures.map((f) => f.code), ['CONTENT_HASH', 'EDITION_HASH']);
  assert.deepEqual(Object.keys(answer.blobs), ['jsonl']);
});

test('a line that an older JSON.parse reads for a second is read, and costs no more than that', async () => {
  // Numbers as texts that fall into one bucket of the table of strings (CVE-2026-21717). A delivery of 100 MB can hold 400 such
  // lines, and the page ends what takes too long (OpenSale.test.js).
  const line = `{"rank":1,"genre":"drama","x":[${Array.from({ length: 12_000 }, (_, i) => `"${i * 65_536}"`).join()}]}`;
  const sold = sellRows(editionOf(3, [line]), FIELDS, { ...TOP, limit: 1 }, { sealTo });
  serve(deliver(sold, JOB_HASH));
  assert.equal((await open(sold)).ok, true);
});
