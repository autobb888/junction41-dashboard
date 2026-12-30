// The sentences on who can read something, for this website. They are the SDK's (src/readers, a copy of its files), so that every
// program says the same. Only the two for a hire about which this page can't say it are its own.
import { whoCanRead } from '../readers/index.ts';
import { areAllowed } from './helpers.js';
import { readersOf } from './sealedHire.js';
import { shown } from './visibleText.js';

const CANT_SAY = "This page can't say who can read this hire";
const WHY = {
  sealed: "This hire is sealed, but what Junction41 gives about it doesn't fit together. So this page doesn't guess.",
  other: "This page doesn't have what it needs to say it. Only the buyer and the seller of a hire get that from Junction41.",
};

/** Whoever runs a sovagent for its owner reads along: `runBy` as Junction41 gives it, for whoCanRead. */
const namesOf = (runBy) => (typeof runBy?.hostName === 'string' ? { host: shown(runBy.hostName), owner: shown(runBy.ownerName) } : null);

/** `readers`: what readersOf (utils/sealedHire.js) says of a job, or the `kind` alone. Gives what whoCanRead gives, and `who`; without a lock where nobody can say. `helpers`: the buyer allows them. */
export function sayReaders({ kind, sovguard, who, isSealed, runBy, helpers }) {
  if (!kind) return { who: 'unknown', lock: null, short: CANT_SAY, aside: '', more: [isSealed ? WHY.sealed : WHY.other], others: [], kept: '' };
  const words = whoCanRead(kind, { sovguard, runBy: namesOf(runBy), helpers });
  return { ...words, who: who ?? { yes: 'junction41', no: 'nobody', sovguard: 'sovguard' }[words.junction41] };
}

/** `isInBrowser`: a sealed hire that its buyer opens on this website. */
export function readersWords(job, isInBrowser = false) {
  const readers = readersOf(job);
  return sayReaders({ ...readers, ...(isInBrowser && readers.kind === 'sealed-hire' && { kind: 'browser-hire' }), runBy: job?.runBy, helpers: areAllowed(job) });
}
