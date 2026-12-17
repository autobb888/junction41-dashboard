// What a person saves of the data they bought: the formats, the names of the files, and the files. The sale worker makes the
// files, and the page reads what they are called.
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
  if (record.kind === 'file') return [{ id: 'file', label: 'file', name: safeFileName(record), type: ENDINGS.has(record.mediaType) ? record.mediaType : BYTES }];
  const name = (ending) => `${record.datasetId}-edition-${record.edition.number}.${ending}`;
  return [['jsonl', 'JSON Lines', BYTES], ['json', 'JSON', 'application/json'], ['csv', 'CSV', 'text/csv']].map(([id, label, type]) => ({ id, label, name: name(id), type }));
}

/**
 * An apostrophe keeps a spreadsheet from reading a formula in a text: at its beginning, and where some spreadsheets cut a cell
 * in two, whatever stands around it. That is at a semicolon, a tab or a line break.
 */
const asText = (text) => text.replace(/(^|[;\t\r\n])([ "]*)(?=[=+\-@])/g, "$1$2'");

function cell(value) {
  if (value === null || value === undefined) return '';
  const text = ['number', 'boolean'].includes(typeof value) ? String(value) : asText(typeof value === 'string' ? value : JSON.stringify(value));
  return /[",;\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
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
function* linesOf(content) {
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
 * A file for each format, by its id. Rows are only in the first one if a line can't be read as a row, or if reading them
 * takes too long: a list that leaves something out would pass for the data.
 */
export function filesOf(content, record) {
  const files = rawFile(content, record);
  const [, json, csv] = formatsFor(record);
  if (!json) return files;
  const end = performance.now() + MAKING_LIMIT_MS;
  let isAll = true;
  function* rows() {
    for (const line of linesOf(content)) {
      const row = parseRow(line);
      isAll = row !== null && performance.now() < end;
      if (!isAll) return;
      yield row;
    }
  }
  const table = writer(csv.type);
  for (const line of toCsv(rows(), record.fields)) table.add(line);
  if (!isAll) return files;
  files.json = listOf(content, json.type);
  if (record.fields.length > 0) files.csv = table.file();
  return files;
}
