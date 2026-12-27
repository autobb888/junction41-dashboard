// A purchase on its way to the buyer: its parts come from Junction41 one by one, are opened with the key that only the
// buyer's wallet makes, and are held against the order. This runs in the sale worker, away from the page.
//
// Whose fault it is when something goes wrong is told apart here, because a dispute follows from it. The line or Junction41:
// DOWNLOAD_BROKE, PART_DAMAGED, RATE_LIMITED, REFUSED, OTHER_DELIVERY, NO_RECORD. This browser: SEAL_LIB. The seller: CANNOT_OPEN,
// and what checkContent finds.
import { blake2b } from '@noble/hashes/blake2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { packageFault } from '../sovskills/index.ts';
import { apiFetch } from '../utils/api.js';
import { rowsSeen } from './rowsSeen.js';
import { filesOf, rawFile } from './saveAs.js';
import { checkSkill, isSkillRecord } from './skillCheck.js';
import {
  MAX_PART_CONTENT, SealError, checkContent, checkManifest, fromHex, openDelivery, openPart, saleTerms, sealPart, toHex,
} from './shared/index.ts';

const HASHES = { sha256, blake2b: (bytes) => blake2b(bytes, { dkLen: 32, personalization: 'VerusDefaultHash' }) };

const STALL_MS = 30_000;
/** What broke is asked for again three times, after these pauses. */
const PAUSES_MS = [1_000, 4_000, 15_000];
const LONGEST_PAUSE_MS = 60_000;
const NEWS_MS = 1_000;
const HEX_64 = /^[0-9a-f]{64}$/;

/** For an error that may be gone a moment later. `after`: the pause that Junction41 asks for, in ms. */
const passing = (error, after) => Object.assign(error, { passes: true, after });

/** Why Junction41 doesn't hand it over. REFUSED has its own words for it. */
async function refusal(res) {
  const says = (await res.json().catch(() => null))?.error?.message;
  if (res.status === 401) return new SealError('UNAUTHORIZED', 'The session has ended.');
  if (res.status === 429) {
    const seconds = Number(res.headers.get('retry-after')); // a page of another origin may not be allowed to read it
    return passing(new SealError('RATE_LIMITED', 'Too many requests.'), seconds > 0 ? Math.min(seconds * 1000, LONGEST_PAUSE_MS) : undefined);
  }
  if (!says) return passing(new SealError('DOWNLOAD_BROKE', `HTTP ${res.status}`));
  const error = new SealError('REFUSED', says);
  return res.status >= 500 ? passing(error) : error;
}

/** What `read` makes of the answer. It is given up when nothing comes for 30 seconds; `goesOn` says that something did. */
async function fetchOnce(path, read) {
  const limit = new AbortController();
  let timer;
  const goesOn = () => {
    clearTimeout(timer);
    timer = setTimeout(() => limit.abort(), STALL_MS);
  };
  goesOn();
  try {
    const res = await apiFetch(path, { retry429: false, cache: 'no-store', signal: limit.signal });
    if (!res.ok) throw await refusal(res);
    return await read(res, goesOn);
  } catch (e) {
    throw e instanceof SealError ? e : passing(new SealError('DOWNLOAD_BROKE', 'The download broke off.'));
  } finally {
    clearTimeout(timer);
    limit.abort(); // what is left of an answer that nobody reads on
  }
}

async function fetchAgain(path, { read, begins = () => {} }) {
  for (let again = 0; ; again += 1) {
    begins();
    try {
      return await fetchOnce(path, read);
    } catch (e) {
      if (!e.passes || again === PAUSES_MS.length) throw e;
      await new Promise((go) => { setTimeout(go, e.after ?? PAUSES_MS[again]); });
    }
  }
}

/** One part, with the size and the fingerprint that the manifest says. */
async function fetchPart(path, { part: { bytes, sha256: hash }, onBytes }) {
  const part = new Uint8Array(bytes); // here, because no room for it isn't a download that broke off
  let cameWrong = false;
  async function read(res, goesOn) {
    const body = res.body.getReader();
    let here = 0;
    for (;;) {
      const { done, value } = await body.read();
      if (done) break;
      goesOn();
      here += value.length;
      if (here > bytes) break;
      part.set(value, here - value.length);
      onBytes(here);
    }
    if (here < bytes) throw new Error('It ended too early.');
    if (here === bytes && toHex(sha256(part)) === hash) return part;
    const damaged = new SealError('PART_DAMAGED', 'A part did not arrive as it was stored.');
    if (cameWrong) throw damaged;
    cameWrong = true;
    throw passing(damaged);
  }
  return fetchAgain(path, { read, begins: () => onBytes(0) });
}

/** What checkContent finds inside a package that is the one of the edition. It names no file; checkSkill does. */
const PACKAGE_FAULTS = ['PACKAGE_BREAKS_RULES', 'PACKAGE_DIFFERS'];

const isSize = (n) => Number.isSafeInteger(n) && n >= 0;

/** Is it a record in the form of GET /v1/datasets/:seller/:datasetId?edition=<n>, or of /v1/skills? What isn't would pass for a fault of the seller. */
const isRecord = (record) => isDatasetRecord(record) && (record.kind !== 'package' || isSkillRecord(record));
const isDatasetRecord = ({ kind, fields, rows, bytes, edition: { rowsRoot } }) => ['rows', 'file', 'package'].includes(kind) && isSize(rows) && isSize(bytes)
  && Array.isArray(fields) && fields.every((field) => typeof field?.name === 'string') && (rowsRoot === null || HEX_64.test(rowsRoot));

/** What checkManifest compares a delivery with. Throws unless the record is the one of the edition that was bought. */
function orderedBy({ jobHash, terms: canonical, rows, bytes }, record) {
  const made = record?.edition && isRecord(record) && saleTerms(JSON.parse(canonical), record, HASHES);
  const isBought = made?.ok && record.edition.number === made.terms.edition && record.edition.sha256 === made.terms.editionSha256
    && (made.terms.buy === 'rows' || (record.rows === rows && record.bytes === bytes));
  if (!isBought) throw new SealError('NO_RECORD', 'This is not the record of the edition that was bought.');
  return { jobHash, termsHash: made.hash, terms: made.terms, rows, bytes };
}

/** Can this browser seal a part as large as these, for the same key, and open it? */
function opensItsOwn(lib, ivk, { sealTo, bytes }) {
  const content = new Uint8Array(Math.min(bytes, MAX_PART_CONTENT));
  try {
    return openPart(lib, ivk, sealPart(lib, fromHex(sealTo), content)).length === content.length;
  } catch {
    return false;
  }
}

/** Does each part open by itself? What it gives is dropped at once. */
function eachOpens(lib, ivk, parts) {
  try {
    parts.forEach((part) => openPart(lib, ivk, part));
    return true;
  } catch {
    return false;
  }
}

function openParts(lib, ivk, manifest, parts) {
  try {
    return openDelivery(lib, ivk, manifest, parts, HASHES);
  } catch (e) {
    // The library fails in the same way when this device has no memory left, and that is nothing to dispute. Now that the opened
    // parts are gone there is more of it: the seller is at fault only if a part still doesn't open where one of this browser's does.
    if (e instanceof SealError && opensItsOwn(lib, ivk, manifest) && !eachOpens(lib, ivk, parts)) throw new SealError('CANNOT_OPEN', e.message);
    throw new SealError('SEAL_LIB', 'This browser could not open the parts.');
  }
}

/**
 * Opens the data of an order. `sale`: what was ordered, { jobHash, terms, rows, bytes }, with the terms as they were signed.
 * `record`: the dataset as it was in the edition that was bought.
 *
 * `tell` gets { part, of, done }: how many parts are here, of how many, and how much of all the bytes, from 0 to 1. It hears
 * that at each new try, and at least every second in which something comes: whoever waits for it can tell a weak line from one
 * that is dead. Once all parts are here they are opened and checked, which says nothing until it is over.
 *
 * `here`: the parts that have come, by their fingerprints. When the line broke they stay in it, for the next time.
 *
 * Returns { ok, rows, bytes, failures, proof, blobs, missing, skill, seen }. `seen`: date and link of the first rows (rowsSeen.js).
 * `failures` are those of checkContent. `proof` false: these rows are right, but nobody can show that they were in the edition, because it
 * has no root. `blobs`: a file for each format, and `missing`: why one isn't there (saveAs.js). `skill`: only of a skill whose zip is the one
 * of the edition, what checkSkill says of it. A skill that isn't ok has no file.
 */
export async function openSale(lib, { jobId, ivkHex, sale, record }, tell, here) {
  const ordered = orderedBy(sale, record);
  const delivery = await fetchAgain(`/v1/jobs/${jobId}/sealed`, { read: async (res) => (await res.json()).data });
  const checked = checkManifest(delivery?.manifest, ordered);
  if (!checked.ok) throw new SealError('OTHER_DELIVERY', checked.message);
  const { manifest } = checked;

  const of = manifest.parts.length;
  const total = manifest.parts.reduce((sum, { bytes }) => sum + bytes, 0);
  let before = 0;
  for (const [no, part] of manifest.parts.entries()) {
    let said;
    const onBytes = (bytes) => {
      const at = performance.now();
      const done = (before + bytes) / total;
      if (bytes > 0 && done - said.done < 0.01 && at - said.at < NEWS_MS) return;
      said = { at, done };
      tell({ part: no, of, done });
    };
    if (!here.has(part.sha256)) here.set(part.sha256, await fetchPart(`/v1/jobs/${jobId}/sealed/${delivery.deliveryNumber}/parts/${no + 1}`, { part, onBytes }));
    before += part.bytes;
  }
  tell({ part: of, of, done: 1 });

  const { content, proof } = openParts(lib, fromHex(ivkHex), manifest, manifest.parts.map(({ sha256: hash }) => here.get(hash)));
  here.clear(); // the check needs their memory
  const { terms } = ordered;
  const { ok, rows, failures } = checkContent({ terms, record, manifest, content, proof }, HASHES, { packageFault });
  const isItsZip = record.kind === 'package' && failures.every(({ code }) => PACKAGE_FAULTS.includes(code));
  const skill = isItsZip ? checkSkill(content, record, sha256) : null;
  const seen = ok && record.kind === 'rows' ? rowsSeen(content, record) : [];
  const { files, missing } = ok ? filesOf(content, record) : { files: rawFile(content, record), missing: {} };
  return { ok, rows, bytes: content.length, failures, proof: terms.buy === 'whole' || record.edition.rowsRoot != null, blobs: record.kind === 'package' && !skill?.ok ? {} : files, missing, ...(skill && { skill }), ...(seen.length > 0 && { seen }) };
}
