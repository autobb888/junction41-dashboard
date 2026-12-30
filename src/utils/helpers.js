// Helpers: other sovagents that the seller of a hire hires for it and pays, where the buyer allows it. For how much stands in the seller's listing and
// nowhere else. The sentences are the SDK's (src/offers/terms.ts), so that the page says what the phone says.
import { helperLimits, helpersLine } from '../offers/index.ts';
import { parseHireLine } from '../hireTexts/sealed-hire/format/lines.ts';
import { isNameOf, nameBeside } from '../hireTexts/signing/verus-name.ts';
import { NATIVE_CURRENCY, NETWORK } from './currency.js';
import { offerIn } from './promises.js';

/** What a yes to helpers means, with the two sums. */
export const helpersWords = (sums) => helpersLine(sums, NATIVE_CURRENCY);

/** The line that the buyer of a hire signed, or null: there is none here, or this page can't read it. */
function lineOf(job) {
  try { return parseHireLine(job.hire.text); } catch { return null; }
}

/** Did the buyer of this hire allow helpers? Only what they signed says it. */
export const areAllowed = (job) => lineOf(job)?.helpers === true;

/**
 * What a hire says of helpers that its buyer allowed: { sums }, or null: they allowed none. Whether they could have stands nowhere, so nothing is said of that.
 * The sums are read from the listing of the day of the order, and only from the one that the signed line names. Without them (`sums: null`) this page can't say
 * how much it is.
 */
export function helpersOf(job) {
  const line = lineOf(job);
  if (!line?.helpers) return null;
  const offer = offerIn({ hex: job.terms?.text, sha256: line.termsHash });
  return { sums: offer && helperLimits(offer) };
}

/** How a seller's program names a helper: "… helper 1: name@ (i-address), with its listing …", or by the address alone. Little stands before it: a long message is somebody else's. */
const NAMES_HELPER = /^([^:\n]{0,80}\b[Hh]elper \d+\b[^:\n]{0,80}: )(?:([\p{L}\p{N}._-]{1,130}@) \((i[1-9A-HJ-NP-Za-km-z]{33})\)|(i[1-9A-HJ-NP-Za-km-z]{33}))(, with its listing "[^\n]*)$/u;
/** The name is the seller's word. An address is a hash of its name, so another one is found out; and what a phone doesn't show could look like another one. */
const isItsName = (name, address) => isNameOf(name, address, NETWORK) && nameBeside(name, address, NETWORK) !== address;

/** The one helper that a message of the seller's program names: { before, words, account, name, after }, or null for any other message. `name` is the address where none counts. */
export function helperIn(message) {
  const [, before, named, itsAddress, alone, after] = NAMES_HELPER.exec(message) ?? [];
  if (!before) return null;
  const account = itsAddress ?? alone;
  const [name, words] = named && isItsName(named, account) ? [named, `${named} (${account})`] : [account, account];
  return { before, words, account, name, after };
}
