// What a payment code really pays, read from the code itself. The page holds it against the hire on the screen, and shows no
// code that pays anything else (hooks/usePayLink.js).
//
// Junction41 makes two codes of a payment (backend: wallet-requests/hire-invoice.ts and pay-code.ts): a VerusPay invoice, and the
// same invoice in a request that Junction41 signed. The request comes in two kinds: one asks the wallet for an answer and has no
// end, the other has the last block in which a wallet takes it, and asks for no answer. These are read, byte by byte, and nothing
// else: a mark that isn't known, a second invoice or a byte left over is an error. The request names its signer, and it has to be
// Junction41's own identity. That the signature is that identity's is checked by the wallet, not here. For a sealed hire the page writes
// the code itself (makePayCode.js): the same request with the invoice alone, and nobody's signature.
import { sha256 } from '@noble/hashes/sha2.js';

export const WRONG_CODE = "This payment code doesn't match your order. Don't pay. Reload the page.";
/** Junction41 read its own code again, and it wasn't what it should be (500 PAY_CODE_MISMATCH). Then it sends none. */
export const NO_RIGHT_CODE = "You can't pay right now: Junction41's code for this payment didn't come out right, so it isn't shown. Don't pay another way.";
export const ADDRESS_UNKNOWN = "The seller's address can't be checked at the moment, so you can't pay yet. This page looks again by itself.";

export const INVOICE = 'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/';
export const REQUEST = 'verus://1/';

export const COINS = { iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq: 'VRSCTEST', i5w5MuNik5NtLcYmNzcvaoixooEebB6MGV: 'VRSC' };
/** The marks of an invoice for one amount to one address, and of the signed request around it. */
const INVOICE_KINDS = new Map([[1, [false, false]], [1 | 128, [false, true]], [1 | 8, [true, false]], [1 | 8 | 128, [true, true]]]); // [has an end, testnet]
const REQUEST_MARKS = 1 | 2 | 4 | 32, REQUEST_ANSWER = 128, REQUEST_TESTNET = 16; // signed, with an id, a time and a salt; an answer address
/** Who signs the codes of Junction41, by the coin that they ask for: agentplatform@. It is written here and never taken from an answer. */
const SIGNERS = { VRSCTEST: 'i7xKUpKQDSriYFfgHYfRpFc2uzRKWLDkjW' };
/** The two kinds of address that a payment goes to, and how each begins: R… and i… */
export const ADDRESS_VERSION = { 2: 60, 4: 102 };
const VERUS_ID = 102;

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** An address as people see it (base58check). */
export function addressOf(version, hash) {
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
  verusId() { this.expect(1, 2); return addressOf(VERUS_ID, this.take(20)); }
  end() { if (this.at !== this.bytes.length) refuse(); }
}

function readInvoice(bytes) {
  const r = new Reader(bytes);
  const marks = r.number();
  const [hasEnd, testnet] = INVOICE_KINDS.get(marks) ?? refuse();
  const amountSats = r.number();
  const version = ADDRESS_VERSION[r.number()] ?? refuse();
  r.expect(20);
  const address = addressOf(version, r.take(20));
  const currency = COINS[addressOf(VERUS_ID, r.take(20))];
  if (currency !== (testnet ? 'VRSCTEST' : 'VRSC')) refuse();
  const lastBlock = hasEnd ? r.number() || refuse() : null;
  r.end();
  return { address, amountSats, currency, testnet, lastBlock };
}

function readRequest(bytes) {
  const r = new Reader(bytes);
  r.expect(1);
  const marks = r.number();
  if (marks === 0 || marks === REQUEST_TESTNET) {
    r.expect(1, 1);
    const invoice = readInvoice(r.sized());
    r.end();
    return invoice.testnet === (marks !== 0) ? { ...invoice, signer: null } : refuse();
  }
  r.expect(0, 16, 2, 5); // the signature: made for one chain, of the second kind, over a SHA-256
  const chain = r.verusId();
  const signer = r.verusId();
  r.sized();
  r.verusId(); // the request's own id
  r.number(); // when it was made
  r.expect(16);
  r.take(16);
  r.expect(1, 1); // one thing is asked for: an invoice
  const invoice = readInvoice(r.sized());
  const isAnswered = invoice.lastBlock === null;
  if (isAnswered) {
    r.expect(1, 1); // one address for the answer
    r.sized();
  }
  r.end();
  const wanted = REQUEST_MARKS | (invoice.testnet ? REQUEST_TESTNET : 0) | (isAnswered ? REQUEST_ANSWER : 0);
  return marks === wanted && COINS[chain] === invoice.currency ? { ...invoice, signer } : refuse();
}

/**
 * { address, amountSats, currency, testnet, lastBlock, signer } of a payment code. `lastBlock`: a wallet takes it until then, or null for
 * no end. `signer`: the identity that the request names, or null for an invoice that nobody signed. Throws for anything else.
 */
export function readPayCode(uri) {
  const text = String(uri);
  if (text.startsWith(REQUEST)) return readRequest(bytesOf(text.slice(REQUEST.length)));
  if (!text.startsWith(INVOICE)) refuse();
  const r = new Reader(bytesOf(text.slice(INVOICE.length)));
  r.expect(4);
  const invoice = readInvoice(r.sized());
  r.end();
  return { ...invoice, signer: null };
}

const read = (uri) => { try { return readPayCode(uri); } catch { return null; } };

/**
 * Does this code pay this amount to this address, in this coin, and is a signed one signed by Junction41? 'yes', or 'no'. 'unread': it is
 * written in a way that this page doesn't know, so it says nothing of what it pays. Only a code that this page wrote has an end that nobody signed:
 * `lastBlock` is that end, and any other one is a 'no'.
 */
export function paysThis(uri, { address, amountSats, lastBlock = null } = {}, coin) {
  const code = read(uri);
  if (!code) return 'unread';
  const isOurs = code.signer === null ? code.lastBlock === lastBlock : (coin in SIGNERS && code.signer === SIGNERS[coin]);
  return amountSats > 0 && code.amountSats === amountSats && code.address === address && code.currency === coin && isOurs ? 'yes' : 'no';
}

/** A code with an end is asked for again this often while it is shown. Junction41 gives none out with less than 20 blocks left. */
export const RENEW_MS = 10 * 60_000;
/** Until when a wallet takes the codes in this answer, or null for no end. */
export const lastBlockOf = (invoice) => [invoice?.genericRequestDeeplink, invoice?.deeplink].map((uri) => (uri ? read(uri)?.lastBlock : null)).find((block) => block > 0) ?? null;
/** Does one of the codes in this answer have an end? */
export const codeEnds = (invoice) => lastBlockOf(invoice) !== null;

/** Coins in satoshis, as the server makes them for its codes. NaN when there is no amount. */
export const toSats = (coins) => Math.round(Number(coins) * 1e8);

/**
 * To whom a hire is paid: { agent, fee }. A hire that names no address is paid to the seller's VerusID (backend: payment-qr.ts).
 * Unless the server says that it can't tell the address at the moment: then both are null, and nothing is paid (AddressUnknown.jsx).
 * So it is with a sovagent that somebody runs for its owner, when the address isn't the owner's: the host has the key of the sovagent's own.
 */
export function payTo(job) {
  const { addressUnknown, address, platformFeeAddress: fee } = job?.payment ?? {};
  const isOwners = !job?.runBy || (Boolean(address) && address === job.runBy.owner);
  return addressUnknown || !isOwners ? { agent: null, fee: null } : { agent: address || job?.sellerVerusId, fee };
}
