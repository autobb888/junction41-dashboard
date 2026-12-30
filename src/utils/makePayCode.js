// The code of a payment, written by this page and not by Junction41: for a sealed hire, where the page itself has held the address and the amount
// against what the person signed (src/hires). It is the same invoice in two forms, as Junction41's are (payCode.js reads those). Verus Mobile takes
// both without a signature, because a payment is all that is in them.
import { addressOf, ADDRESS_VERSION, COINS, INVOICE, REQUEST } from './payCode.js';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const TESTNET = { VRSCTEST: true, VRSC: false };
const kindOf = (version) => Number(Object.keys(ADDRESS_VERSION).find((kind) => ADDRESS_VERSION[kind] === version));

/** The version and the 20 bytes of an address, or null for one that isn't written right. */
function bytesOf(address) {
  let n = 0n;
  for (const char of String(address)) {
    const digit = ALPHABET.indexOf(char);
    if (digit === -1) return null;
    n = n * 58n + BigInt(digit);
  }
  const bytes = [];
  for (; n > 0n; n >>= 8n) bytes.unshift(Number(n & 255n));
  const [version, ...hash] = bytes.slice(0, -4);
  return hash.length === 20 && addressOf(version, hash) === address ? { version, hash } : null;
}

/** A number (CompactSize). */
function size(n) {
  const [mark, width] = [[null, 1], [0xfd, 2], [0xfe, 4], [0xff, 8]][[0xfd, 0x10000, 0x100000000, Infinity].findIndex((end) => n < end)];
  return [...(mark ? [mark] : []), ...Array.from({ length: width }, (_, i) => Math.floor(n / 256 ** i) % 256)];
}
const sized = (bytes) => [...size(bytes.length), ...bytes];
const written = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * The codes that pay `amountSats` to `address` in this coin, named as in the answer of Junction41: { genericRequestDeeplink, deeplink }, the second
 * one for older wallets. `lastBlock`: until then a wallet takes them, or null for no end. Null where there is nothing right to write.
 */
export function makePayCodes({ address, amountSats, lastBlock = null }, coin) {
  const isTestnet = Object.hasOwn(TESTNET, coin) ? TESTNET[coin] : null;
  const to = bytesOf(address);
  const kind = to && kindOf(to.version);
  if (isTestnet === null || !kind || !Number.isSafeInteger(amountSats) || amountSats <= 0) return null;
  if (lastBlock !== null && !(Number.isSafeInteger(lastBlock) && lastBlock > 0)) return null;
  const currency = bytesOf(Object.keys(COINS).find((id) => COINS[id] === coin));
  const invoice = [...size(1 | (lastBlock ? 8 : 0) | (isTestnet ? 128 : 0)), ...size(amountSats), kind, ...sized(to.hash), ...currency.hash, ...(lastBlock ? size(lastBlock) : [])];
  return {
    genericRequestDeeplink: `${REQUEST}${written([1, isTestnet ? 16 : 0, 1, 1, ...sized(invoice)])}`,
    deeplink: `${INVOICE}${written([4, ...sized(invoice)])}`,
  };
}
