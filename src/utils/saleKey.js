// The key a buyer's wallet makes for one sale, and what else a purchase has to keep until it is done: where the page keeps
// it, when it goes, and what the page says when something goes wrong.
import { EXPERIMENTAL_DEEPLINKS_PATH } from './walletProtocol.js';

const PREFIX = 'j41-sale-key:';
const MOST_KEPT = 100;
const SIGNED_OUT = 'j41-signed-out'; // in localStorage: when somebody last signed out in any tab. Only the time.

/**
 * Keys are kept in this tab's sessionStorage: a phone's browser may drop the tab while the wallet is in front, and the
 * page then goes on. They stay until they are forgotten (signing out does that) or the tab is closed, but a browser may
 * copy them into a duplicated tab and bring them back with a reopened one. A name starts with the identity the key
 * belongs to and a slash. `about` is what the page may show.
 *
 *   <buyer>/<seller>/<number>           the key of one sale. It stays after the hire, because the data opens with it
 *   <buyer>/<seller>/new                which number no hire has yet
 *   <buyer>/<seller>/request            what the wallet is asked for a new number, with the one-time key for its answer
 *   <buyer>/<seller>/<number>/request   the same for an older number
 *   <buyer>/hire                        the dataset whose hire window is open, and at which page
 *   <buyer>/hire/<seller>/<dataset>     the question that was asked of it last, and its price
 *   <buyer>/order/<seller>/<dataset>    the hire of it that the phone is asked to approve
 *   <buyer>/work                        the listing of a sovagent whose hire window is open, and at which page
 *   <buyer>/draft                       what they typed in it, locked (hooks/useLockedDraft.js)
 *
 * A tab keeps 100, far below what a browser allows. Then the oldest questions go first, and last the keys, of which this page
 * can't tell whether the sale is over, and a hire that may have been made. A key that went is no loss: the wallet makes it
 * again. An error with the code NO_ROOM when the tab can't keep it: other things of the page can fill it.
 */
export function rememberKey(name, ivkHex, about) {
  try {
    sessionStorage.setItem(PREFIX + name, JSON.stringify({ ivkHex, about, at: Date.now() }));
  } catch {
    throw Object.assign(new Error('NO_ROOM'), { code: 'NO_ROOM' });
  }
  const names = kept();
  if (names.length > MOST_KEPT) names.sort((a, b) => rank(b) - rank(a) || keptAt(b) - keptAt(a)).slice(MOST_KEPT).forEach(drop);
}

/** `{ivkHex, about}`, or null. */
export function recallKey(name) {
  const { ivkHex, about } = JSON.parse(sessionStorage.getItem(PREFIX + name)) ?? {};
  return about === undefined ? null : { ivkHex, about };
}

/** The key that opens this order, if this tab has it: one for another address is of no use. Read it when it's needed, and don't keep it. */
export function keyOfSale(buyer, { sellerVerusId, sale }) {
  const key = recallKey(`${buyer}/${sellerVerusId}/${sale.sale}`);
  return key?.about.addressHex === sale.sealTo ? key.ivkHex : null;
}

/** rememberKey for what has no key of its own. It is only needed after a reload, so a tab with no room goes on without it. */
export function remember(name, about) {
  try { rememberKey(name, null, about); } catch { /* what was kept under this name before stays */ }
}
export const recall = (name) => recallKey(name)?.about ?? null;
/** All that is kept under a place, like `<buyer>/order/<seller>`. */
export const recallUnder = (place) => kept().map((name) => name.slice(PREFIX.length)).filter((name) => name.startsWith(`${place}/`)).map(recall);

export function forgetKey(name) {
  drop(PREFIX + name);
}

/** No hire can be made with the number any more that this buyer has for this seller. The next purchase asks for another. */
export function numberIsUsed(buyer, seller) {
  forgetKey(`${buyer}/${seller}/new`);
}

/** Forgets the keys of everybody but this identity; without one, every key. */
export function forgetKeys(identity) {
  kept().filter((name) => !(identity && name.startsWith(`${PREFIX}${identity}/`))).forEach(drop);
}

const kept = () => Object.keys(sessionStorage).filter((name) => name.startsWith(PREFIX));
const keptAt = (name) => JSON.parse(sessionStorage.getItem(name)).at;
function rank(name) {
  const { ivkHex, about } = JSON.parse(sessionStorage.getItem(name));
  if (ivkHex || about?.phase === 'checking') return 2;
  return name.split('/').length > 2 && name.split('/')[1] === 'hire' ? 0 : 1;
}
const drop = (name) => sessionStorage.removeItem(name);

const DRAFTS = 'j41-drafts';
const TABS_HAVE_MS = 200;
const hasDraft = () => kept().some((name) => name.endsWith('/draft')); // hooks/useLockedDraft.js

/** Whether an order that somebody began to write is in a tab of this browser. Only its own tab has it, so the others are asked. */
export function isDraftInATab() {
  if (hasDraft()) return Promise.resolve(true);
  if (!globalThis.BroadcastChannel) return Promise.resolve(false);
  return new Promise((resolve) => {
    const tabs = new BroadcastChannel(DRAFTS);
    const say = (is) => { clearTimeout(timer); tabs.close(); resolve(is); };
    const timer = setTimeout(say, TABS_HAVE_MS, false);
    tabs.onmessage = ({ data }) => { if (data === 'draft') say(true); };
    tabs.postMessage('draft?');
  });
}

/** Answers the other tabs. Gives what ends that. */
export function sayDrafts() {
  if (!globalThis.BroadcastChannel) return undefined;
  const tabs = new BroadcastChannel(DRAFTS);
  tabs.onmessage = ({ data }) => { if (data === 'draft?' && hasDraft()) tabs.postMessage('draft'); };
  return () => tabs.close();
}

let heard = 0; // the last sign-out that this tab knows of

/** Signing out empties every tab. This is the word to the others. */
export function saySignOut() {
  heard = Date.now();
  try { localStorage.setItem(SIGNED_OUT, heard); } catch { /* no room: the others find out when they ask Junction41 */ }
}

/** `onSignOut` runs when somebody signs out in another tab. Gives what ends that. */
export function hearSignOuts(onSignOut) {
  // A phone's browser puts tabs away, and such a tab hears nothing. So it looks when it is opened again.
  const last = () => Number(localStorage.getItem(SIGNED_OUT));
  heard = last();
  kept().filter((name) => keptAt(name) < heard).forEach(drop);
  function hear() {
    heard = last();
    onSignOut();
  }
  const onStorage = ({ key }) => { if (key === SIGNED_OUT) hear(); };
  // The same for a page that the browser kept as it was, and shows again when somebody goes back to it.
  const onShow = () => { if (last() > heard) hear(); };
  window.addEventListener('storage', onStorage);
  window.addEventListener('pageshow', onShow);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('pageshow', onShow);
  };
}

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** The 20 bytes inside an i-address, as hex. A version byte comes before them and a 4-byte checksum after. */
export function idHex(iAddress) {
  let n = 0n;
  for (const letter of iAddress) n = n * 58n + BigInt(BASE58.indexOf(letter));
  return n.toString(16).slice(2, 42);
}

// The part of the page that works with keys failed. Nothing is wrong with the answer, and trying again may work.
const PAGE_FAULTS = {
  WORKER_FAILED: { what: 'The part of this page that works with keys stopped.', next: 'Reload the page.' },
  LIB_DOWNLOAD: { what: 'The Verus library could not be downloaded. Check your connection.', next: 'Reload the page.' },
  SEAL_LIB: { what: 'The Verus library did not work in this browser.', next: 'Reload the page. If it says this again, use a newer browser.' },
  SEAL_LIB_HASH: { what: 'The Verus library that arrived is not the expected file.', next: 'Reload the page.' },
};

const SEND_REPORT = 'Copy the report and send it to us.';
const UNKNOWN_FORM = `The wallet's answer has a form Junction41 doesn't take. ${SEND_REPORT}`;
const READABLE_KEY = `The wallet sent the key in a form others could read. Junction41 refused it. ${SEND_REPORT}`;

const REASONS = {
  // This browser
  'no-worker': 'This browser can\'t run work in the background, and opening data needs that. Use a newer browser.',
  'no-wasm': 'This browser has WebAssembly switched off or doesn\'t have it, and the Verus library needs it. Use another browser.',
  'no-subtle': 'This page works only over https.',
  NO_ROOM: 'This tab has no room left to keep your key. Open Junction41 in a new tab and go on there.',
  // Making the request
  UNREACHABLE: 'Junction41 could not be reached. Check your connection and try again.',
  UNAUTHORIZED: 'You were signed out. Sign in and try again.',
  RATE_LIMITED: 'That was too many requests. Wait a minute and try again.',
  SELLER_IS_BUYER: 'You are signed in as the seller. Sign in with another identity.',
  SELLER_NOT_FOUND: 'Junction41 doesn\'t know this seller.',
  SALE_NOT_FOUND: 'Junction41 no longer keeps this sale number. Start over.',
  CHAIN_SYNCING: 'Junction41\'s Verus node is catching up. Try again in a minute.',
  RPC_UNAVAILABLE: 'Junction41\'s Verus node doesn\'t answer. Try again in a minute.',
  OTHER_IDENTITY: 'You are signed in with another identity now, perhaps from another tab. Ask again.',
  BAD_LINK: 'Junction41 sent a link that is not one for a Verus wallet, so it is not shown.',
  // Waiting for the wallet
  INVALID_SIGNATURE: 'An answer came back, but its signature was wrong. Scan again.',
  ALREADY_ANSWERED: 'Two different answers came back for this request. Scan again.',
  PLAINTEXT_KEY_RESPONSE: READABLE_KEY,
  INLINE_KEY_LEAK: READABLE_KEY,
  NO_DETAILS: UNKNOWN_FORM,
  DISALLOWED_DETAIL_TYPE: UNKNOWN_FORM,
  NO_ENCRYPTED_DETAIL: UNKNOWN_FORM,
  MULTIPLE_ENCRYPTED_DETAILS: UNKNOWN_FORM,
  NOT_DATA_DESCRIPTOR: UNKNOWN_FORM,
  NOT_ENCRYPTED: UNKNOWN_FORM,
  NO_OBJECTDATA: UNKNOWN_FORM,
  NO_EPK: UNKNOWN_FORM,
  NOT_OPAQUE: UNKNOWN_FORM,
  REQUEST_EXPIRED: 'This request has ended: it lasts 30 minutes. Ask again.',
  // Opening the answer
  NO_REQUEST_ID: 'The answer doesn\'t say which request it is for, so this page does not use it.',
  OTHER_REQUEST: 'The answer is for another request, so this page does not use it.',
  SEAL_SPENDING_KEY: 'The wallet sent a key that could also spend money. This page refused it and did not keep it.',
  SEAL_OPEN_FAILED: 'It did not open with the key this page made for it.',
  SEAL_KEY: 'The key in the answer doesn\'t fit its address.',
  SEAL_WIRE: UNKNOWN_FORM,
  SEAL_EPK: UNKNOWN_FORM,
  SEAL_TOO_LARGE: UNKNOWN_FORM,
  OTHER_WALLET: 'This is another wallet than the one you bought with. Open the wallet profile that you bought with, and ask again.',
  // Opening what was bought
  DOWNLOAD_BROKE: 'The download broke off. Nothing was saved. Check your connection, and open it again.',
  PART_DAMAGED: "The data arrived damaged. That is Junction41's fault or the connection's, not the seller's. Nothing was saved. Open it again later, and ask support if it says this again.",
  REFUSED: "Junction41 doesn't hand over the data now. Nothing was saved. Try again later.",
  OTHER_DELIVERY: "What Junction41 has for this order doesn't fit what you ordered. Nothing was downloaded. Ask support.",
  NO_RECORD: "The data is checked with the description of the edition that you bought, and Junction41 doesn't give it now. Nothing was downloaded. Try again later, and ask support if it says this again.",
  CANNOT_OPEN: "All of it arrived, but it doesn't open with your key: what the seller stored can't be used. Nothing was saved.",
  TOO_LONG: 'Opening and checking it took longer than 5 minutes, so this page stopped. Nothing was saved. Open it on another device, best on a computer with a new browser. If it takes as long there too, the data itself may be at fault.',
};

export const isPageFault = (code) => Object.hasOwn(PAGE_FAULTS, code);

/**
 * What to tell the person. `identity`: the name they are signed in with. `next`: what they can do here about a fault of
 * the page, when that is not a reload.
 */
export function refusalText(code, identity, next) {
  if (isPageFault(code)) return `${PAGE_FAULTS[code].what} ${next ?? PAGE_FAULTS[code].next}`;
  if (code === 'SIGNER_MISMATCH') return `An answer came back from another identity. Scan again, and answer with the wallet profile that holds ${identity}.`;
  if (code === 'NO_ANSWER') {
    return [
      'No usable answer yet. Three things to look at in Verus Mobile:',
      `1. ${identity} is in the wallet profile that is open, on testnet.`,
      `2. ${EXPERIMENTAL_DEEPLINKS_PATH} is on.`,
      '3. That profile has a Z seed. The wallet needs one to make keys.',
    ].join('\n');
  }
  return Object.hasOwn(REASONS, code) ? REASONS[code] : `That did not work (${code}). Try again.`;
}

/** Why there is no answer of use: "Junction41 can't be reached." */
export const troubleText = (code) => (code === 'UNREACHABLE' ? "Junction41 can't be reached." : `Junction41 answers with an error (${code}).`);

/** While a request waits: why Junction41 doesn't say how it stands. */
export function outageText(code) {
  if (code === 'PAYMENT_NOT_MINED') return "Your phone's answer is here. A payment for this hire isn't in a block yet, and once it is, this goes on by itself. Leave this page open.";
  return `${troubleText(code)} Your request still stands, and this page goes on asking.`;
}
