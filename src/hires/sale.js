// Data or a skill that was ordered, at its buyer's: before it is paid what the seller sealed is held against the order, and once it is paid it is fetched, opened and
// checked. The key for it is made out of the hire and stays here.
import { packageFault } from '../sovskills/index.ts';
import { fetchParts } from '../sovdata/download.js';
import { HASHES } from '../sovdata/record.js';
import { opensItsOwn, whatCame } from '../sovdata/whatCame.js';
import { failure, fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { fromBytes, toBytes } from './bytes.js';
import { codeOf } from './codes.js';
import { editionOf } from './saleItem.js';
import { sharedVerusLib } from './sdk/crypto/seal-v2/verus-lib.ts';
import { isPaid } from './sdk/hires/view.ts';
import { saleLines, saleSize } from './sdk/sovdata/terms.ts';

/** What says that the seller's list or what Junction41 has isn't what was ordered, or that nobody can tell. All else is trouble that passes. */
const isFault = ({ code }) => /^(HIRE_SALE_|DELIVERY_|SALE_RECORD_)/.test(code);

/** `me`, `of` as in hire.js. `at` is an open hire there, with what was read of it; here its `record` comes to it. */
export function createSales({ me, of }) {
  /** The parts that have come of a purchase whose download broke off, by the hire. */
  const partsHere = new Map();
  /** The hires of whose edition Junction41 has no record. It isn't asked again with every look at them. */
  const without = new Set();

  /** What the catalog said of it when it was ordered. In a browser that didn't order it, Junction41 is asked once. */
  async function recordFor(at, jobId) {
    if (at.record) return at.record;
    const { store } = await me();
    const name = `sale/${jobId}`;
    const saved = await store.get(name);
    if (saved) {
      Object.assign(at, fromBytes(await store.unlock(saved)));
      return at.record;
    }
    const record = without.has(jobId) ? null : await editionOf(at.hire.facts.to, at.hire.sale);
    if (!record) {
      without.add(jobId);
      throw failure('SALE_RECORD_GONE');
    }
    await store.put(name, await store.lock(toBytes({ record })));
    at.record = record;
    return record;
  }

  const storedNow = (jobId) => fetchWithin(of(jobId, '/sealed'), { ms: PRESS_LIMIT_MS });
  /** The seller's list, held against the order and against what Junction41 has. */
  async function held({ at, job, keys }) {
    const [record, stored] = [await recordFor(at, job.id), await storedNow(job.id)];
    return { record, deliveryNumber: stored.deliveryNumber, manifest: await at.hire.checkSale(job, keys, { record, stored: stored.parts }) };
  }

  /**
   * What may be paid, or why nothing may: { due } or { fault }. Neither: there is nothing to pay now, or the seller hasn't sealed it yet. All messages have to be
   * read before.
   */
  async function dueOf(is) {
    const { at: { hire }, job, keys } = is;
    // The hour to pay is over, but Junction41 takes the money for one day more, and the program of the SDK knows only the hour.
    const isLate = job.status === 'cancelled' && job.sale?.stage === 'expired';
    if (isPaid(job) || !(job.status === 'accepted' || isLate)) return {};
    if (!hire.sale) return { fault: { code: 'HIRE_SALE_TERMS' } };
    if (!job.sealed.delivery) return {};
    const toPay = () => hire.toPay({ ...job, status: 'accepted' }, keys);
    try {
      return { due: await toPay().catch(async (e) => { if (e.code !== 'SALE_UNCHECKED') throw e; await held(is); return toPay(); }) };
    } catch (e) {
      if (e.code === 'SALE_NOT_SEALED') return {}; // the parts aren't there yet, or a new delivery is on its way
      if (!isFault(e)) throw e;
      return { fault: { code: codeOf(e.code) } };
    }
  }

  /** What was bought. `kind` is null where its edition is gone. Null once Junction41 has removed the text of the order. */
  async function shown(at, jobId, fault = null) {
    const { sale } = at.hire;
    if (at.hire.order === null) return null;
    if (!sale) return { datasetId: null, kind: null, lines: [], fault };
    const record = await recordFor(at, jobId).catch((e) => { if (e.code === 'SALE_RECORD_GONE') return null; throw e; });
    const { dataset: datasetId, edition, buy, where, q, limit } = sale;
    return { datasetId, kind: record?.kind ?? null, edition, buy, where, q, limit, ...(record && saleSize(sale, record)), lines: saleLines(sale, record?.kind), fault };
  }

  /** Opens it, and tells this browser from the seller where that can't be. */
  async function opened({ at: { hire }, job, keys }, { record, manifest }, parts) {
    const open = () => hire.openSale(job, keys, { record, parts, h: HASHES, packageFault });
    try {
      return await open();
    } catch (e) {
      if (!/^SEAL_/.test(e.code)) throw e;
    }
    // The library fails in the same way when this device has no memory left, and that is nothing to dispute. So the seller is at fault only where this browser has
    // room for all of it, opens a part of its own that is as large, and then still not theirs.
    const lib = await sharedVerusLib();
    const none = new Uint8Array(20);
    const own = lib.zGetEncryptionAddress(crypto.getRandomValues(new Uint8Array(32)), none, none, 0);
    try {
      new Uint8Array(2 * manifest.bytes).fill(1, 0, 1);
      if (opensItsOwn(lib, own, manifest.bytes)) return await open();
    } catch (e) {
      if (/^SEAL_/.test(e.code)) throw failure('CANNOT_OPEN');
    }
    throw failure('SEAL_LIB');
  }

  /**
   * Fetches and opens what was bought. `ready()` gives the open hire as it is now; the long way of the parts doesn't hold the hire up. `tell` is that of fetchParts.
   * Gives what whatCame gives, with the `record` and which delivery it is.
   */
  async function open(jobId, ready, tell) {
    const { is, its } = await ready(async (is) => {
      if (!isPaid(is.job)) throw failure('SALE_NOT_THERE');
      return { is, its: await held(is) };
    });
    const { record, manifest, deliveryNumber } = its;
    if (!partsHere.has(jobId)) partsHere.set(jobId, new Map());
    const { content, check } = await opened(is, its, await fetchParts({ jobId, deliveryNumber, list: manifest.parts }, tell, partsHere.get(jobId)));
    partsHere.delete(jobId);
    return { ...whatCame(content, { record, terms: is.at.hire.sale, check }), record, edition: record.edition, deliveryNumber };
  }

  /** What these hires are of data and skills, `{ [jobId]: 'rows' | 'file' | 'package' }`, as far as this browser knows: those that were ordered or opened in it. Nobody else is asked. */
  async function sold({ jobIds }) {
    const { store } = await me();
    const known = await Promise.all(jobIds.map(async (jobId) => {
      const saved = await store.get(`sale/${jobId}`);
      return [jobId, saved && await store.unlock(saved).then((bytes) => fromBytes(bytes).record.kind, () => null)];
    }));
    return Object.fromEntries(known.filter(([, kind]) => kind));
  }

  return { dueOf, shown, open, sold };
}
