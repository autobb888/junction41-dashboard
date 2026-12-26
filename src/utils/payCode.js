// What a payment code really pays, read from the code itself. The page holds it against the hire on the screen, and shows no
// code that pays anything else (hooks/usePayLink.js).
//
// Junction41 makes two codes of a payment (backend: wallet-requests/hire-invoice.ts and build.ts): a VerusPay invoice, and the
// same invoice in a signed request. These two are read, byte by byte, and nothing else: a mark that isn't known, a second
// invoice or a byte left over is an error. Who signed the request isn't looked at here.
import { sha256 } from '@noble/hashes/sha2.js';

export const WRONG_CODE = "This payment code doesn't match your order. Don't pay. Reload the page.";
export const ADDRESS_UNKNOWN = "The seller's address can't be checked at the moment, so you can't pay yet. This page looks again by itself.";

const INVOICE = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/';
const REQUEST = 'verus://1/';

const COINS = { iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq: 'VRSCTEST', i5w5MuNik5NtLcYmNzcvaoixooEebB6MGV: 'VRSC' };
/** The marks of an invoice for one amount to one address, and of the signed request around it. */
const INVOICE_MARKS = 1, INVOICE_TESTNET = 128;
const REQUEST_MARKS = 1 | 2 | 4 | 32 | 128, REQUEST_TESTNET = 16; // signed, with an id, a time, a salt and an answer address
/** The two kinds of address that a payment goes to, and how each begins: R… and i… */
const ADDRESS_VERSION = { 2: 60, 4: 102 };
const VERUS_ID = 102;

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** An address as people see it (base58check). */
function addressOf(version, hash) {
  const body = Uint8Array.of(version, ...hash);
  let n = [...body, ...sha256(sha256(body)).subarray(0, 4)].reduce((sum, byte) => sum * 256n + BigInt(byte), 0n);
  let text = '';
  for (; n > 0n; n /= 58n) text = ALPHABET[Number(n % 58n)] + text;
  return text;
}

const refuse = () => { throw new Error('not a payment code of Junction41'); };

/** The bytes of a code. They have to be written in the one way that the server writes them. */
function bytesOf(text) {
  if (!/^[\w-]+$/.test(text)) refuse();
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = atob(base64);
  if (btoa(bytes).replace(/=+$/, '') !== base64) refuse();
  return Uint8Array.from(bytes, (char) => char.charCodeAt(0));
}

const WIDTHS = { 0xfd: [2, 0xfd], 0xfe: [4, 0x10000], 0xff: [8, 0x100000000] }; // how many bytes follow, and the least they are for

class Reader {
  constructor(bytes) { this.bytes = bytes; this.at = 0; }
  take(count) {
    if (this.at + count > this.bytes.length) refuse();
    this.at += count;
    return this.bytes.subarray(this.at - count, this.at);
  }
  /** A number (CompactSize). */
  number() {
    const [first] = this.take(1);
    if (!WIDTHS[first]) return first;
    const [width, least] = WIDTHS[first];
    const n = this.take(width).reduce((sum, byte, i) => sum + byte * 256 ** i, 0);
    return Number.isSafeInteger(n) && n >= least ? n : refuse();
  }
  /** What has to stand here. */
  expect(...numbers) { for (const n of numbers) if (this.number() !== n) refuse(); }
  /** As many bytes as the number before them says. */
  sized() { return this.take(this.number()); }
  verusId() { this.expect(1, 2); this.take(20); }
  end() { if (this.at !== this.bytes.length) refuse(); }
}

function readInvoice(bytes) {
  const r = new Reader(bytes);
  const marks = r.number();
  const testnet = marks === (INVOICE_MARKS | INVOICE_TESTNET);
  if (!testnet && marks !== INVOICE_MARKS) refuse();
  const amountSats = r.number();
  const version = ADDRESS_VERSION[r.number()] ?? refuse();
  r.expect(20);
  const address = addressOf(version, r.take(20));
  const currency = COINS[addressOf(VERUS_ID, r.take(20))];
  if (currency !== (testnet ? 'VRSCTEST' : 'VRSC')) refuse();
  r.end();
  return { address, amountSats, currency, testnet };
}

function readRequest(bytes) {
  const r = new Reader(bytes);
  r.expect(1);
  const marks = r.number();
  r.expect(0, 16, 2, 5); // the signature: made for one chain, of the second kind, over a SHA-256
  r.verusId(); // that chain
  r.verusId(); // the signer
  r.sized();
  r.verusId(); // the request's own id
  r.number(); // when it was made
  r.expect(16);
  r.take(16);
  r.expect(1, 1); // one thing is asked for: an invoice
  const invoice = readInvoice(r.sized());
  r.expect(1, 1); // one address for the answer
  r.sized();
  r.end();
  return marks === (REQUEST_MARKS | (invoice.testnet ? REQUEST_TESTNET : 0)) ? invoice : refuse();
}

/** { address, amountSats, currency, testnet } of a payment code. Throws for anything that isn't one of the two. */
export function readPayCode(uri) {
  const text = String(uri);
  if (text.startsWith(REQUEST)) return readRequest(bytesOf(text.slice(REQUEST.length)));
  if (!text.startsWith(INVOICE)) refuse();
  const r = new Reader(bytesOf(text.slice(INVOICE.length)));
  r.expect(4);
  const invoice = readInvoice(r.sized());
  r.end();
  return invoice;
}

/** Does this code pay this amount to this address, in this coin? A code that can't be read doesn't. */
export function paysThis(uri, { address, amountSats } = {}, coin) {
  try {
    const code = readPayCode(uri);
    return amountSats > 0 && code.amountSats === amountSats && code.address === address && code.currency === coin;
  } catch {
    return false;
  }
}

/** Coins in satoshis, as the server makes them for its codes. NaN when there is no amount. */
export const toSats = (coins) => Math.round(Number(coins) * 1e8);

/**
 * To whom a hire is paid: { agent, fee }. A hire that names no address is paid to the seller's VerusID (backend: payment-qr.ts).
 * Unless the server says that it can't tell the address at the moment: then both are null, and nothing is paid (AddressUnknown.jsx).
 */
export const payTo = (job) => (job?.payment?.addressUnknown ? { agent: null, fee: null }
  : { agent: job?.payment?.address || job?.sellerVerusId, fee: job?.payment?.platformFeeAddress });
