// "Open your data": what the person sees and can do from the first press to the files, and what is left when they go. The
// worker and the server are stand-ins here; what the worker really does is tested in src/sovdata/openSale.test.js.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fakeStorage } from '../../test-utils/fakeStorage.js';
import { installFakeTimers, loadForMount } from '../../test-utils/mountHooks.js';
import { A_SKILL as SKILL_ORDER, at, BOUGHT_WHOLE, NOW, saleJob } from '../../test-utils/saleJobs.js';
import { loadModule } from '../../test-utils/loadModule.js';
import { deliver, dispatchersSkill, keyOf, orderOf, sellSkill, WASM } from '../../test-utils/saleDelivery.js';
import { skillRecord, TIDES, zipOf } from '../../test-utils/skills.js';
import { formatDateTime, shortTime } from '../../utils/date.js';
import { recallKey, rememberKey } from '../../utils/saleKey.js';

const STUBS = {
  'context/AuthContext': 'export function useAuth() { return { user: globalThis.__viewer, refreshUser() {} }; }',
  'sovdata/saleWorker.js': 'export const browserProblem = () => globalThis.__lacks; export const startSaleWorker = () => globalThis.__startWorker();',
  '/useFoundHere': 'export const setFoundHere = (jobId, what) => { globalThis.__found[jobId] = what; };',
  'react-qr-code': "import { createElement } from 'react'; export default function QRCode(p) { return createElement('svg', { 'data-qr': p.value }); }",
};
const SEAL_TO = 'cd'.repeat(43);
const KEY_NAME = 'iMe/iSeller/7';
const CHALLENGE = ['i9LGrcmXCKe6YeyQNEZ3WqMLxBonfswMjV', '404142434445464748494a4b4c4d4e4f50515253'];
const RECORD = { datasetId: 'orchard-2026', kind: 'rows', fields: [{ name: 'color', type: 'string' }], rows: 12400, bytes: 3145728, edition: { number: 3, sha256: 'ab'.repeat(32), rowsRoot: '12'.repeat(32) }, fileName: null, mediaType: null };
const FILE = { ...RECORD, kind: 'file', fields: [], rows: 0, fileName: 'Guide.pdf', mediaType: 'application/pdf' };
const FILES = { jsonl: new Blob(['{}\n']), json: new Blob(['[{}]']), csv: new Blob(['color\r\n']) };
const GOOD = { ok: true, rows: 214, bytes: 62464, failures: [], proof: true, blobs: FILES, missing: {} };
const WHOLE = () => saleJob('released', BOUGHT_WHOLE);
const A_FILE = () => saleJob('released', { ...BOUGHT_WHOLE, sale: { ...BOUGHT_WHOLE.sale, rows: 0, edition: 1 } });

const real = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let mounted, workers, asked, server, clock, updates, disputes, urls;
beforeEach(() => {
  mounted = []; workers = []; asked = []; updates = 0; disputes = 0; urls = new Set();
  globalThis.sessionStorage = fakeStorage();
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, body: {} };
  globalThis.document.activeElement = globalThis.document.body;
  globalThis.__viewer = { verusId: 'iMe', identityName: 'me' };
  globalThis.__lacks = null;
  globalThis.__found = {};
  URL.createObjectURL = (blob) => { const url = `blob:${urls.size + 1}`; urls.add(url); assert.ok(blob instanceof Blob); return url; };
  URL.revokeObjectURL = (url) => { assert.ok(urls.delete(url), `${url} is given back once`); };
  globalThis.__startWorker = () => {
    let end;
    const ended = new Promise((_, reject) => { end = () => reject(Object.assign(new Error(), { code: 'STOPPED' })); });
    ended.catch(() => {});
    const by = mounted.at(-1);
    const w = {
      calls: [], stopped: 0, stop() { w.stopped += 1; end(); },
      load: async () => ({}),
      newOneTimeKey: async () => ({ addressHex: 'ee'.repeat(43), ivkHex: 'onetime' }),
      openAnswer: async () => globalThis.__walletKey,
      openSale(message, tell) {
        if (w.stopped) return ended;
        w.calls.push(message);
        w.tell = (progress) => by.act(() => tell(progress));
        return Promise.race([ended, new Promise((resolve, reject) => { Object.assign(w, { resolve, fail: (code, text = '') => reject(Object.assign(new Error(text), { code })) }); })]);
      },
    };
    workers.push(w);
    return w;
  };
  server = { '/v1/datasets/iSeller/orchard-2026?edition=3': [200, { data: RECORD }] };
  globalThis.fetch = async (url, { method = 'GET' } = {}) => {
    asked.push(`${method} ${url}`);
    const [status, body] = server[url] ?? [404, { error: { code: 'NOT_THERE', message: 'Not there.' } }];
    if (status === 0) throw new TypeError('Failed to fetch');
    return new Response(body instanceof Uint8Array ? body : JSON.stringify(body), { status });
  };
  clock = installFakeTimers(NOW);
  rememberKey(KEY_NAME, 'thekey', { seller: 'iSeller', sale: 7, addressHex: SEAL_TO });
});
afterEach(() => {
  for (const m of mounted) if (m.mounted) m.unmount();
  clock.restore();
  Object.assign(URL, { createObjectURL: real.create, revokeObjectURL: real.revoke });
  for (const name of ['sessionStorage', 'document', 'fetch']) delete globalThis[name];
});

const SKILL = skillRecord();
const A_SKILL = () => saleJob('released', { ...BOUGHT_WHOLE, sale: { ...BOUGHT_WHOLE.sale, rows: 0, edition: 2 } });
const LOOKED = { ok: true, wrong: [], files: 2, notSaid: [], acts: [], more: false };
/** The order of a skill, opened: `skill` is what the check of the package showed, `record` changes what Junction41 says of the edition. */
async function openedSkill(skill, record = {}) {
  server['/v1/datasets/iSeller/orchard-2026?edition=2'] = [404, { error: { code: 'EDITION_NOT_FOUND', message: 'No' } }];
  server['/v1/skills/iSeller/orchard-2026?edition=2'] = [200, { data: { ...SKILL, ...record } }];
  return opened({ ...GOOD, rows: 0, bytes: 700, skill: { ...LOOKED, ...skill }, blobs: { file: new Blob(['PK']) } }, A_SKILL());
}

const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };
let load;
async function show(job = saleJob('released'), props = {}, options) {
  load ??= await loadForMount('components/datasets/OpenSale.jsx', { stubs: STUBS });
  const all = { job, canOpen: true, onUpdate: () => { updates += 1; }, onDispute: () => { disputes += 1; }, ...props };
  const m = load(all, options);
  mounted.push(m);
  m.again = async (over) => { m.rerender({ ...all, ...over }); await flush(); };
  m.press = async (name) => { m.click(m.button(name)); await flush(); };
  await flush();
  return m;
}
const buttons = (m) => m.hosts().filter((n) => n.type === 'button').map((n) => m.textOf(n).trim());
const links = (m) => m.hosts().filter((n) => n.type === 'a').map((n) => [m.textOf(n).trim(), n.props.download]);
const status = (m) => m.hosts().filter((n) => n.props.role === 'status').map((n) => m.textOf(n).trim()).join('');
const alerts = (m) => m.hosts().filter((n) => n.props.role === 'alert').map((n) => m.textOf(n).trim());
/** Pressed, and the worker at work. */
async function opening(job, props, options) {
  const m = await show(job, props, options);
  await m.press('Open your data');
  return [m, workers.at(-1)];
}
async function opened(result, job, props) {
  const [m, w] = await opening(job, props);
  w.resolve(result);
  await flush();
  return m;
}

// ── From the press to the files ─────────────────────────────────────────────

test('before the press: how much it is, one button, and nothing has begun', async () => {
  const m = await show();
  assert.match(m.text(), /^61\.0 KB to download\./);
  assert.deepEqual(buttons(m), ['Open your data']);
  assert.deepEqual([asked, workers.length], [[], 0]);
});

test('a lot of data is said to be a lot for a phone, and opens all the same', async () => {
  const of = (bytes) => saleJob('released', { sale: { bytes } });
  assert.doesNotMatch((await show(of(40_000_000))).text(), /phone/);
  const m = await show(of(100_000_000));
  assert.match(m.text(), /95\.4 MB to download\. .*a lot for a phone.*computer/);
  await m.press('Open your data');
  assert.equal(workers.length, 1);
});

test('the press asks for the record of the edition that was bought, and gives the worker the order and the key', async () => {
  const job = saleJob('released');
  const [, w] = await opening(job);
  assert.deepEqual(asked, ['GET /v1/datasets/iSeller/orchard-2026?edition=3']);
  assert.deepEqual(w.calls, [{ jobId: 'j-sale', ivkHex: 'thekey', record: RECORD, sale: { jobHash: 'h-sale', terms: job.datasetTerms.canonical, rows: 214, bytes: 62464 } }]);
});

test('how far it is: told part by part, and drawn byte by byte', async () => {
  const [m, w] = await opening();
  const bar = () => m.find((n) => n.type === 'progress');
  assert.equal((await show()).hosts().filter((n) => n.props.role === 'status').length, 1, 'it is there before there is something to say: only then is a change read out');
  assert.equal(status(m), 'Getting ready…');
  assert.deepEqual(buttons(m), [], 'one press is enough');
  w.tell({ part: 0, of: 3, done: 0 });
  assert.equal(status(m), 'Downloading part 1 of 3.');
  w.tell({ part: 1, of: 3, done: 0.4 });
  assert.equal(status(m), 'Downloading part 2 of 3.');
  assert.equal(bar().props.value, 0.4);
  assert.equal(bar().props['aria-label'], 'Downloaded');
  w.tell({ part: 3, of: 3, done: 1 });
  assert.match(status(m), /^Opening and checking it\./);
  assert.equal(bar(), undefined);
  w.resolve(GOOD);
  await flush();
  assert.match(status(m), /^Your data is open 214 rows, .* published it\.$/);
});

test('rows that are right: what was checked, that nothing is saved yet, and a link for each format', async () => {
  const m = await opened(GOOD);
  assert.match(m.text(), /^Your data is open 214 rows, 61\.0 KB\. Every row fits what you asked for, and was in edition 3 when the seller published it\. The seller's signature: checked by Junction41\. Nothing is saved yet/);
  assert.deepEqual(links(m), [['Save as JSON Lines', 'orchard-2026-edition-3.jsonl'], ['Save as JSON', 'orchard-2026-edition-3.json'], ['Save as CSV', 'orchard-2026-edition-3.csv']]);
  assert.deepEqual(m.hosts().filter((n) => n.type === 'a').map((n) => n.props.href), ['blob:1', 'blob:2', 'blob:3']);
  assert.equal(m.text().match(/a ' in front/g).length, 1);
  assert.doesNotMatch(m.text(), /can't be made/);
  assert.deepEqual(buttons(m), []);
  assert.ok(workers[0].stopped, 'its memory and the key are gone');
  assert.deepEqual(clock.active(), []);
  assert.equal(updates, 0);
  assert.doesNotMatch(m.text(), /too large for a proof|dispute/);
});

test('date and link of the first rows stand beside the files; the link leads out safely, and nothing of it is said to be checked', async () => {
  const at = Date.UTC(2026, 11, 24, 9, 30) / 1000;
  const m = await opened({ ...GOOD, seen: [{ no: 1, at, url: 'https://example.com/a' }, { no: 3, at, url: null }, { no: 4, at: null, url: 'http://example.com/d' }] });
  const rows = m.hosts().filter((n) => n.type === 'li').map((n) => m.textOf(n).replace(/\s+/g, ' ').trim());
  const day = formatDateTime(at * 1000);
  assert.deepEqual(rows, [`Row 1: ${day}, from https://example.com/a`, `Row 3: ${day}`, 'Row 4: from http://example.com/d']);
  const out = m.hosts().filter((n) => n.type === 'a' && !n.props.download);
  assert.deepEqual(out.map((n) => [n.props.href, n.props.target, n.props.rel]), ['https://example.com/a', 'http://example.com/d'].map((href) => [href, '_blank', 'noopener noreferrer nofollow']));
  assert.match(m.text(), /The seller wrote this\. Junction41 hasn't opened the links\./);
  assert.doesNotMatch((await opened(GOOD)).text(), /first rows were seen/);
});

test('rows without a proof are right too, and it says what nobody can check', async () => {
  const m = await opened({ ...GOOD, proof: false });
  assert.match(m.text(), /Every row fits what you asked for\. This dataset is too large for a proof\. Nobody can check later that these rows were in it\./);
  assert.doesNotMatch(m.text(), /was in edition/);
});

test('everything, and a file: byte for byte the published edition', async () => {
  let m = await opened({ ...GOOD, rows: 12400, bytes: 3145728 }, WHOLE());
  assert.match(m.text(), /12,400 rows, 3\.0 MB\. Byte for byte edition 3 as the seller published it\./);
  server['/v1/datasets/iSeller/orchard-2026?edition=1'] = [200, { data: { ...FILE, edition: { ...FILE.edition, number: 1 } } }];
  m = await opened({ ...GOOD, rows: 0, bytes: 3145728, blobs: { file: new Blob(['%PDF']) } }, A_FILE());
  assert.match(m.text(), /^Your data is open 3\.0 MB\. Byte for byte edition 1 as the seller published it\./);
  assert.deepEqual(links(m), [['Save the file', 'Guide.pdf']]);
  assert.doesNotMatch(m.text(), /JSON|CSV/);
});

test('rows that can only be saved as they came: said, and no link that leads nowhere', async () => {
  const m = await opened({ ...GOOD, blobs: { jsonl: FILES.jsonl }, missing: { json: 'UNREADABLE', csv: 'UNREADABLE' } });
  assert.deepEqual(links(m).map(([name]) => name), ['Save as JSON Lines']);
  assert.match(m.text(), /JSON and CSV can't be made of it here: some of it can't be read as rows\. JSON Lines is the data exactly as it came\.$/);
});

test('a format that can\'t be made: which, and why, and the others are there', async () => {
  const codes = [...fs.readFileSync(new URL('../../sovdata/saveAs.js', import.meta.url), 'utf8').matchAll(/'([A-Z]+(?:_[A-Z]+)?)'\)|e\.code : '([A-Z_]+)'/g)].map(([, thrown, other]) => thrown ?? other);
  assert.deepEqual([...codes].sort(), ['NO_COLUMNS', 'NO_ROOM', 'TIME', 'TOO_DEEP', 'UNREADABLE']);
  const said = new Set();
  for (const code of codes) {
    const m = await opened({ ...GOOD, blobs: { jsonl: FILES.jsonl, json: FILES.json }, missing: { csv: code } });
    assert.deepEqual(links(m).map(([name]) => name), ['Save as JSON Lines', 'Save as JSON'], code);
    const [, why] = /CSV can't be made of it here: ([^.]+)\. JSON Lines is the data exactly as it came\.$/.exec(m.text());
    assert.doesNotMatch(why, /undefined|_|[A-Z]{3}/, code);
    said.add(why);
  }
  assert.equal(said.size, 5, 'no two are the same');
  const two = await opened({ ...GOOD, blobs: { jsonl: FILES.jsonl }, missing: { json: 'NO_ROOM', csv: 'TOO_DEEP' } });
  assert.match(two.text(), /JSON can't be made of it here: [^.]+ browser\. CSV can't be made of it here: [^.]+ nested [^.]+\. JSON Lines/);
  const csv = await opened({ ...GOOD, blobs: { jsonl: FILES.jsonl, csv: FILES.csv }, missing: { json: 'NO_ROOM' } });
  assert.match(csv.text(), /JSON can't be made.* JSON Lines is the data exactly as it came\. CSV has only the columns/);
});

// ── It isn't what was bought ────────────────────────────────────────────────

const CODES = [...fs.readFileSync(new URL('../../sovdata/shared/check.ts', import.meta.url), 'utf8').match(/export type ContentFailure =([^;]*);/)[1].matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]);
const wrong = (failures, over) => ({ ...GOOD, ok: false, failures, blobs: { jsonl: FILES.jsonl }, ...over });

test('each thing that can be wrong has its own plain sentence, with the row it is about', async () => {
  assert.equal(CODES.length, 11);
  const said = new Set();
  for (const code of CODES) {
    const m = await opened(wrong([{ code, detail: 'Row 5 technical words.' }], { rows: 213 }));
    const [text, ...more] = m.hosts().filter((n) => n.type === 'li').map((n) => m.textOf(n));
    assert.deepEqual(more, []);
    assert.match(text, /^[A-Z].*\.$/, code);
    assert.doesNotMatch(text, /technical|_|hash|manifest|undefined|encrypt|seal/i, code);
    said.add(text);
  }
  assert.equal(said.size, 11, 'no two are the same');
  assert.deepEqual([...said].filter((text) => text.includes('Row 5')).length, 3);
  assert.ok([...said].includes('It has 213 rows, and you ordered 214.'));
  const m = await opened(wrong([{ code: 'ROW_COUNT', detail: 'The proof is for 3 rows, and 214 were bought.' }]));
  assert.match(m.text(), /The seller's proof is for another number of rows\./, 'all rows are there');
});

test('what isn\'t what was ordered: never a success, the way to the dispute and until when, and what came can be saved to show it', async () => {
  const m = await opened(wrong([{ code: 'ROW_COUNT', detail: 'x' }, { code: 'ROW_PROOF', detail: 'x' }], { rows: 213 }));
  assert.match(m.text(), /^This isn't what you ordered/);
  assert.equal(m.hosts().filter((n) => n.type === 'li').length, 2);
  assert.doesNotMatch(m.text(), /is open|checked by/);
  assert.ok(m.text().includes(`You can open a dispute until ${shortTime(at(7 * 24 * 60 - 5))}.`));
  assert.match(m.text(), /Nothing is saved yet\. Save what came, to show what you got/);
  assert.deepEqual(links(m), [['Save as JSON Lines', 'orchard-2026-edition-3.jsonl']]);
  await m.press('Open a dispute');
  assert.equal(disputes, 1);
});

test('the window of a dispute hears what was found here, and nothing of the data or the key; and no more once it is closed', async () => {
  const found = () => globalThis.__found['j-sale'];
  const NONE = 'This dataset is too large for a proof. Nobody can check later that these rows were in it.';
  await show();
  assert.equal(found(), undefined, 'nothing was opened');
  const m = await opened(GOOD);
  assert.deepEqual([found().ok, found().complete], [true, true]);
  m.unmount();
  assert.equal(found(), null);
  await opened({ ...GOOD, proof: false });
  assert.deepEqual(found(), { ok: true, complete: false, says: [NONE] });
  await opened({ ...GOOD, ok: false, rows: 213, failures: [{ code: 'ROW_COUNT', detail: 'x' }, { code: 'ROW_UNREADABLE', detail: 'Row 5 is not one' }] });
  assert.deepEqual(found(), { ok: false, complete: true, says: ['It has 213 rows, and you ordered 214.', "Row 5 can't be read."] });
  const [, w] = await opening();
  w.fail('CANNOT_OPEN');
  await flush();
  assert.deepEqual(found(), { ok: false, says: ["It doesn't open with your key."] });
});

test('the dispute is offered as long as there can be one', async () => {
  const bad = wrong([{ code: 'ROW_PROOF', detail: 'x' }]);
  for (const status of ['disputed', 'rework']) {
    const m = await opened(bad, saleJob('released', { status }));
    assert.match(m.text(), /There is a dispute about this order already\./);
    assert.deepEqual(buttons(m), [], status);
  }
  for (const status of ['completed', 'resolved', 'failed']) {
    const m = await opened(bad, saleJob('released', { status }));
    assert.match(m.text(), /Ask support what can be done: order j-sale\./, status);
    assert.deepEqual(buttons(m), [], status);
  }
  const m = await opened(bad, saleJob('released'), { onDispute: undefined });
  assert.match(m.text(), /You can open a dispute until/);
  assert.deepEqual(buttons(m), []);
});

// ── It didn't come to that ──────────────────────────────────────────────────

test('what went wrong, and that nothing was saved; the order is read again, and it can be opened again', async () => {
  const says = {
    DOWNLOAD_BROKE: /^The download broke off\. Nothing was saved\./,
    PART_DAMAGED: /arrived damaged\. .*(Junction41|connection).*not the seller's\. Nothing was saved\./,
    RATE_LIMITED: /too many requests\. Wait a minute/,
    OTHER_DELIVERY: /doesn't fit what you ordered\. .*Ask support/,
    WORKER_FAILED: /Nothing was saved\. Reload the page, then open it again\./,
    LIB_DOWNLOAD: /could not be downloaded.*Nothing was saved\. Reload the page, then open it again\./,
    SEAL_LIB_HASH: /not the expected file\. Nothing was saved\. Reload the page, then open it again\./,
    SEAL_LIB: /Nothing was saved\. Open it again\..*computer.*memory/,
    UNAUTHORIZED: /signed out/,
  };
  for (const [code, words] of Object.entries(says)) {
    updates = 0;
    const [m, w] = await opening();
    if (!['LIB_DOWNLOAD', 'SEAL_LIB_HASH'].includes(code)) w.tell({ part: 1, of: 2, done: 0.5 }); // no library, no parts
    w.fail(code, 'technical words');
    await flush();
    assert.equal(alerts(m).length, 1, code);
    assert.match(alerts(m)[0], words);
    assert.doesNotMatch(m.text(), /technical|dispute|undefined/, code);
    assert.equal(updates, 1, 'the order may have moved on, or the session');
    assert.deepEqual(clock.active(), []);
    const keeps = ['DOWNLOAD_BROKE', 'PART_DAMAGED', 'RATE_LIMITED', 'OTHER_DELIVERY', 'UNAUTHORIZED'].includes(code);
    assert.equal(w.stopped > 0, !keeps, code);
    await m.press('Open your data');
    assert.equal(workers.at(-1) === w, keeps, `${code}: the parts that are here are in the worker, and one that failed is of no use`);
    assert.deepEqual(alerts(m), []);
    m.unmount();
    assert.ok(w.stopped, 'nothing stays when they leave');
  }
});

test('a refusal has the words of Junction41', async () => {
  const [m, w] = await opening();
  w.fail('REFUSED', "The data isn't here any more.");
  await flush();
  assert.deepEqual(alerts(m), ["The data isn't here any more. Nothing was saved."]);
});

test('what came whole and doesn\'t open is the seller\'s: the dispute is offered', async () => {
  const [m, w] = await opening();
  w.fail('CANNOT_OPEN');
  await flush();
  assert.match(alerts(m)[0], /doesn't open with your key.*Nothing was saved\./);
  assert.ok(m.text().includes(`You can open a dispute until ${shortTime(at(7 * 24 * 60 - 5))}.`));
  assert.deepEqual(buttons(m), ['Open a dispute', 'Open your data']);
});

test('an order that says that it is a skill is asked for as one at once', async () => {
  server['/v1/skills/iSeller/orchard-2026?edition=2'] = [200, { data: SKILL }];
  const m = await show(saleJob('released', { ...BOUGHT_WHOLE, sale: { ...BOUGHT_WHOLE.sale, rows: 0, edition: 2, kind: 'package' } }));
  await m.press('Open your skill');
  assert.equal(workers.at(-1).calls.length, 1, 'the address for data has no answer here, and wasn\'t needed');
});

test('no record of the edition: nothing is downloaded, and it isn\'t checked with another edition\'s', async () => {
  const none = (code) => [[404, { error: { code, message: 'x' } }], /description of the edition that you bought.*Nothing was downloaded\./];
  for (const [answer, words] of [none('EDITION_NOT_FOUND'), none('DATASET_NOT_FOUND'), [[0], /could not be reached/], [[502, 'x'], /HTTP_502/]]) {
    server['/v1/datasets/iSeller/orchard-2026?edition=3'] = answer;
    const m = await show();
    await m.press('Open your data');
    assert.match(alerts(m)[0], words);
    assert.ok(workers.every((w) => w.calls.length === 0 && w.stopped));
    assert.deepEqual(buttons(m), ['Open your data']);
  }
});

const STAYS = /What has come so far stays here until you leave this page: opening it again goes on from there\./;
test('the line broke with parts that are here: the next press goes on with them, also when that one doesn\'t get through', async () => {
  const [m, first] = await opening();
  first.tell({ part: 0, of: 3, done: 0.2 });
  first.fail('DOWNLOAD_BROKE');
  await flush();
  assert.doesNotMatch(m.text(), STAYS, 'nothing has come whole');
  assert.ok(first.stopped);
  await m.press('Open your data');
  const w = workers.at(-1);
  w.tell({ part: 2, of: 3, done: 0.7 });
  w.fail('DOWNLOAD_BROKE');
  await flush();
  assert.match(alerts(m)[0], /^The download broke off\. Nothing was saved\./);
  assert.match(m.text(), STAYS);
  const record = server['/v1/datasets/iSeller/orchard-2026?edition=3'];
  const refusal = (code) => ({ error: { code, message: 'x' } });
  for (const [answer, words] of [[[0], /could not be reached/], [[502, 'x'], /HTTP_502/], [[500, refusal('INTERNAL')], /INTERNAL/], [[404, refusal('EDITION_NOT_FOUND')], /Nothing was downloaded/]]) {
    server['/v1/datasets/iSeller/orchard-2026?edition=3'] = answer;
    await m.press('Open your data');
    assert.match(alerts(m)[0], words);
    assert.match(m.text(), STAYS, String(words));
  }
  server['/v1/datasets/iSeller/orchard-2026?edition=3'] = record;
  await m.press('Open your data');
  w.fail('REFUSED', "This part of your data can't be read just now.");
  await flush();
  assert.match(m.text(), STAYS, 'before any news of this press');
  await m.press('Open your data');
  assert.deepEqual([workers.length, w.calls.length, w.stopped], [2, 3, 0]);
  w.resolve(GOOD);
  await flush();
  assert.match(status(m), /^Your data is open/);
  assert.ok(w.stopped);
});

test('once all of it is here, it is opened and the parts go: nothing is said to stay, whatever goes wrong then', async () => {
  for (const code of ['SEAL_LIB', 'CANNOT_OPEN', undefined]) {
    const [m, w] = await opening();
    w.tell({ part: 2, of: 2, done: 1 });
    w.fail(code);
    await flush();
    assert.equal(alerts(m).length, 1);
    assert.doesNotMatch(m.text(), STAYS, String(code));
    assert.ok(w.stopped);
    m.unmount();
  }
});

const MINUTE = 60_000;
const wait = async (m, ms) => { m.act(() => clock.advance(ms)); await flush(); };
test('five minutes without a word once all of it is here: it may be this device, and only another one can tell', async () => {
  const [m, w] = await opening();
  await wait(m, 4 * MINUTE);
  w.tell({ part: 1, of: 1, done: 1 });
  await wait(m, 4.9 * MINUTE);
  assert.ok(!w.stopped, 'every word of the worker starts the time anew');
  await wait(m, 0.3 * MINUTE);
  assert.ok(w.stopped);
  assert.match(alerts(m)[0], /took longer than 5 minutes.*Nothing was saved\. Open it on another device.*If it takes as long there too, the data itself may be at fault\.$/);
  assert.match(m.text(), /may be at fault\. You can open a dispute until/);
  assert.deepEqual(buttons(m), ['Open your data'], 'the dispute is not the first thing to do');
  assert.equal(updates, 1);
  await m.press('Open your data');
  assert.notEqual(workers.at(-1), w);
});

test('five minutes without a word before that: the download, and nobody\'s data', async () => {
  for (const news of [null, { part: 0, of: 2, done: 0.4 }, { part: 1, of: 2, done: 0.6 }]) {
    const [m, w] = await opening();
    if (news) w.tell(news);
    await wait(m, 5.2 * MINUTE);
    assert.ok(w.stopped);
    assert.match(alerts(m)[0], /^The download broke off\. Nothing was saved\./);
    assert.doesNotMatch(m.text(), /dispute|longer/);
    assert.doesNotMatch(m.text(), STAYS, 'it went with the worker');
    await m.press('Open your data');
    assert.notEqual(workers.at(-1), w);
    m.unmount();
  }
});

test('a phone that slept, or a page that the browser froze, has not waited', async () => {
  for (const news of [{ part: 0, of: 2, done: 0.4 }, { part: 2, of: 2, done: 1 }]) {
    const [m, w] = await opening();
    w.tell(news);
    for (let i = 0; i < 5; i += 1) m.act(() => clock.freeze(60 * MINUTE));
    await wait(m, 4 * MINUTE);
    assert.deepEqual([w.stopped, alerts(m)], [0, []], JSON.stringify(news));
    w.resolve(GOOD);
    await flush();
    assert.match(status(m), /^Your data is open/);
    m.unmount();
  }
});

test('a browser that can\'t do it is told what it lacks', async () => {
  globalThis.__lacks = 'no-wasm';
  const m = await show();
  await m.press('Open your data');
  assert.match(alerts(m)[0], /WebAssembly/);
  assert.equal(workers.length, 0);
  sessionStorage.removeItem(`j41-sale-key:${KEY_NAME}`);
  const scan = await show();
  assert.deepEqual([alerts(scan), buttons(scan)], [[], ['Scan again to open']], 'not before the press');
});

// ── Nothing stays behind ────────────────────────────────────────────────────

test('whoever leaves or signs out in the middle leaves no worker, no limit and no data', async () => {
  const [m, w] = await opening();
  m.unmount();
  await flush();
  assert.equal(w.stopped > 0, true);
  assert.deepEqual([clock.active(), updates], [[], 0]);

  const [other, w2] = await opening();
  globalThis.__viewer = null;
  await other.again({});
  assert.ok(w2.stopped);
  assert.deepEqual(clock.active(), []);
  assert.deepEqual(alerts(other), [], 'that is no error');

  globalThis.__viewer = { verusId: 'iMe', identityName: 'me' };
  const third = await opened(GOOD);
  assert.equal(urls.size, 3);
  globalThis.__viewer = null;
  await third.again({});
  assert.deepEqual([links(third), urls.size], [[], 0]);
});

test('signed out while the record is on its way: the worker never hears of the key', async () => {
  let answer;
  const fetched = globalThis.fetch;
  globalThis.fetch = async (...args) => { await new Promise((r) => { answer = r; }); return fetched(...args); };
  const m = await show();
  m.click(m.button('Open your data'));
  await flush();
  globalThis.__viewer = null;
  await m.again({});
  answer();
  await flush();
  assert.ok(workers.every((w) => w.calls.length === 0 && w.stopped));
});

test('after a reload nothing goes on by itself, and the key that is kept opens it again', async () => {
  const [m] = await opening();
  m.unmount();
  const again = await show();
  assert.deepEqual([buttons(again), workers.length], [['Open your data'], 1]);
  await again.press('Open your data');
  assert.equal(workers[1].calls[0].ivkHex, 'thekey');
});

// ── Junction41 deletes its copy ─────────────────────────────────────────────

test('data that is open stays when Junction41 deletes its copy, right or wrong, and says that this is the last one', async () => {
  const LAST = /Nothing is saved yet, and Junction41 has no copy any more\. Save/;
  for (const result of [GOOD, wrong([{ code: 'ROW_PROOF', detail: 'x' }])]) {
    const m = await opened(result);
    const before = links(m);
    assert.doesNotMatch(m.text(), LAST);
    await m.again({ canOpen: false });
    assert.deepEqual(links(m), before);
    assert.equal(urls.size, before.length, 'and the links lead to it');
    assert.match(m.text(), LAST);
    m.unmount();
    assert.equal(urls.size, 0);
  }
});

test('the seller sends it again while the first data is open: that stays until the new data is opened, and nothing counts as saved then', async () => {
  const bad = wrong([{ code: 'ROW_PROOF', detail: 'x' }]);
  const m = await opened(bad);
  const save = m.find((n) => n.type === 'a');
  m.act(() => save.props.onClick());
  assert.doesNotMatch(m.text(), /Nothing is saved yet/);
  const before = links(m);
  assert.doesNotMatch(m.text(), /sent the data again/);
  await m.again({ job: saleJob('released', { sale: { deliveryNumber: 2 } }) });
  assert.deepEqual([links(m), globalThis.__found['j-sale']], [before, null], 'what was found is about the first data');
  assert.match(m.text(), /The seller has sent the data again\. What is open here is what they sent first\./);
  await m.press('Open the new data');
  assert.equal(urls.size, 0);
  workers.at(-1).resolve(GOOD);
  await flush();
  assert.match(m.text(), /Your data is open.*Nothing is saved yet/);
  assert.doesNotMatch(m.text(), /sent the data again|Open the new data/);
  assert.equal(globalThis.__found['j-sale'].ok, true);
});

test('a check that runs when the copy is deleted goes on to its end', async () => {
  const [m, w] = await opening();
  w.tell({ part: 1, of: 1, done: 1 });
  await m.again({ canOpen: false });
  assert.ok(!w.stopped);
  assert.match(status(m), /^Opening and checking it\./);
  w.resolve(GOOD);
  await flush();
  assert.equal(links(m).length, 3);
});

test('nothing is offered that can\'t be opened any more', async () => {
  const gone = async (m) => { await m.again({ canOpen: false }); assert.equal(m.text(), ''); };
  await gone(await show());
  const [m, w] = await opening();
  await m.again({ canOpen: false });
  w.fail('REFUSED', "The data isn't here any more.");
  await flush();
  assert.equal(m.text(), '', 'the card says that it is deleted');

  const told = [];
  const onUnsaved = (is) => { told.push(is); };
  const [half, w2] = await opening(undefined, { onUnsaved });
  w2.tell({ part: 1, of: 2, done: 0.5 });
  w2.fail('DOWNLOAD_BROKE');
  await flush();
  assert.deepEqual([told.at(-1), w2.stopped], [true, 0]);
  await half.again({ canOpen: false, onUnsaved });
  assert.deepEqual([half.text(), told.at(-1), w2.stopped > 0], ['', false, true], 'parts without the rest are of no use');
  sessionStorage.removeItem(`j41-sale-key:${KEY_NAME}`);
  await gone(await show());
});

// ── Saved or not ────────────────────────────────────────────────────────────

test('from the press until it is saved, the page it is on is told not to let it go', async () => {
  let told = [];
  const onUnsaved = (is) => { told.push(is); };
  const at = () => told.at(-1) ?? false;
  const [m, w] = await opening(undefined, { onUnsaved });
  assert.equal(at(), true, 'on its way');
  w.resolve(GOOD);
  await flush();
  assert.equal(at(), true, 'open, and not saved');
  m.click(m.find((n) => n.type === 'a'));
  await flush();
  assert.equal(at(), false);
  assert.doesNotMatch(m.text(), /Nothing is saved yet/);
  assert.match(m.text(), /Check that it is in your downloads before you leave this page/);
  assert.equal(links(m).length, 3, 'in another format too');

  const [other, w2] = await opening(undefined, { onUnsaved });
  w2.fail('CANNOT_OPEN');
  await flush();
  assert.equal(at(), false, 'there is nothing to lose');
  await other.press('Open your data');
  workers.at(-1).tell({ part: 1, of: 2, done: 0.5 });
  workers.at(-1).fail('DOWNLOAD_BROKE');
  await flush();
  assert.equal(at(), true, 'some of it is here');
  other.unmount();
  assert.equal(at(), false);
  told = [];
  await show(undefined, { onUnsaved });
  assert.deepEqual(told, []);
});

// ── The key is gone ─────────────────────────────────────────────────────────

const KEYREQ = '/v1/datasets/sales/iSeller/7/keyreq';
/** A tab without the key, whose wallet answers with the key of this address. */
function walletHas(addressHex) {
  globalThis.__walletKey = { addressHex, ivkHex: 'fromwallet', requestIdHex: CHALLENGE[1], wrapped: true };
  server[KEYREQ] = [200, { challengeId: CHALLENGE[0], deeplink: 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/request', expectedSigner: 'iMe' }];
  server[`${KEYREQ}/${CHALLENGE[0]}`] = [200, { data: { status: 'answered', lastError: null, answer: { epk: 'ee', objectdata: 'dd' } } }];
}

test('no key in this tab: one scan for the number of this sale, and it opens by itself', async () => {
  sessionStorage.removeItem(`j41-sale-key:${KEY_NAME}`);
  walletHas(SEAL_TO);
  const m = await show();
  assert.match(m.text(), /61\.0 KB to download\..*Get your key again Your key isn't in this tab/);
  assert.deepEqual(buttons(m), ['Scan again to open']);
  assert.deepEqual(asked, []);
  let later = 0;
  await m.again({ onUpdate: () => { later += 1; } });
  await m.press('Scan again to open');
  assert.deepEqual(asked.slice(0, 2), [`POST ${KEYREQ}`, `GET ${KEYREQ}/${CHALLENGE[0]}`], 'no new number');
  const w = workers.find(({ calls }) => calls.length > 0);
  assert.equal(w.calls[0].ivkHex, 'fromwallet');
  assert.equal(recallKey(KEY_NAME).about.addressHex, SEAL_TO);
  assert.match(status(m), /Getting ready/);
  w.fail('DOWNLOAD_BROKE');
  await flush();
  assert.deepEqual([updates, later], [0, 1], 'it is opened with what the order is by now');
});

test('a reload while the phone is out goes on waiting for it', async () => {
  sessionStorage.removeItem(`j41-sale-key:${KEY_NAME}`);
  walletHas(SEAL_TO);
  server[`${KEYREQ}/${CHALLENGE[0]}`] = [200, { data: { status: 'pending', lastError: null, answer: null } }];
  const m = await show();
  await m.press('Scan again to open');
  m.unmount();
  const again = await show();
  assert.match(again.text(), /Waiting for your phone\./);
  assert.ok(again.find((n) => n.props['data-qr']));
});

test('another wallet than the one that bought it: said, not kept, and nothing is downloaded', async () => {
  sessionStorage.removeItem(`j41-sale-key:${KEY_NAME}`);
  walletHas('ab'.repeat(43));
  const m = await show();
  await m.press('Scan again to open');
  assert.match(alerts(m)[0], /^This is another wallet than the one you bought with\./);
  assert.equal(recallKey(KEY_NAME), null);
  assert.ok(workers.every((w) => w.calls.length === 0));
  walletHas(SEAL_TO);
  await m.press('Ask again');
  assert.ok(workers.some((w) => w.calls.length === 1), 'the right one opens it');
});

test('a key that is kept for another address isn\'t tried, and stays', async () => {
  rememberKey(KEY_NAME, 'otherkey', { seller: 'iSeller', sale: 7, addressHex: 'ab'.repeat(43) });
  const m = await show();
  assert.deepEqual(buttons(m), ['Scan again to open']);
  walletHas('99'.repeat(43));
  await m.press('Scan again to open');
  assert.match(alerts(m)[0], /another wallet/);
  assert.equal(recallKey(KEY_NAME).ivkHex, 'otherkey');
});

test('a key that went meanwhile is asked for again', async () => {
  const m = await show();
  sessionStorage.removeItem(`j41-sale-key:${KEY_NAME}`);
  await m.press('Open your data');
  assert.deepEqual([buttons(m), workers.length], [['Scan again to open'], 0]);
});

// ── The keyboard ────────────────────────────────────────────────────────────

test('the focus doesn\'t fall off the page when the button that had it goes', async () => {
  sessionStorage.removeItem(`j41-sale-key:${KEY_NAME}`);
  const scan = await show(undefined, undefined, { focus: true });
  assert.deepEqual(scan.focus.scrolled, [], 'an order that is only read stays where it is');
  walletHas(SEAL_TO);
  scan.focusOn(scan.button('Scan again to open'));
  await scan.press('Scan again to open');
  assert.ok(scan.focus.scrolled.length > 0);
  assert.match(scan.focused()?.props.className, /^sale-open\b/);
  scan.unmount();
  workers = [];

  const m = await show(undefined, undefined, { focus: true });
  assert.deepEqual(m.focus.scrolled, []);
  m.focusOn(m.button('Open your data'));
  await m.press('Open your data');
  assert.match(m.focused()?.props.className, /^sale-open\b/);
  workers[0].resolve(GOOD);
  await flush();
  assert.match(m.focused()?.props.className, /^sale-open\b/);
});

// ── A skill ─────────────────────────────────────────────────────────────────

test('a skill: the record is asked for as a skill, and the zip can be saved with how to add it by hand', async () => {
  const m = await openedSkill({});
  assert.deepEqual(asked.slice(0, 2), ['GET /v1/datasets/iSeller/orchard-2026?edition=2', 'GET /v1/skills/iSeller/orchard-2026?edition=2']);
  assert.deepEqual(workers[0].calls[0].record, SKILL);
  assert.deepEqual(links(m), [['Save the zip', 'tides.zip']]);
  assert.match(m.text(), /Your skill is here.*Its 2 files are the ones on the seller's list\. Junction41 hasn't looked inside and can't say that it is safe\./);
  assert.match(m.text(), /How to add it to your AI program.*Unpack the zip into a new, empty folder/);
  assert.doesNotMatch(m.text(), /acts by itself|didn't say|withdrawn/);
});

test('a skill of one file is said as one', async () => {
  const m = await openedSkill({ files: 1 });
  assert.match(m.text(), /Its one file is the one on the seller's list\. Junction41 hasn't looked inside/);
});

test('what acts by itself stands in red, and what the seller did not say under it; a withdrawn one says so first', async () => {
  const acts = [{ code: 'RIGHTS', file: 'SKILL.md', line: 3, lastLine: 3, text: 'allowed-tools: Bash', programs: ['Claude Code'], message: 'The skill allows itself these tools. Known from Claude Code.' }];
  const m = await openedSkill({ acts, notSaid: ["Not in the seller's list: the website a.example, in get.py, line 2."], more: true }, { withdrawn: { reason: 'harmful', day: '2026-12-24', says: 'It was reported as harmful.' } });
  assert.match(m.text(), /This skill was withdrawn on 2026-12-24\. It was reported as harmful\..*This acts by itself.*SKILL\.md, line 3: The skill allows itself these tools\. Known from Claude Code\..*allowed-tools: Bash.*What the seller didn't say.*a\.example.*There are more than are shown here\./);
});

/** A skill bought, sealed and opened by what the site's real worker does, with no stand-in but the network. */
async function reallyOpened(sold, { manifest, parts }) {
  const { createCore } = await loadModule('sovdata/workerCore.js');
  const { addressHex, ivkHex } = keyOf('mia');
  const job = orderOf(sold);
  const sealed = `/v1/jobs/${job.id}/sealed`;
  Object.assign(server, {
    [`/v1/skills/iSeller/tides?edition=${sold.record.edition.number}`]: [200, { data: sold.record }], [sealed]: [200, { data: { deliveryNumber: 1, manifest } }],
    ...Object.fromEntries(parts.map((part, i) => [`${sealed}/1/parts/${i + 1}`, [200, part]])),
  });
  rememberKey(KEY_NAME, ivkHex, { seller: 'iSeller', sale: 7, addressHex });
  const m = await show(job);
  await m.press('Open your skill');
  const { calls: [message], ...w } = workers.at(-1);
  const answer = await createCore({ loadRaw: async () => WASM })({ type: 'openSale', ...message }, w.tell);
  if (answer.error) w.fail(answer.error.code, answer.error.message);
  else w.resolve(answer);
  await flush();
  return m;
}
const said = (m) => m.hosts().filter((n) => n.type === 'li').map((n) => m.textOf(n));

test('around the opening of a skill every sentence says "skill", also when it does not open', async () => {
  server['/v1/skills/iSeller/orchard-2026?edition=3'] = [200, { data: SKILL }];
  const job = saleJob('released', SKILL_ORDER);
  const texts = [];
  for (const code of ['CANNOT_OPEN', 'PART_DAMAGED', 'REFUSED', 'NO_RECORD', 'TOO_LONG']) {
    const m = await show(job);
    await m.press('Open your skill');
    workers.at(-1).fail(code);
    await flush();
    assert.equal(alerts(m).length, 1, code);
    texts.push(m.text());
    m.unmount();
  }
  const m = await show(job);
  await m.press('Open your skill');
  workers.at(-1).resolve({ ...GOOD, rows: 0, bytes: 700, skill: LOOKED, blobs: { file: new Blob(['PK']) } });
  await flush();
  await m.again({ job: { ...job, sale: { ...job.sale, deliveryNumber: 2 } } });
  assert.match(m.text(), /The seller has sent the skill again\. .* before you open the new skill\./);
  sessionStorage.removeItem(`j41-sale-key:${KEY_NAME}`);
  const scan = await show(job);
  assert.match(scan.text(), /makes the same one again, and the skill opens with it\./);
  for (const text of [...texts, m.text(), scan.text()]) assert.doesNotMatch(text, /\bdata(set)?\b/i);
});

test('a skill as the dispatcher packs and seals it opens, and can be saved', async () => {
  const { sold, delivery } = dispatchersSkill();
  const m = await reallyOpened(sold, delivery);
  assert.match(m.text(), /Your skill is here ?385 B\. Byte for byte edition 2 as the seller published it\..*Its 2 files are the ones on the seller's list\./);
  assert.deepEqual([links(m), alerts(m)], [[['Save the zip', 'tides.zip']], []]);
  assert.equal(globalThis.__found['j-sale'].ok, true);
});

test('a skill that nobody should unpack is not saved: why, with the file, and the way to a dispute', async () => {
  const sealTo = keyOf('mia').addressHex;
  const packages = [
    [sellSkill(TIDES, { sealTo, zip: zipOf({ ...TIDES, '../out.sh': 'echo' }) }), 'The package breaks the rules for a skill.', /^\.\.\/out\.sh leads out of the folder/],
    [sellSkill(TIDES, { sealTo, listed: { ...TIDES, 'scripts/tides.py': 'print()' } }), "Its files aren't those of the list that the seller published with it.", /scripts\/tides\.py/],
  ];
  for (const [sold, what, which] of packages) {
    const m = await reallyOpened(sold, deliver(sold, orderOf(sold).jobHash));
    assert.match(m.text(), /^This isn't what you ordered.*You can open a dispute until.*Nothing was saved, so nothing of it is on this computer/);
    const [first, second, ...more] = said(m);
    assert.deepEqual([first, more, links(m)], [what, [], []]);
    assert.match(second, which);
    assert.deepEqual(globalThis.__found['j-sale'], { ok: false, complete: true, says: [first, second] }, 'the window of a dispute hears both');
    m.unmount();
  }
});
