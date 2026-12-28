// What the pages say when something with a sealed hire goes wrong: a sentence for each code of the worker.
import { blockedText, REASONS } from '../utils/hireGate.js';
import { refusalText } from '../utils/saleKey.js';

const AGAIN = 'Load the page again, and tell us if it says this again.';
const OLD = 'This browser is too old to lock what you write. Use a newer browser.';
const STOPPED = 'The part of this page that works with keys stopped. Load the page again.';
const UPDATE = 'Junction41 is being updated. Try again in a minute.';
const OTHER_REQUEST = `Junction41 sent another request than this browser asked for, so it isn't shown. ${AGAIN}`;
const NO_KEY_NOW = "Can't be hired right now. The key for their hires ran out. Their program brings a new one when it is on.";
const WRONG_KEY = `The key that Junction41 gives for this seller isn't one that they stand for now, so nothing is locked with it and nothing was ordered. ${AGAIN}`;
const WHO = 'You were signed out, or somebody else signed in here. Sign in and try again.';

const WORDS = {
  'no-worker': OLD,
  'no-locks': OLD,
  WORKER_FAILED: STOPPED,
  WORKER_FAULT: STOPPED,
  SIGNED_OUT: WHO,
  OTHER_PERSON: WHO,
  FORGOTTEN: WHO,
  NOT_FOUND: UPDATE,
  KEY_REQUEST_WRONG: OTHER_REQUEST,
  KEY_ANSWER_WRONG: "The answer is for another request, so this page doesn't use it.",
  HIRE_KEY_NOT_HERE: "Junction41 can't ask for your key right now. That is our fault. Try again later.",
  // Before an order
  NO_KEY: 'This browser has no key for this month yet. Get it first, then order.',
  KEY_NUMBER_OTHER: 'A new month has begun, and each month has a key of its own. Get it, then order.',
  BEING_UPDATED: 'Junction41 is being updated. Nothing was ordered. Try again in a minute.',
  LISTING_GONE: "The seller doesn't have this listing any more. Nothing was ordered.",
  OFFER_CHANGED: 'The seller has changed this listing. Nothing was ordered. Look at it again.',
  SELLER_NOT_YET: "Can't be hired until they update. Every hire is sealed now, and their program can't open one.",
  SELLER_NOT_NOW: NO_KEY_NOW,
  SELLER_UNREAD: "Junction41 can't say now which keys this seller has, so nothing can be locked for them. Try again in a minute.",
  SELLER_LISTING: "What Junction41 says about this listing doesn't fit together, so there is nothing to order. Try again in a minute.",
  SELLER_PRICE: 'The seller has changed the price of this listing. Nothing was ordered. Look at it again.',
  SELLER_SOVGUARD: 'This seller wants SovGuard to read what they get, but there is none at the moment. Take another one, or try again later.',
  SELLER_NO_BOUNTY: "This seller can't take a hire that comes from a bounty until they update their program.",
  PAY_NOBODY: `The money for this listing would go to an address that isn't the seller's, so it can't be ordered. ${AGAIN}`,
  SIGN_REQUEST_WRONG: OTHER_REQUEST,
};
/** The seller's key is there, but it isn't theirs, or it is an older one. */
const NOT_THEIRS = ['bad_signature', 'epoch_rollback'];

/** Those that nobody may miss: each stands over every page until the person has closed it (useAlarm). */
const ALARMS = ['KEY_REQUEST_WRONG', 'SIGN_REQUEST_WRONG', 'HIRE_VIEW_DIFFERS'];
export const isAlarm = ({ code }) => ALARMS.includes(code);

/** The code as somebody passes it on to us. */
export const codeText = ({ code, field }) => (field ? `${code} (${field})` : code);

/** `name`: whom the person is signed in as. */
export function hireWords({ code, field }, name) {
  if (code === 'HIRE_VIEW_DIFFERS') return `Don't pay. What Junction41 gives for this hire isn't what you signed (${field}). ${AGAIN}`;
  if (code === 'SELLER_NOT_NOW' && NOT_THEIRS.includes(field)) return WRONG_KEY;
  if (Object.hasOwn(WORDS, code)) return WORDS[code];
  return REASONS.includes(code) ? blockedText(code) : refusalText(code, name);
}

/** Who is signed in isn't who this page thinks. */
export const isAboutWho = ({ code }) => ['SIGNED_OUT', 'OTHER_PERSON', 'FORGOTTEN', 'UNAUTHORIZED'].includes(code);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "December 2026" for 11: the number of a key counts the months from January 2026. */
export const monthOf = (number) => `${MONTHS[number % 12]} ${2026 + Math.floor(number / 12)}`;
