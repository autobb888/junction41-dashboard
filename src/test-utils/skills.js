// Test-only: packages of skills as a seller packs them, and what Junction41 says of them (GET /v1/skills and /v1/skills/:seller/:id).
import { Buffer } from 'node:buffer';
import zlib from 'node:zlib';
import { sha256 } from '@noble/hashes/sha2.js';
import { loadModule } from './loadModule.js';

const { fileList, isScript, SAYS, scriptsFirst } = await loadModule('sovskills/index.ts');
const utf8 = (text) => new TextEncoder().encode(text);
const hex = (bytes) => Buffer.from(bytes).toString('hex');

/** An ordinary zip of `files`, { path: text or bytes }, none of them packed. */
export function zipOf(files) {
  const heads = []; const lists = []; let at = 0;
  for (const [path, content] of Object.entries(files)) {
    const [name, bytes] = [Buffer.from(path), Buffer.from(content)];
    const same = Buffer.alloc(26); // from the version on, as far as the length of the extra field
    same.writeUInt16LE(20, 0); same.writeUInt16LE(0x0800, 2); same.writeUInt32LE(0x21, 6);
    same.writeUInt32LE(zlib.crc32(bytes), 10); same.writeUInt32LE(bytes.length, 14); same.writeUInt32LE(bytes.length, 18); same.writeUInt16LE(name.length, 22);
    const place = Buffer.alloc(14); place.writeUInt32LE(at, 10);
    heads.push(Buffer.from('PK\x03\x04'), same, name, bytes);
    lists.push(Buffer.from('PK\x01\x02\x14\x00'), same, place, name);
    at += 30 + name.length + bytes.length;
  }
  const list = Buffer.concat(lists);
  const end = Buffer.alloc(18); const count = Object.keys(files).length;
  end.writeUInt16LE(count, 4); end.writeUInt16LE(count, 6); end.writeUInt32LE(list.length, 8); end.writeUInt32LE(at, 12);
  return new Uint8Array(Buffer.concat([...heads, list, Buffer.from('PK\x05\x06'), end]));
}

export const TIDES = {
  'SKILL.md': '---\nname: tides\ndescription: Reads a tide table.\n---\nRun python3 scripts/tides.py and say when the water is high.\n',
  'scripts/tides.py': 'import json\nprint(json.load(open("tides.json")))\n',
};
const NEEDS = { programs: ['python3'], websites: [], folders: [], keys: [] };

/** What Junction41 says of an edition for good. `listed`: the files that the seller's list names, if others than the package has. */
export function skillRecord(files = TIDES, { listed = files, zip = zipOf(files), ...over } = {}) {
  const list = fileList(Object.entries(listed).map(([path, text]) => ({ path, bytes: utf8(text) })), { sha256 });
  return {
    sellerVerusId: 'iSeller', datasetId: 'tides', kind: 'package', rows: 0, bytes: zip.length, fields: [], fileName: 'tides.zip', mediaType: 'application/zip',
    edition: { number: 2, date: '2026-12-01', sha256: hex(sha256(zip)), rowsRoot: null }, format: 'skill-md', licence: 'MIT', needs: NEEDS,
    filesSha256: list.sha256, files: scriptsFirst(list.files).map((f) => ({ ...f, isScript: isScript(f.path) })), withdrawn: null, found: { nothing: 0, warnings: 0 }, results: [], ...over,
  };
}

/** A row of GET /v1/skills, and with `page` everything of GET /v1/skills/:seller/:id. */
export function skillForSale({ page = false, free = false, ...over } = {}) {
  const { sellerVerusId, format, licence, found, needs, filesSha256, files, results, withdrawn, ...record } = skillRecord(); // eslint-disable-line no-unused-vars
  return {
    ...record, seller: sellerVerusId, sellerName: 'harbour', title: 'Tide tables', description: 'Says when the water is high.', pricing: null,
    wholePrice: free ? null : { currency: 'VRSCTEST', amount: '0.5' }, contractTerms: null, contractTermsHash: null, ifBad: null, serviceId: 's-skills', catalogState: 'verified',
    free, format, licence, found,
    ...(page && { needs, filesSha256, files, freeAt: free ? 'https://seller.example/j41/skills/iSeller/tides/2/package.zip' : null, results, warning: null, says: { notLookedAt: SAYS.notLookedAt, laterEditions: "You get this edition. A later one isn't included." } }),
    ...over,
  };
}
