// A purchase on its way to the buyer: its parts come from Junction41 one by one, are opened with the key that only the
// buyer's wallet makes, and are held against the order. This runs in the sale worker, away from the page.
//
// Whose fault it is when something goes wrong is told apart here, because a dispute follows from it. The line or Junction41:
// DOWNLOAD_BROKE, PART_DAMAGED, RATE_LIMITED, REFUSED, OTHER_DELIVERY, NO_RECORD. This browser: SEAL_LIB. The seller: CANNOT_OPEN,
// and what checkContent finds.
import { blake2b } from '@noble/hashes/blake2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { apiFetch } from '../utils/api.js';
import { filesOf, rawFile } from './saveAs.js';
import {
  MAX_PART_CONTENT, SealError, checkContent, checkManifest, fromHex, openDelivery, openPart, saleTerms, sealPart, toHex,
} from './shared/index.ts';

const HASHES = { sha256, blake2b: (bytes) => blake2b(bytes, { dkLen: 32, personalization: 'VerusDefaultHash' }) };

const STALL_MS = 30_000;
/** What broke is asked for again three times, after these pauses. */
const PAUSES_MS = [1_000, 4_000, 15_000];
const LONGEST_PAUSE_MS = 60_000;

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

async function fetchAgain(path, { read }) {
  for (let again = 0; ; again += 1) {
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
  return fetchAgain(path, { read });
}

/** What checkManifest compares a delivery with. Throws unless the record is the one of the edition that was bought. */
function orderedBy({ jobHash, terms: canonical, rows, bytes }, record) {
  const made = record?.edition && saleTerms(JSON.parse(canonical), record, HASHES);
  if (!made?.ok || record.edition.number !== made.terms.edition || record.edition.sha256 !== made.terms.editionSha256) {
    throw new SealError('NO_RECORD', 'This is not the record of the edition that was bought.');
  }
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

function openParts(lib, ivk, manifest, parts) {
  try {
    return openDelivery(lib, ivk, manifest, parts, HASHES);
  } catch (e) {
    // The library fails in the same way when this device has no memory left, and that is nothing to dispute.
    if (e instanceof SealError && opensItsOwn(lib, ivk, manifest)) throw new SealError('CANNOT_OPEN', e.message);
    throw new SealError('SEAL_LIB', 'This browser could not open the parts.');
  }
}

/**
 * Opens the data of an order. `sale`: what was ordered, { jobHash, terms, rows, bytes }, with the terms as they were signed.
 * `record`: the dataset as it was in the edition that was bought.
 *
 * `tell` gets { part, of, done }: how many parts are here, of how many, and how much of all the bytes, from 0 to 1. Once all
 * parts are here they are opened and checked, which says nothing until it is over.
 *
 * Returns { ok, rows, bytes, failures, proof, blobs }. `failures` are those of checkContent. `proof` false: these rows are right,
 * but nobody can show that they were in the edition, because it has no root. `blobs`: a file for each format (saveAs.js).
 */
export async function openSale(lib, { jobId, ivkHex, sale, record }, tell) {
  const ordered = orderedBy(sale, record);
  const delivery = await fetchAgain(`/v1/jobs/${jobId}/sealed`, { read: async (res) => (await res.json()).data });
  const checked = checkManifest(delivery.manifest, ordered);
  if (!checked.ok) throw new SealError('OTHER_DELIVERY', checked.message);
  const { manifest } = checked;

  const of = manifest.parts.length;
  const total = manifest.parts.reduce((sum, { bytes }) => sum + bytes, 0);
  const parts = [];
  let before = 0;
  for (const part of manifest.parts) {
    const no = parts.length;
    let said = before / total;
    const onBytes = (here) => {
      const done = (before + here) / total;
      if (done - said < 0.01) return;
      said = done;
      tell({ part: no, of, done });
    };
    tell({ part: no, of, done: said });
    parts.push(await fetchPart(`/v1/jobs/${jobId}/sealed/${delivery.deliveryNumber}/parts/${no + 1}`, { part, onBytes }));
    before += part.bytes;
  }
  tell({ part: of, of, done: 1 });

  const { content, proof } = openParts(lib, fromHex(ivkHex), manifest, parts);
  parts.length = 0; // the check needs their memory
  const { terms } = ordered;
  const { ok, rows, failures } = checkContent({ terms, record, manifest, content, proof }, HASHES);
  return {
    ok, rows, bytes: content.length, failures,
    proof: terms.buy === 'whole' || record.edition.rowsRoot != null,
    blobs: ok ? filesOf(content, record) : rawFile(content, record),
  };
}
