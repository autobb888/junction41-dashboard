// Test-only (and for scripts/swam-preview.mjs): a seller of datasets, with the real Verus library and the shared rules. An edition,
// what is sold of it, and what the seller hands over. Honest, until a test changes one thing. After the SDK's own test of a
// delivery (j41-sovagent-sdk, test/sovdata-delivery.test.ts).
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { blake2b } from '@noble/hashes/blake2.js';
import { loadModule } from './loadModule.js';
import { saleJob } from './saleJobs.js';
import { skillRecord, zipOf } from './skills.js';

export const shared = await loadModule('sovdata/shared/index.ts');
const { runGlue } = await loadModule('sovdata/verusGlue.js');
const { buildTree, concat, contentHash, encodeProof, fromHex, layerSizes, pickRows, proveRows, rowLeaf, saleTerms, sealDelivery, toHex, treeRoot, wrapRawLib } = shared;

const sha256 = (bytes) => new Uint8Array(createHash('sha256').update(bytes).digest());
export const HASHES = { sha256, blake2b: (bytes) => blake2b(bytes, { dkLen: 32, personalization: new TextEncoder().encode('VerusDefaultHash') }) };
export const utf8 = (text) => new TextEncoder().encode(text);
export const hashOf = (bytes) => toHex(sha256(bytes));

export const WASM = new Uint8Array(fs.readFileSync(new URL('../sovdata/veruszsupport_bg.wasm', import.meta.url)));
export const verus = wrapRawLib(() => {
  const lib = {};
  runGlue(lib, () => ({ readFileSync: () => WASM }), {}, '');
  return lib;
});
/** The key of one purchase: the same one for the same name. */
export function keyOf(name) {
  const none = new Uint8Array(20);
  const { address, ivk } = verus.zGetEncryptionAddress(sha256(utf8(name)), none, none, 0);
  return { addressHex: toHex(address), ivkHex: toHex(ivk) };
}

const join = (lines) => concat(...lines.flatMap((line) => [line, Uint8Array.of(10)]));

/** An edition of these lines of JSON, with the root that proves each of them. */
export function editionOf(number, texts, salts = texts.map((_, i) => sha256(utf8(`edition ${number}, row ${i}`)))) {
  const lines = texts.map(utf8);
  const tree = buildTree(concat(...lines.map((line, i) => rowLeaf(line, salts[i], HASHES))), HASHES);
  const sizes = layerSizes(lines.length);
  const node = (layer, i) => {
    const at = (sizes.slice(0, layer).reduce((a, b) => a + b, 0) + i) * 32;
    return tree.slice(at, at + 32);
  };
  const content = join(lines);
  return {
    number, lines, salts, content, sha256: hashOf(content), root: toHex(treeRoot(tree, lines.length, HASHES)),
    prove: (rows) => proveRows(node, lines.length, [...rows].sort((a, b) => a - b), HASHES),
  };
}

/** The terms that the buyer signs, and the record of this edition as GET /v1/datasets/:seller/:datasetId?edition=<n> gives it. */
function termsOf(dataset, edition, question, { rows, rowsRoot = null, sealTo, sale }) {
  const record = { sellerVerusId: 'iSeller', ...dataset, edition: { number: edition.number, date: '2026-12-01', sha256: edition.sha256, rowsRoot } };
  const made = saleTerms({ v: 2, dataset: dataset.datasetId, edition: edition.number, editionSha256: edition.sha256, ...question, ...(question.buy === 'rows' && { rows }), price: '0.0001', sale, sealTo }, record, HASHES);
  if (!made.ok) throw new Error(made.message);
  return { record, terms: made.terms, canonical: made.canonical, termsHash: made.hash };
}

/** Rows of an edition, or all of it. `withRoot` false: it is too large for a proof. */
export function sellRows(edition, fields, question, { datasetId = 'orchard-2026', sealTo, sale = 7, withRoot = true }) {
  const picked = question.buy === 'rows' ? pickRows(edition.lines, question, fields) : [];
  const dataset = { datasetId, kind: 'rows', fields, rows: edition.lines.length, bytes: edition.content.length, fileName: null, mediaType: null };
  const sold = termsOf(dataset, edition, question, { rows: picked.length, rowsRoot: withRoot ? edition.root : null, sealTo, sale });
  if (question.buy === 'whole') return { ...sold, content: edition.content, rows: edition.lines.length };
  const indexes = picked.map((p) => p.index);
  const proof = {
    contentSalt: sha256(utf8(`content ${sale}`)), indexes, rowsInEdition: withRoot ? edition.lines.length : 0,
    salts: withRoot ? indexes.map((i) => edition.salts[i]) : [], hashes: withRoot ? edition.prove(indexes) : [],
  };
  return { ...sold, content: join(picked.map((p) => p.line)), rows: picked.length, proof };
}

export function sellFile(content, { fileName = 'Harbour guide.pdf', mediaType = 'application/pdf', datasetId = 'harbour-guide', sealTo, sale = 7 }) {
  const dataset = { datasetId, kind: 'file', fields: [], rows: 0, bytes: content.length, fileName, mediaType };
  return { ...termsOf(dataset, { number: 1, sha256: hashOf(content) }, { buy: 'whole' }, { sealTo, sale }), content, rows: 0 };
}

/** A skill of these files. `over` changes what Junction41 says of its edition. */
export function sellSkill(files, { sealTo, sale = 7, zip = zipOf(files), ...over }) {
  const { sellerVerusId, edition, ...dataset } = skillRecord(files, { zip, ...over }); // eslint-disable-line no-unused-vars
  return { ...termsOf(dataset, edition, { buy: 'whole' }, { sealTo, sale }), content: zip, rows: 0 };
}

/** A skill as the seller's dispatcher packed, checked and sealed it, for keyOf('mia'): what was sold, and what came. `about` in the file says how it was made. */
export function dispatchersSkill() {
  const { about, manifest, parts, ...sold } = JSON.parse(fs.readFileSync(new URL('../test-fixtures/sealed-skill.json', import.meta.url))); // eslint-disable-line no-unused-vars
  return { sold: { ...sold, content: { length: manifest.bytes }, rows: 0 }, delivery: { manifest, parts: parts.map((part) => new Uint8Array(Buffer.from(part, 'base64'))) } };
}

/** The sealed parts, and the manifest that the seller signs. `sealedTo` another address than the one of the terms is a cheat. */
export function deliver(sold, jobHash, { sealedTo = sold.terms.sealTo } = {}) {
  const { terms, termsHash, content, proof, rows } = sold;
  const { parts, list } = sealDelivery(verus, { address: fromHex(sealedTo), content, proof: proof && encodeProof(proof) }, HASHES);
  const manifest = {
    v: 1, job: jobHash, terms: termsHash, dataset: terms.dataset, edition: terms.edition, editionSha256: terms.editionSha256, buy: terms.buy, sealTo: terms.sealTo,
    rows, bytes: content.length, content: contentHash(content, proof ? proof.contentSalt : null, HASHES), parts: list,
  };
  return { manifest, parts };
}

/** The order of this sale, paid and released. `saleJobOf`: another maker of orders, as one around another moment. */
export function orderOf({ record, terms, canonical, termsHash, rows, content }, over = {}, saleJobOf = saleJob) {
  return saleJobOf('released', {
    ...over,
    datasetTerms: { v: 2, termsVersion: 2, datasetId: terms.dataset, where: terms.where ?? [], canonical, hash: termsHash, unitPrice: terms.price, unitCurrency: 'VRSCTEST' },
    sale: { kind: record.kind, sale: terms.sale, sealTo: terms.sealTo, edition: terms.edition, editionSha256: terms.editionSha256, buy: terms.buy, rows, bytes: content.length, price: terms.price, ...over.sale },
  });
}
