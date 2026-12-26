// Payment codes for tests. GOLDEN are the server's own, made with its functions (createHirePayInvoice, assembleGenericRequest)
// from fixed values. `payCode` writes the same bytes for any payment, and payCode.test.js holds it against them.
import { sha256 } from '@noble/hashes/sha2.js';

/** [address, satoshis, testnet, the bare code, the signed one] */
export const GOLDEN = [
  ['RQFAMp22fG1Knfv9CY2zuucmVW28D7gac3', 1, true,
    'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BCyBAQIUpCeerkeqp0F9piQ0eVoBHMsOyHCm756iNWNeMoEk_zQp25-ekbZOLQ',
    'verus://1/AbcAEAIFAQKm756iNWNeMoEk_zQp25-ekbZOLQEC_9zEuhugKdkftkXqsVYwEO57z6xGCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQECpu-eojVjXjKBJP80KdufnpG2Ti3-IBpRahAHBwcHBwcHBwcHBwcHBwcHAQEsgQECFKQnnq5HqqdBfaYkNHlaARzLDshwpu-eojVjXjKBJP80KdufnpG2Ti0BAV9odHRwczovL2FwaS5qdW5jdGlvbjQxLmlvL3YxL2pvYnMvMDAwMDAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMDAwL3BheW1lbnQtaW52b2ljZS9jYWxsYmFjaw'],
  ['iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP', 1, true,
    'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BCyBAQQUpCeerkeqp0F9piQ0eVoBHMsOyHCm756iNWNeMoEk_zQp25-ekbZOLQ',
    'verus://1/AbcAEAIFAQKm756iNWNeMoEk_zQp25-ekbZOLQEC_9zEuhugKdkftkXqsVYwEO57z6xGCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQECpu-eojVjXjKBJP80KdufnpG2Ti3-IBpRahAHBwcHBwcHBwcHBwcHBwcHAQEsgQEEFKQnnq5HqqdBfaYkNHlaARzLDshwpu-eojVjXjKBJP80KdufnpG2Ti0BAV9odHRwczovL2FwaS5qdW5jdGlvbjQxLmlvL3YxL2pvYnMvMDAwMDAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMDAwL3BheW1lbnQtaW52b2ljZS9jYWxsYmFjaw'],
  ['RQFAMp22fG1Knfv9CY2zuucmVW28D7gac3', 5000000000, true,
    'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BDSB_wDyBSoBAAAAAhSkJ56uR6qnQX2mJDR5WgEcyw7IcKbvnqI1Y14ygST_NCnbn56Rtk4t',
    'verus://1/AbcAEAIFAQKm756iNWNeMoEk_zQp25-ekbZOLQEC_9zEuhugKdkftkXqsVYwEO57z6xGCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQECpu-eojVjXjKBJP80KdufnpG2Ti3-IBpRahAHBwcHBwcHBwcHBwcHBwcHAQE0gf8A8gUqAQAAAAIUpCeerkeqp0F9piQ0eVoBHMsOyHCm756iNWNeMoEk_zQp25-ekbZOLQEBX2h0dHBzOi8vYXBpLmp1bmN0aW9uNDEuaW8vdjEvam9icy8wMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMDAvcGF5bWVudC1pbnZvaWNlL2NhbGxiYWNr'],
  ['iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP', 5000000000, true,
    'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BDSB_wDyBSoBAAAABBSkJ56uR6qnQX2mJDR5WgEcyw7IcKbvnqI1Y14ygST_NCnbn56Rtk4t',
    'verus://1/AbcAEAIFAQKm756iNWNeMoEk_zQp25-ekbZOLQEC_9zEuhugKdkftkXqsVYwEO57z6xGCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQECpu-eojVjXjKBJP80KdufnpG2Ti3-IBpRahAHBwcHBwcHBwcHBwcHBwcHAQE0gf8A8gUqAQAAAAQUpCeerkeqp0F9piQ0eVoBHMsOyHCm756iNWNeMoEk_zQp25-ekbZOLQEBX2h0dHBzOi8vYXBpLmp1bmN0aW9uNDEuaW8vdjEvam9icy8wMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMDAvcGF5bWVudC1pbnZvaWNlL2NhbGxiYWNr'],
  ['RS4MowV4jaCMR7QZkpooNNwjhCtkXU9FaT', 6172839, true,
    'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BDCB_qcwXgACFLgM2q6bMiu6Kjj9OWKZeCpMxrSgpu-eojVjXjKBJP80KdufnpG2Ti0',
    'verus://1/AbcAEAIFAQKm756iNWNeMoEk_zQp25-ekbZOLQEC_9zEuhugKdkftkXqsVYwEO57z6xGCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQECpu-eojVjXjKBJP80KdufnpG2Ti3-IBpRahAHBwcHBwcHBwcHBwcHBwcHAQEwgf6nMF4AAhS4DNqumzIruio4_TlimXgqTMa0oKbvnqI1Y14ygST_NCnbn56Rtk4tAQFfaHR0cHM6Ly9hcGkuanVuY3Rpb240MS5pby92MS9qb2JzLzAwMDAwMDAwLTAwMDAtNDAwMC04MDAwLTAwMDAwMDAwMDAwMC9wYXltZW50LWludm9pY2UvY2FsbGJhY2s'],
  ['RQFAMp22fG1Knfv9CY2zuucmVW28D7gac3', 5000000000, false,
    'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BDQB_wDyBSoBAAAAAhSkJ56uR6qnQX2mJDR5WgEcyw7IcBr1uAFcZNOatExg6tgxf59am2xM',
    'verus://1/AacAEAIFAQIa9bgBXGTTmrRMYOrYMX-fWptsTAEC_9zEuhugKdkftkXqsVYwEO57z6xGCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQECpu-eojVjXjKBJP80KdufnpG2Ti3-IBpRahAHBwcHBwcHBwcHBwcHBwcHAQE0Af8A8gUqAQAAAAIUpCeerkeqp0F9piQ0eVoBHMsOyHAa9bgBXGTTmrRMYOrYMX-fWptsTAEBX2h0dHBzOi8vYXBpLmp1bmN0aW9uNDEuaW8vdjEvam9icy8wMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMDAvcGF5bWVudC1pbnZvaWNlL2NhbGxiYWNr'],
  ['iJSViNY8UqU88smnEA2PHB3ovgqk21mRBP', 2140000, true,
    'i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/BDCB_mCnIAAEFKQnnq5HqqdBfaYkNHlaARzLDshwpu-eojVjXjKBJP80KdufnpG2Ti0',
    'verus://1/AbcAEAIFAQKm756iNWNeMoEk_zQp25-ekbZOLQEC_9zEuhugKdkftkXqsVYwEO57z6z9LAEJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkBAqbvnqI1Y14ygST_NCnbn56Rtk4t_iAaUWoQBwcHBwcHBwcHBwcHBwcHBwEBMIH-YKcgAAQUpCeerkeqp0F9piQ0eVoBHMsOyHCm756iNWNeMoEk_zQp25-ekbZOLQEBX2h0dHBzOi8vYXBpLmp1bmN0aW9uNDEuaW8vdjEvam9icy8wMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMDAvcGF5bWVudC1pbnZvaWNlL2NhbGxiYWNr'],
];

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const COIN = { true: 'iJhCezBExJHvtyH3fGhNnt2NhU4Ztkf2yq', false: 'i5w5MuNik5NtLcYmNzcvaoixooEebB6MGV' };
const ANSWER = 'https://api.junction41.io/v1/jobs/00000000-0000-4000-8000-000000000000/payment-invoice/callback';

/** An address that nobody has: a VerusID, or an R-address (version 60). Always the same one for the same word. */
export function testId(word, version = 102) {
  const body = [version, ...sha256(new TextEncoder().encode(word)).subarray(0, 20)];
  let n = [...body, ...sha256(sha256(Uint8Array.from(body))).subarray(0, 4)].reduce((sum, byte) => sum * 256n + BigInt(byte), 0n);
  let text = '';
  for (; n > 0n; n /= 58n) text = ALPHABET[Number(n % 58n)] + text;
  return text;
}

export const SELLER_R = testId('seller', 60);
export const FEE_R = testId('fee', 60);
/** Who signs Junction41's codes on testnet: agentplatform@. The golden ones name somebody else. */
export const SIGNER = 'i7xKUpKQDSriYFfgHYfRpFc2uzRKWLDkjW';
export const GOLDEN_SIGNER = testId('signer');
/** The server's own signed code with an end (backend: test/wallet-requests/pay-code.golden.ts). */
export const GOLDEN_END = {
  address: 'RFzAZGqmJRwYQz3Y7FwYJVD5mnNGZXRDY6', sats: 950043211, lastBlock: 1400090,
  uri: 'verus://1/ATcAEAIFAQKm756iNWNeMoEk_zQp25-ekbZOLQECMSIsIp91RYjJr35m41UmTpQkCiJLAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAQIa9bgBXGTTmrRMYOrYMX-fWptsTP5g4S9rEAcHBwcHBwcHBwcHBwcHBwcBATWJ_kuCoDgCFEmQigPkZmxDNr_tonRCQyk5X0bZpu-eojVjXjKBJP80KdufnpG2Ti3-Gl0VAA',
};

/** [version, ...hash] of an address, without its checksum. */
function bytesOf(address) {
  let n = [...address].reduce((sum, char) => sum * 58n + BigInt(ALPHABET.indexOf(char)), 0n);
  const bytes = [];
  for (; n > 0n; n >>= 8n) bytes.unshift(Number(n & 255n));
  return bytes.slice(0, -4);
}

/** A number as a CompactSize. */
function size(n) {
  const width = n < 0xfd ? 0 : n <= 0xffff ? 2 : n <= 0xffffffff ? 4 : 8;
  const bytes = Array.from({ length: width || 1 }, (_, i) => Math.floor(n / 256 ** i) % 256);
  return width ? [{ 2: 0xfd, 4: 0xfe, 8: 0xff }[width], ...bytes] : bytes;
}
const sized = (bytes) => [...size(bytes.length), ...bytes];
const id = (address) => [1, 2, ...bytesOf(address).slice(1)];
export const encode = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The invoice in both codes. `lastBlock`: until when a wallet takes it, or null. */
export function invoiceBytes({ address, sats, testnet = true, lastBlock = null, flags = (testnet ? 129 : 1) + (lastBlock ? 8 : 0), coin = COIN[testnet] }) {
  const [version, ...hash] = bytesOf(address);
  return [...size(flags), ...size(sats), version === 60 ? 2 : 4, ...sized(hash), ...bytesOf(coin).slice(1), ...(lastBlock === null ? [] : size(lastBlock))];
}

export const bareCode = (invoice) => `i5jtwbp6zymeay9llnraglgjqgdrffsau4://x-callback-url/iEETy7La3FTN2Sd2hNRgepek5S8x8eeUeQ/${encode([4, ...sized(invoice)])}`;

/** The signed request around it. `details` are the objects in it: one, unless a test says otherwise. `answers`: does it ask for an answer? */
export function signedCode(invoice, { testnet = true, signature = 70, signer = SIGNER, chain = COIN[testnet], requestId = COIN.true, madeAt = 1783700000, answers = true, details, flags = (testnet ? 55 : 39) + (answers ? 128 : 0), after = [] } = {}) {
  return `verus://1/${encode([
    1, ...size(flags),
    0, 16, 2, 5, ...id(chain), ...id(signer), ...sized(Array(Math.abs(signature)).fill(signature < 0 ? 3 : 9)),
    ...id(requestId), ...size(madeAt), ...sized(Array(16).fill(7)),
    ...(details ?? [1, 1, ...sized(invoice)]),
    ...(answers ? [1, 1, ...sized([...new TextEncoder().encode(ANSWER)])] : []), ...after,
  ])}`;
}

/** What GET /v1/jobs/:id/payment-qr and /refund-invoice give for a payment: both codes, with the amount and address beside them. */
export function payCode(address, amount, { signed = true, currency = 'VRSCTEST', lastBlock = null, signer, ...more } = {}) {
  const invoice = (end) => invoiceBytes({ address, sats: Math.round(amount * 1e8), lastBlock: end });
  return { address, amount, currency, qrString: 'q', deeplink: bareCode(invoice(null)), genericRequestDeeplink: signed ? signedCode(invoice(lastBlock), { answers: lastBlock === null, signer }) : null, acceptsConversion: false, isTestnet: true, ...more };
}

/** The server's answer to `url`, a GET /v1/jobs/:id/payment-qr of this hire. `legs`: what its extensions, reworks and restarts cost, by id. */
export function codeOf(job, url, legs = {}) {
  const query = new URL(url, 'http://x').searchParams;
  const leg = query.get('legId');
  const amount = leg ? legs[leg] : job.amount;
  if (query.get('type') !== 'fee') return payCode(job.payment.address || job.sellerVerusId, amount);
  return payCode(job.payment.platformFeeAddress, leg ? +(amount * 0.05).toFixed(8) : job.payment.feeAmount);
}

/** The wallet command in the server's answers: both parts of a payment at once. The answer to an approved top-up names no coin (`coin: null`). */
export function payCommandOf(from, amount, { agent = SELLER_R, junction41 = FEE_R, fee = +(amount * 0.05).toFixed(8), coin = 'VRSCTEST' } = {}) {
  const outputs = [{ address: agent, amount, ...(coin && { currency: coin }) }, { address: junction41, amount: fee, ...(coin && { currency: coin }) }];
  return `sendcurrency '${from}' '${JSON.stringify(outputs)}'`;
}
