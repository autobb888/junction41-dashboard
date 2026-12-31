// Test-only: a seller of data and skills, on top of hireSeller.js. It counts, looks at an order, seals and sends with the SDK's own functions, as a
// seller's program does. `movies` has 40 rows, `guide` is one file, `tidy-notes` a skill.
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { blake2b } from '@noble/hashes/blake2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { hireSeller, sellerKit } from './hireSeller.js';
import { verusLib } from './hireTab.js';

const H = { sha256, blake2b: (bytes) => blake2b(bytes, { dkLen: 32, personalization: 'VerusDefaultHash' }) };
const FIELDS = [{ name: 'rank', type: 'number' }, { name: 'title', type: 'string' }];
const LINES = Array.from({ length: 40 }, (_, i) => utf8ToBytes(JSON.stringify({ rank: i + 1, title: `Film ${i + 1}` })));
const SALTS = LINES.map((_, i) => sha256(utf8ToBytes(`salt ${i}`)));
const SKILL = JSON.parse(fs.readFileSync(new URL('../rules/odd/skills/right-at-the-top.json', import.meta.url), 'utf8'));
const withBreaks = (lines) => new Uint8Array(Buffer.concat(lines.flatMap((line) => [line, Uint8Array.of(10)])));
export const CONTENT = { movies: withBreaks(LINES), guide: utf8ToBytes('# A guide\n'), 'tidy-notes': new Uint8Array(Buffer.from(SKILL.zip, 'base64')) };

/** The server's words where it doesn't know which of the two was sold. */
const IF_BAD = { sendAgainHours: 24, refundPercent: 100, text: "If the buyer disputes the order and Junction41's check shows that the data or skill isn't what was sold, the seller has 24 hours to send the right data or skill, once. If it doesn't come, or is wrong again, the seller owes the buyer the whole price back, and can't sell until it is returned." };

export async function dataSeller(name, { now, listing = 'data', ...how }) {
  const k = await sellerKit();
  const seller = await hireSeller(name, { now, kind: listing, ...how });
  const tree = k.buildTree(k.concat(...LINES.map((line, i) => k.rowLeaf(line, SALTS[i], H))), H);
  const sizes = k.layerSizes(LINES.length);
  const nodeOf = (layer, i) => { const at = (sizes.slice(0, layer).reduce((a, b) => a + b, 0) + i) * 32; return tree.slice(at, at + 32); };
  const shaOf = (id) => k.contentHash(CONTENT[id], null, H);
  const rowsOf = ({ buy, where, q, sort, limit }) => k.pickRows(LINES, { buy, where, q, sort, limit }, FIELDS);

  /** What changes in the catalog: { [id]: fields }. An edition of before stays in `editions` for good. */
  const catalog = {};
  const editions = {};
  function page(id) {
    if (!CONTENT[id]) return null;
    const all = {
      seller: seller.id, sellerName: `${name}@`, brand: null, datasetId: id, title: `About ${id}`, description: 'Some words.', rows: 0, bytes: CONTENT[id].length, fields: [], pricing: null, wholePrice: { currency: 'VRSCTEST', amount: '2.5' },
      edition: { number: 3, date: '2026-12-16', sha256: shaOf(id), rowsRoot: null }, fileName: null, mediaType: null, contractTerms: null, contractTermsHash: null, serviceId: 'svc1', catalogState: 'verified', ifBad: null, warning: null,
    };
    const own = {
      movies: { kind: 'rows', rows: LINES.length, fields: FIELDS, pricing: { currency: 'VRSCTEST', amount: '0.001' }, edition: { ...all.edition, rowsRoot: k.toHex(k.treeRoot(tree, LINES.length, H)) } },
      guide: { kind: 'file', fileName: 'guide.md', mediaType: 'text/markdown' },
      'tidy-notes': { kind: 'package', free: false, format: 'skill-md', filesSha256: SKILL.read.filesSha256, fileName: 'tidy-notes.zip', mediaType: 'application/zip', licence: 'MIT', found: { nothing: 0, warnings: 0 }, files: SKILL.read.files, needs: { websites: [], programs: [], folders: [], keys: [] }, withdrawn: null },
    }[id];
    return structuredClone({ ...all, ...own, ...catalog[id] });
  }
  for (const id of Object.keys(CONTENT)) editions[id] = { 3: page(id) };

  /** How many rows an order gives in the seller's own copy. */
  const count = (terms) => {
    if (terms.buy === 'whole') return { rows: terms.dataset === 'movies' ? LINES.length : 0, bytes: CONTENT[terms.dataset].length };
    const picked = rowsOf(terms);
    return { rows: picked.length, bytes: withBreaks(picked.map((p) => p.line)).length };
  };

  /** What was ordered, sealed for the address in the terms: the parts, and the words of the message with them. */
  async function sealFor(ref, terms, hash, { content, manifest: more = {}, sealTo = terms.sealTo }) {
    const id = terms.dataset;
    let [bought, proof, salt] = [content ?? CONTENT[id], undefined, null];
    if (terms.buy === 'rows') {
      const picked = rowsOf(terms);
      const rows = picked.map((p) => p.index);
      bought = content ?? withBreaks(picked.map((p) => p.line));
      salt = sha256(utf8ToBytes('salt of the content'));
      proof = k.encodeProof({ contentSalt: salt, rowsInEdition: LINES.length, indexes: rows, salts: rows.map((i) => SALTS[i]), hashes: k.proveRows(nodeOf, LINES.length, [...rows].sort((a, b) => a - b), H) });
    }
    const { parts, list } = k.sealDelivery(await verusLib(), { address: k.fromHex(sealTo), content: bought, proof }, H);
    const manifest = {
      v: 1, job: ref, terms: hash, dataset: id, edition: terms.edition, editionSha256: terms.editionSha256, buy: terms.buy, sealTo: terms.sealTo, ...k.saleSize(terms, page(id)),
      content: terms.buy === 'whole' ? terms.editionSha256 : k.contentHash(bought, salt, H), parts: list, ...more,
    };
    return { parts, text: k.manifestText(manifest) };
  }

  const inHours = (hours) => new Date((now() + hours * 3600) * 1000).toISOString();
  return Object.assign(seller, {
    catalog, editions, page,
    /** The list of the datasets for sale: a skill isn't in it. */
    list: () => Object.keys(CONTENT).map(page).filter(({ kind }) => kind !== 'package'),
    /** What the seller's door does with a sealed question, in place of counting: gives { status, body }, or a code that goes sealed to the buyer. */
    door: null,
    async counts(parts) {
      const { asked, kHire, hash } = await k.openPriceQuestion(parts, seller.id, [seller.intake]);
      seller.asked = [...seller.asked ?? [], asked];
      const read = k.checkQuestion(asked.question, FIELDS);
      if (!read.ok) return k.sealPriceAnswer({ code: 'DATASET_QUESTION_INVALID' }, { kHire, hash });
      const picked = rowsOf(read.question);
      const says = seller.saysCode ? { code: seller.saysCode } : picked.length === 0 ? { code: 'DATASET_NO_ROWS' } : { rows: picked.length, bytes: withBreaks(picked.map((p) => p.line)).length, editionSha256: shaOf(asked.dataset) };
      return k.sealPriceAnswer(says, { kHire, hash });
    },
    /** The seller's program looks at the whole order, takes it, stores the parts and says what they are. Gives the terms. `how`: `content`, `manifest`, `sealTo` in place of the right ones. */
    async sells(hire, how = {}) {
      const text = await seller.takes(hire);
      const is = await k.checkSaleOrder({ line: hire.body.line, order: text, records: Object.keys(CONTENT).map(page), count });
      if (!is.ok) throw new Error(`the seller declines: ${is.reason}, ${is.field}`);
      Object.assign(hire, { sold: is, sale: { stage: 'sealed', deliveryNumber: 1, sealedAt: inHours(0), payBy: inHours(1), payUntil: inHours(25), ifBad: IF_BAD } });
      await seller.stores(hire, how);
      hire.status = 'accepted';
      return is.terms;
    },
    async stores(hire, how) {
      const { parts, text } = await sealFor(hire.ref, hire.sold.terms, hire.sold.hash, how);
      hire.parts = { ...hire.parts, [hire.sale.deliveryNumber]: parts };
      const { status } = hire;
      await seller.delivers(hire, text);
      hire.status = status;
    },
    /** Once more, after a complaint. */
    async sellsAgain(hire, how = {}) {
      hire.sale.deliveryNumber += 1;
      await seller.stores(hire, how);
    },
  });
}

/** The payment is confirmed, and Junction41 gives the parts out. */
export function released(hire) {
  hire.isPaid = true;
  hire.status = 'delivered';
  Object.assign(hire.sale, { stage: 'released', payUntil: null, partsExpireAt: new Date(Date.parse(hire.sale.payBy) + 7 * 24 * 3_600_000).toISOString() });
}
