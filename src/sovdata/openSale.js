// A purchase on its way to the buyer: its parts come from Junction41 one by one, are opened with the key that only the
// buyer's wallet makes, and are held against the order. This runs in the sale worker, away from the page.
//
// Whose fault it is when something goes wrong is told apart here, because a dispute follows from it. The line or Junction41:
// DOWNLOAD_BROKE, PART_DAMAGED, RATE_LIMITED, REFUSED, OTHER_DELIVERY, NO_RECORD. This browser: SEAL_LIB. The seller: CANNOT_OPEN,
// and what checkContent finds.
import { packageFault } from '../sovskills/index.ts';
import { fetchAgain, fetchParts } from './download.js';
import { HASHES, isRecord } from './record.js';
import { SealError, checkContent, checkManifest, fromHex, openDelivery, openPart, saleTerms } from './shared/index.ts';
import { opensItsOwn, whatCame } from './whatCame.js';

/** What checkManifest compares a delivery with. Throws unless the record is the one of the edition that was bought. */
function orderedBy({ jobHash, terms: canonical, rows, bytes }, record) {
  const made = record?.edition && isRecord(record) && saleTerms(JSON.parse(canonical), record, HASHES);
  const isBought = made?.ok && record.edition.number === made.terms.edition && record.edition.sha256 === made.terms.editionSha256
    && (made.terms.buy === 'rows' || (record.rows === rows && record.bytes === bytes));
  if (!isBought) throw new SealError('NO_RECORD', 'This is not the record of the edition that was bought.');
  return { jobHash, termsHash: made.hash, terms: made.terms, rows, bytes };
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
    if (e instanceof SealError && opensItsOwn(lib, { address: fromHex(manifest.sealTo), ivk }, manifest.bytes) && !eachOpens(lib, ivk, parts)) throw new SealError('CANNOT_OPEN', e.message);
    throw new SealError('SEAL_LIB', 'This browser could not open the parts.');
  }
}

/**
 * Opens the data of an order. `sale`: what was ordered, { jobHash, terms, rows, bytes }, with the terms as they were signed.
 * `record`: the dataset as it was in the edition that was bought.
 *
 * `tell` and `here` are those of fetchParts (download.js). Once all parts are here they are opened and checked, which says nothing until it is over.
 *
 * Returns what whatCame gives (whatCame.js).
 */
export async function openSale(lib, { jobId, ivkHex, sale, record }, tell, here) {
  const ordered = orderedBy(sale, record);
  const delivery = await fetchAgain(`/v1/jobs/${jobId}/sealed`, { read: async (res) => (await res.json()).data });
  const checked = checkManifest(delivery?.manifest, ordered);
  if (!checked.ok) throw new SealError('OTHER_DELIVERY', checked.message);
  const { manifest } = checked;

  const { content, proof } = openParts(lib, fromHex(ivkHex), manifest, await fetchParts({ jobId, deliveryNumber: delivery.deliveryNumber, list: manifest.parts }, tell, here));
  here.clear(); // the check needs their memory
  const { terms } = ordered;
  return whatCame(content, { record, terms, check: checkContent({ terms, record, manifest, content, proof }, HASHES, { packageFault }) });
}
