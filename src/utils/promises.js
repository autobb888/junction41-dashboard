// What the seller of a listing promises. The words are the SDK's (src/offers/terms.ts) and are made here from the bytes of the
// offer, so that Junction41's own list of them is never needed.
import { newWord, offerHash, readOffer, termsLines, termsOf } from '../offers/index.ts';
import defaults from '../rules/defaults.json';
import { NATIVE_CURRENCY } from './currency.js';
import { isSkill } from './goods.js';

const hexOf = (text) => Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join('');

/** The offer in a listing (GET /v1/services/:id) or in the facts of an order (…/order), as { hex, sha256 }. Null: it is none. */
export function offerOf(from) {
  if (from?.form === 'offer') return { hex: from.value, sha256: from.termsHash };
  return from?.offer ? { hex: typeof from.offer.text === 'string' ? hexOf(from.offer.text) : '', sha256: from.offer.sha256 } : null;
}

export const isOtherOffer = (a, b) => (a?.sha256 ?? null) !== (b?.sha256 ?? null);

/** The bytes as an offer, if they are the ones of the hash beside them. */
export function offerIn({ hex, sha256 }) {
  try {
    if (offerHash(hex) !== sha256) return null;
    const found = readOffer(hex);
    return found.ok ? found.offer : null;
  } catch { return null; }
}

/** Said where an order would be signed for an offer that this page can't read. */
export const CANT_READ = "This page can't read what the seller promises in this listing, so nothing is signed here. Load the page again: a newer one may read it. If it still can't, ask the seller before you order.";
export const canRead = (offer) => !offer || offerIn(offer) !== null;

const rulesOf = (edition) => defaults.editions.find((e) => e.id !== null && e.id === edition)?.terms ?? null;

/** Both words in what a listing says that its seller's program reads (`reads`): without them nobody could allow helpers. The names are the SDK's (READS_JOB_4, READS_HELPERS). */
const canHireHelpers = (listing) => ['job-4', 'helpers-1'].every((word) => listing?.reads?.includes(word));

/**
 * { lines, nothingBack }, or null when it can't be said. `edition`: the one of Junction41's rules that holds now (useServer). One that
 * this page doesn't know: then the lines are only what the seller wrote. Without a `listing` nothing is said of helpers: where somebody orders, the switch for them says it.
 */
export function promisesOf(listing, offer, edition) {
  const what = offer ? offerIn(offer) : isSkill(listing?.dataset) ? 'skill' : newWord('serviceType', listing?.serviceType ?? 'agent');
  if (!what) return null;
  const rules = rulesOf(edition);
  const { helpers, ...others } = termsOf(what, rules ?? defaults.editions[0].terms);
  const terms = helpers && canHireHelpers(listing) ? { ...others, helpers } : others;
  return { lines: termsLines(terms, { short: rules === null, coin: NATIVE_CURRENCY }), nothingBack: terms.givesNothingBack };
}

/** The line of a seller who gives nothing back, for a list that says only that much (`givesNothingBack`). */
export const [NOTHING_BACK] = termsLines(termsOf({ v: 1, id: 'x', name: 'x', status: 'active', agent: {}, terms: { refundPercent: 0 } }, defaults.editions[0].terms));
