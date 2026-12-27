// What a person saves of the data they bought: the formats, the names of the files, and the files. The sale worker makes the
// files, and the page reads what they are called.
import { failure } from '../utils/fetchWithin.js';
import { withoutHidden } from '../utils/visibleText.js';
import { parseRow } from './shared/index.ts';

const BYTES = 'application/octet-stream';
const MAX_NAME = 80;
const PIECE = 1 << 20;
const MAKING_LIMIT_MS = 60_000;
const UTF8 = new TextDecoder();

/** The endings of the types that a seller can sell (shared/catalog.ts has the same). A name without one gets the first. */
const ENDINGS = new Map([
  ['application/pdf', ['pdf']],
  ['application/epub+zip', ['epub']],
  ['text/plain', ['txt']],
  ['text/markdown', ['md', 'markdown']],
  ['text/csv', ['csv']],
  ['application/json', ['json']],
  ['application/zip', ['zip']],
]);

/** The name of a file, from its record: a name alone, whatever stands there. */
export function safeFileName({ fileName, mediaType, datasetId }) {
  const last = String(fileName ?? '').split(/[/\\]/).pop();
  const name = withoutHidden(last).replace(/\n/g, '').trim().replace(/^\.+/, '');
  const endings = ENDINGS.get(mediaType) ?? ['bin'];
  const dot = name.lastIndexOf('.');
  const hasOwn = dot > 0 && endings.includes(name.slice(dot + 1).toLowerCase());
  const [stem, ending] = hasOwn ? [name.slice(0, dot), name.slice(dot + 1)] : [name, endings[0]];
  return `${[...(stem || datasetId)].slice(0, MAX_NAME - ending.length - 1).join('')}.${ending}`;
}

/** In what a dataset can be saved: [{ id, label, name, type }]. The first is always the data as it came. */
export function formatsFor(record) {
  if (record.kind !== 'rows') return [{ id: 'file', label: record.kind === 'package' ? 'zip' : 'file', name: safeFileName(record), type: ENDINGS.has(record.mediaType) ? record.mediaType : BYTES }];
  const name = (ending) => `${record.datasetId}-edition-${record.edition.number}.${ending}`;
  return [['jsonl', 'JSON Lines', BYTES], ['json', 'JSON', 'application/json'], ['csv', 'CSV', 'text/csv']].map(([id, label, type]) => ({ id, label, name: name(id), type }));
}

/**
 * An apostrophe keeps a spreadsheet from reading a formula in a text: at its beginning, and where some spreadsheets cut a cell
 * in two, whatever stands around it. That is at a semicolon, a tab or a line break.
 */
const asText = (text) => text.replace(/(^|[;\t\r\n])([ "]*)(?=[=+\-@])/g, "$1$2'");

function jsonOf(value) {
  try {
    return JSON.stringify(value);
  } catch { // it goes down step by step, and JSON.parse can read what is too deep for that
    throw failure('TOO_DEEP');
  }
}

/** Every text in quote marks, so that a negative number and the text behind it can't be read as one formula. */
function cell(value) {
  if (value === null || value === undefined) return '';
  if (['number', 'boolean'].includes(typeof value)) return String(value);
  return `"${asText(typeof value === 'string' ? value : jsonOf(value)).replaceAll('"', '""')}"`;
}

const BYTE_ORDER_MARK = '\uFEFF'; // without it Excel garbles letters like ü

/** The lines of a CSV file (RFC 4180), each with its line break. Its columns are the fields of the record. */
export function* toCsv(rows, fields) {
  const names = fields.map(({ name }) => name);
  const line = (values) => `${values.map(cell).join()}\r\n`;
  yield BYTE_ORDER_MARK + line(names);
  for (const row of rows) yield line(names.map((name) => (Object.hasOwn(row, name) ? row[name] : null)));
}

/** The lines without their line breaks: windows on the content, not copies. */
export function* linesOf(content) {
  for (let at = 0; at < content.length;) {
    const found = content.indexOf(10, at);
    const end = found === -1 ? content.length : found;
    yield content.subarray(at, end);
    at = end + 1;
  }
}

/** Puts a file together from text. It hands every piece to the browser, so that the whole file is never in memory here. */
function writer(type) {
  const pieces = [];
  let text = '';
  return {
    add(more) {
      text += more;
      if (text.length < PIECE) return;
      pieces.push(new Blob([text]));
      text = '';
    },
    file: () => new Blob([...pieces, text], { type }),
  };
}

/** The rows, one by one. Throws at a line that is none, and when reading them takes too long. */
function* rowsOf(content) {
  const end = performance.now() + MAKING_LIMIT_MS;
  for (const line of linesOf(content)) {
    const row = parseRow(line);
    if (row === null) throw failure('UNREADABLE');
    if (performance.now() >= end) throw failure('TIME');
    yield row;
  }
}

/** The data as it came, alone. */
export function rawFile(content, record) {
  const [{ id, type }] = formatsFor(record);
  return { [id]: new Blob([content], { type }) };
}

/** The rows as a list: their own text, so that no digit is lost. A line break is between two rows, and never in one. */
function listOf(content, type) {
  const list = writer(type);
  list.add('[\n');
  const end = content.length - (content.at(-1) === 10 ? 1 : 0);
  for (let at = 0, next; at < end; at = next) {
    next = content.indexOf(10, at + PIECE) + 1 || end;
    list.add(UTF8.decode(content.subarray(at, Math.min(next, end))).replaceAll('\n', ',\n'));
  }
  list.add('\n]\n');
  return list.file();
}

/**
 * A file for each format, by its id, and why one is missing: UNREADABLE, TIME, TOO_DEEP, NO_COLUMNS or NO_ROOM. The data as it
 * came is always there, and whatever goes wrong with another format costs that one alone. None is made of a part of the rows: it
 * would pass for the data.
 */
export function filesOf(content, record) {
  const files = rawFile(content, record);
  const missing = {};
  const [, json, csv] = formatsFor(record);
  if (!json) return { files, missing };
  const make = ({ id }, how) => {
    try {
      files[id] = how();
    } catch (e) {
      missing[id] = typeof e?.code === 'string' ? e.code : 'NO_ROOM'; // A browser's own error can have a number there.
    }
  };
  make(csv, () => {
    if (record.fields.length === 0) throw failure('NO_COLUMNS');
    const table = writer(csv.type);
    for (const line of toCsv(rowsOf(content), record.fields)) table.add(line);
    return table.file();
  });
  make(json, () => {
    const rows = rowsOf(content);
    while (!files.csv && !rows.next().done); // each line has to be a row: the table has seen to that already
    return listOf(content, json.type);
  });
  return { files, missing };
}
