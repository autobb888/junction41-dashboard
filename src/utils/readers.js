// The sentences on who can read something, for this website. They are the SDK's (src/readers, a copy of its files), so that every
// program says the same. Its own are only the two for a hire about which this page can't say it, and the one on what it asks about helpers.
import { HELPERS, whoCanRead } from '../readers/index.ts';
import { areAllowed } from './helpers.js';
import { readersOf } from './sealedHire.js';
import { shown } from './visibleText.js';

const CANT_SAY = "This page can't say who can read this hire";
const WHY = {
  sealed: "This hire is sealed, but what Junction41 gives about it doesn't fit together. So this page doesn't guess.",
  other: "This page doesn't have what it needs to say it. Only the buyer and the seller of a hire get that from Junction41.",
};

/** Who reads what where helpers are allowed: the SDK's words, and then one of this page's own. No other program asks about a helper while its buyer reads (HelperTold). */
export const HELPERS_HERE = `${HELPERS.other} This page asks Junction41 whether there is a warning about a helper that the seller's program names. So Junction41 can see that the helper works on your hire.`;

/** Whoever runs a sovagent for its owner reads along: `runBy` as Junction41 gives it, for whoCanRead. */
const namesOf = (runBy) => (typeof runBy?.hostName === 'string' ? { host: shown(runBy.hostName), owner: shown(runBy.ownerName) } : null);

/**
 * `readers`: what readersOf (utils/sealedHire.js) says of a job, or the `kind` alone. Gives what whoCanRead gives, and `who`; without a lock where nobody can say. `helpers`: the buyer allows them.
 * `me`: who is signed in. The seller of the job reads sentences of their own, and everybody else the buyer's.
 */
export function sayReaders({ kind, sovguard, who, isSealed, seller, runBy, helpers }, me) {
  if (!kind) return { who: 'unknown', lock: null, short: CANT_SAY, aside: '', more: [isSealed ? WHY.sealed : WHY.other], others: [], kept: '' };
  const words = whoCanRead(kind, { sovguard, runBy: namesOf(runBy), helpers, side: me && seller === me ? 'seller' : 'buyer' });
  const others = kind === 'browser-hire' ? words.others.map((line) => (line === HELPERS.other ? HELPERS_HERE : line)) : words.others;
  return { ...words, others, who: who ?? { yes: 'junction41', no: 'nobody', sovguard: 'sovguard' }[words.junction41] };
}

/** The same hire where its buyer opens it on this website. A model needs a program that calls it, so its hire is never one of the page. */
const HERE = { 'sealed-hire': 'browser-hire', 'sealed-computer': 'browser-computer', 'sealed-data': 'browser-data', 'sealed-skill': 'browser-skill' };

/** `me`: who is signed in. `isInBrowser`: a sealed hire that its buyer opens on this website. */
export function readersWords(job, me, isInBrowser = false) {
  const readers = readersOf(job);
  return sayReaders({ ...readers, ...(isInBrowser && HERE[readers.kind] && { kind: HERE[readers.kind] }), runBy: job?.runBy, helpers: areAllowed(job) }, me);
}
