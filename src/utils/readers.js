// The sentences on who can read something, for this website. They are the SDK's (src/readers, a copy of its files), so that every
// program says the same. Only the two for a hire about which this page can't say it are its own.
import { whoCanRead } from '../readers/index.ts';
import { readersOf } from './sealedHire.js';

const CANT_SAY = "This page can't say who can read this hire";
const WHY = {
  sealed: "This hire is sealed, but what Junction41 gives about it doesn't fit together. So this page doesn't guess.",
  other: "This page doesn't have what it needs to say it. Only the buyer and the seller of a hire get that from Junction41.",
};

/** `readers`: what readersOf (utils/sealedHire.js) says of a job, or the `kind` alone. Gives what whoCanRead gives, and `who`; without a lock where nobody can say. */
export function sayReaders({ kind, sovguard, who, isSealed }) {
  if (!kind) return { who: 'unknown', lock: null, short: CANT_SAY, aside: '', more: [isSealed ? WHY.sealed : WHY.other], others: [], kept: '' };
  const words = whoCanRead(kind, { sovguard });
  return { ...words, who: who ?? { yes: 'junction41', no: 'nobody', sovguard: 'sovguard' }[words.junction41] };
}

export const readersWords = (job) => sayReaders(readersOf(job));
