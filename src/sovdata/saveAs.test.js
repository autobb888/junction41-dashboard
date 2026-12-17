// What is saved: the formats of a dataset, the names of the files, and what stands in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadModule } from '../test-utils/loadModule.js';

const { filesOf, formatsFor, safeFileName, toCsv } = await loadModule('sovdata/saveAs.js');
const { MEDIA_TYPES } = await loadModule('sovdata/shared/index.ts');
const vectors = JSON.parse(fs.readFileSync(new URL('../../test/fixtures/csv-vectors.json', import.meta.url)));

const utf8 = (text) => new TextEncoder().encode(text);
const named = (...names) => names.map((name) => ({ name, type: 'string' }));
const ROWS = { datasetId: 'orchard-2026', kind: 'rows', fields: named('a', 'b'), edition: { number: 3 } };
const file = (fileName, mediaType = 'application/pdf') => ({ datasetId: 'the-guide', kind: 'file', fields: [], edition: { number: 1 }, fileName, mediaType });

// ---- CSV ----

for (const { name, fields, rows, csv } of vectors.cases) {
  test(`CSV, as everybody writes it: ${name}`, () => {
    assert.equal([...toCsv(rows.map((row) => JSON.parse(row)), named(...fields))].join(''), csv);
  });
}

// ---- The formats and the names ----

test('rows are saved as JSON Lines, JSON or CSV, and a file as itself', () => {
  assert.deepEqual(formatsFor(ROWS), [
    { id: 'jsonl', label: 'JSON Lines', name: 'orchard-2026-edition-3.jsonl', type: 'application/octet-stream' },
    { id: 'json', label: 'JSON', name: 'orchard-2026-edition-3.json', type: 'application/json' },
    { id: 'csv', label: 'CSV', name: 'orchard-2026-edition-3.csv', type: 'text/csv' },
  ]);
  assert.deepEqual(formatsFor(file('Harbour guide.pdf')), [{ id: 'file', label: 'file', name: 'Harbour guide.pdf', type: 'application/pdf' }]);
});

test('the browser is told the six types that a seller can sell, and of anything else only that it is bytes', () => {
  assert.equal(MEDIA_TYPES.length, 6);
  for (const type of MEDIA_TYPES) {
    const [format] = formatsFor(file('x', type));
    assert.equal(format.type, type);
    assert.match(format.name, /^x\.[a-z]{2,4}$/, type);
  }
  for (const type of ['text/html', 'image/svg+xml', 'constructor', '', undefined, null]) {
    const [format] = formatsFor({ ...file('page.html'), mediaType: type });
    assert.deepEqual([format.type, format.name], ['application/octet-stream', 'page.html.bin'], String(type));
  }
});

test('a name is one name: no path, no hidden character, 80 characters, and the ending of its type', () => {
  const long = safeFileName(file(`${'x'.repeat(296)}.pdf`));
  assert.equal(long, `${'x'.repeat(76)}.pdf`);
  assert.equal([...safeFileName(file(`${'🎬'.repeat(100)}.pdf`))].length, 80, 'counted in characters, and none is cut in two');
  assert.ok(safeFileName(file(`${'🎬'.repeat(100)}.pdf`)).isWellFormed());
  for (const [given, expected, type] of [
    ['../../x.pdf', 'x.pdf'],
    ['..\\..\\x.pdf', 'x.pdf'],
    ['C:\\guides/x.pdf', 'x.pdf'],
    ['/', 'the-guide.pdf'],
    ['..', 'the-guide.pdf'],
    ['', 'the-guide.pdf'],
    [undefined, 'the-guide.pdf'],
    ['.pdf', 'pdf.pdf'],
    ['.bashrc', 'bashrc.pdf'],
    ['guide\u202Efdp.exe', 'guidefdp.exe.pdf'],
    ['a\u0000b\nc\td\u200B\u2066e.pdf', 'abc de.pdf'],
    ['Guide.PDF', 'Guide.PDF'],
    ['Guide.PDF', 'Guide.PDF.txt', 'text/plain'],
    ['notes.markdown', 'notes.markdown', 'text/markdown'],
    ['notes', 'notes.md', 'text/markdown'],
    ['v1.2', 'v1.2.pdf'],
    ['Führer für Häfen.pdf', 'Führer für Häfen.pdf'],
  ]) assert.equal(safeFileName(file(given, type)), expected, JSON.stringify(given));
});

// ---- The files ----

const LINES = '{"a":12345678901234567890,"b":"=1"}\n{"b":"x","a":1.50, "c":[1]}\n';
const texts = async (files) => Object.fromEntries(await Promise.all(Object.entries(files).map(async ([id, blob]) => [id, await blob.text()])));

test('the files of rows: the bytes as they came, the same rows as one list with every digit, and a table', async () => {
  const files = filesOf(utf8(LINES), ROWS);
  assert.deepEqual(Object.entries(files).map(([id, blob]) => [id, blob.type]), [['jsonl', 'application/octet-stream'], ['json', 'application/json'], ['csv', 'text/csv']]);
  assert.deepEqual(await texts(files), {
    jsonl: LINES,
    json: '[\n{"a":12345678901234567890,"b":"=1"},\n{"b":"x","a":1.50, "c":[1]}\n]\n',
    csv: 'a,b\r\n12345678901234567000,\'=1\r\n1.5,x\r\n',
  });
  assert.deepEqual(JSON.parse(await files.json.text()).length, 2);
  const start = async (id) => [...new Uint8Array(await files[id].arrayBuffer())].slice(0, 3);
  assert.deepEqual(await start('csv'), [0xEF, 0xBB, 0xBF], 'the byte order mark, which text() leaves out');
  assert.deepEqual([await start('json'), await start('jsonl')], [[...utf8('[\n{')], [...utf8('{"a')]], 'for programs, which need none');
});

test('a last line without its line break is a row too, and no rows are an empty list', async () => {
  assert.equal(await filesOf(utf8('{"a":1}\n{"a":2}'), ROWS).json.text(), '[\n{"a":1},\n{"a":2}\n]\n');
  const none = await texts(filesOf(new Uint8Array(0), ROWS));
  assert.deepEqual([none.jsonl, JSON.parse(none.json), none.csv], ['', [], 'a,b\r\n']);
});

test('a long list is put together between two rows, never in the middle of a letter', async () => {
  const lines = Array.from({ length: 12 }, (_, i) => `{"a":"${'é€𐍈'.repeat(22_000 + i)}"}`); // 200 KB each, so that there are pieces
  const text = await filesOf(utf8(`${lines.join('\n')}\n`), ROWS).json.text();
  assert.ok(text === `[\n${lines.join(',\n')}\n]\n`); // assert.equal would spend minutes on showing the difference
});

test('a file is saved byte for byte, whatever is in it', async () => {
  const bytes = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) % 256);
  const files = filesOf(bytes, file('x.pdf'));
  assert.deepEqual(Object.keys(files), ['file']);
  assert.deepEqual(new Uint8Array(await files.file.arrayBuffer()), bytes);
});

test('what can\'t be read as rows is saved as it came, and not as something that isn\'t there', async () => {
  for (const bad of ['{"a":1}\nnot json\n', 'not json\n{"a":1}\n', '{"a":1}\n\n', '[1]\n', '\uFEFF{"a":1}\n']) {
    const files = filesOf(utf8(bad), ROWS);
    assert.deepEqual(Object.keys(files), ['jsonl'], JSON.stringify(bad));
    assert.deepEqual(new Uint8Array(await files.jsonl.arrayBuffer()), utf8(bad));
  }
});

test('a table without columns is none', () => {
  assert.deepEqual(Object.keys(filesOf(utf8('{"a":1}\n'), { ...ROWS, fields: [] })), ['jsonl', 'json']);
});

test('lines that take too long cost the other formats, never the data', (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const parse = JSON.parse;
  t.mock.method(JSON, 'parse', (text) => { now += 20_000; return parse(text); });
  assert.deepEqual(Object.keys(filesOf(utf8('{}\n'.repeat(2)), ROWS)), ['jsonl', 'json', 'csv']);
  assert.deepEqual(Object.keys(filesOf(utf8('{}\n'.repeat(9)), ROWS)), ['jsonl']);
});

test('a million short rows, and a row with more keys than it has columns', async () => {
  const files = filesOf(utf8('{"a":1}\n'.repeat(1_000_000)), ROWS); // there is no table if it takes more than a minute
  assert.equal(files.csv.size, '\xEF\xBB\xBFa,b\r\n'.length + '1,\r\n'.length * 1_000_000);
  assert.equal(files.json.size, 7_000_000 + ',\n'.length * 999_999 + '[\n\n]\n'.length);
  const keys = (n) => utf8(`{${Array.from({ length: n }, (_, i) => `"${i.toString(36)}":1`).join()}}\n`);
  assert.equal(await filesOf(keys(25_000), ROWS).csv.text(), 'a,b\r\n1,1\r\n');
  assert.deepEqual(Object.keys(filesOf(keys(50_000), ROWS)), ['jsonl'], 'longer than a row can be');
});
