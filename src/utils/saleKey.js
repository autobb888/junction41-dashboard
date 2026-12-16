// The key a buyer's wallet makes for one sale: where the page keeps it, and what it says when something goes wrong.
import { EXPERIMENTAL_DEEPLINKS_PATH } from './walletProtocol.js';

const PREFIX = 'j41-sale-key:';

/**
 * Keys are kept in this tab only, until they are forgotten or the tab is closed: a phone's browser may drop the tab
 * while the wallet is in front, and the page then goes on. `about` is what the page may show.
 */
export function rememberKey(name, ivkHex, about) {
  sessionStorage.setItem(PREFIX + name, JSON.stringify({ ivkHex, about }));
}

/** `{ivkHex, about}`, or null. */
export function recallKey(name) {
  return JSON.parse(sessionStorage.getItem(PREFIX + name));
}

export function forgetKey(name) {
  sessionStorage.removeItem(PREFIX + name);
}

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/** The 20 bytes inside an i-address, as hex. A version byte comes before them and a 4-byte checksum after. */
export function idHex(iAddress) {
  let n = 0n;
  for (const letter of iAddress) n = n * 58n + BigInt(BASE58.indexOf(letter));
  return n.toString(16).slice(2, 42);
}

const REASONS = {
  // This browser
  'no-worker': 'This browser can\'t run work in the background, and opening data needs that. Use a newer browser.',
  'no-wasm': 'This browser has WebAssembly switched off or doesn\'t have it, and the Verus library needs it. Use another browser.',
  'no-subtle': 'This page works only over https.',
  SEAL_LIB: 'The Verus library did not start in this browser. Reload the page. If it says this again, use a newer browser.',
  SEAL_LIB_HASH: 'The Verus library that arrived is not the expected file. Reload the page.',
  WORKER_FAILED: 'The part of this page that works with keys stopped. Reload the page.',
  // Making the request
  UNREACHABLE: 'Junction41 could not be reached. Check your connection and try again.',
  UNAUTHORIZED: 'You were signed out. Sign in and try again.',
  RATE_LIMITED: 'That was too many requests. Wait a minute and try again.',
  SELLER_IS_BUYER: 'You are signed in as the seller. Sign in with another identity.',
  SELLER_NOT_FOUND: 'Junction41 doesn\'t know this seller.',
  SALE_NOT_FOUND: 'Junction41 no longer keeps this sale number. Start over.',
  CHAIN_SYNCING: 'Junction41\'s Verus node is catching up. Try again in a minute.',
  RPC_UNAVAILABLE: 'Junction41\'s Verus node doesn\'t answer. Try again in a minute.',
  BAD_LINK: 'Junction41 sent a link that is not one for a Verus wallet, so it is not shown.',
  // Waiting for the wallet
  NO_ANSWER: `Nothing came back. In Verus Mobile, turn on ${EXPERIMENTAL_DEEPLINKS_PATH}. If it is on, see whether the wallet asks for a Z seed: it needs one to make keys.`,
  INVALID_SIGNATURE: 'An answer came back, but its signature was wrong. Scan again.',
  PLAINTEXT_KEY_RESPONSE: 'The wallet sent the key in a form others could read. Junction41 refused it.',
  INLINE_KEY_LEAK: 'The wallet sent the key in a form others could read. Junction41 refused it.',
  REQUEST_EXPIRED: 'This request has ended: it lasts 30 minutes. Ask again.',
  // Opening the answer
  NO_REQUEST_ID: 'The answer doesn\'t say which request it is for, so this page does not use it.',
  OTHER_REQUEST: 'The answer is for another request, so this page does not use it.',
  SEAL_SPENDING_KEY: 'The wallet sent a key that could also spend money. This page refused it and did not keep it.',
  SEAL_OPEN_FAILED: 'It did not open with the key this page made for it.',
  SEAL_KEY: 'The key in the answer doesn\'t fit its address.',
  SEAL_WIRE: 'The answer has a form this page doesn\'t know.',
};

/** What to tell the person. `identity`: the name they are signed in with. */
export function refusalText(code, identity) {
  if (code === 'SIGNER_MISMATCH') return `An answer came back from another identity. Scan again, and choose ${identity} in the wallet.`;
  return REASONS[code] ?? `That did not work (${code}). Try again.`;
}
