// What Junction41 owes back (GET/POST /v1/admin/fee-returns). No server sends money: whoever runs Junction41 does, from a wallet, and enters the transaction here.
import { apiFetch } from './api.js';
import { NATIVE_CURRENCY } from './currency.js';
import { jsonBody } from './fetchWithin.js';
import { readSoon, said } from './said.js';
import { shellQuote } from './shellQuote.js';

export const PAGE = 25;

// The method stands last in both calls: there the system map finds it.
/** { data: lines, total } or { error }. What fits nothing comes last, over all pages. */
export const readFeeReturns = (offset) => readSoon((within) => apiFetch(`/v1/admin/fee-returns?limit=${PAGE}&offset=${offset}`, { ...within, method: 'GET' }));

/** One payment can have several lines, each with its own part. */
export const keyOf = ({ txid, why, orderCode, leg }) => `fee:${txid}:${why}:${orderCode ?? leg ?? ''}`;

const MAY_COUNT_LATER = ['REFUND_UNCONFIRMED', 'TX_NOT_FOUND'];
const IS_GONE = ['ALREADY_RETURNED', 'PAYMENT_COUNTED', 'NOT_FOUND'];
/**
 * Puts the transaction that sent a line back on record: { isDone }, { isGone, says } when the line isn't open any more, { waits } while
 * that transaction may still count, or { refused } when it doesn't. Each in the server's words.
 */
export async function recordFeeReturn({ txid, why, orderCode, leg }, returnedTxid, toAddress) {
  const body = { txid, why, orderCode, leg, returnedTxid, ...(toAddress && { toAddress }) };
  const { error } = await said(apiFetch('/v1/admin/fee-returns', { retry429: false, ...jsonBody(body), method: 'POST' }));
  if (!error) return { isDone: true };
  const { code, status, message } = error;
  if (IS_GONE.includes(code)) return { isGone: true, says: message };
  if (MAY_COUNT_LATER.includes(code) || [401, 403, 429].includes(status) || !(status < 500)) return { waits: message };
  return { refused: message };
}

const PARTS = {
  hire: 'a hire', extension: 'more time in a hire', rework: 'a rework', reactivation: 'a restart of a hire',
  data: 'an order of data', skill: 'an order of a skill', pack: 'a pack',
};
const WHY = {
  ended: 'It has ended, so the part goes back.',
  twice: 'It was paid twice.',
  together: "The same payment paid for something else too, so it didn't count for this.",
  too_much: 'More came than that part: this is what was too much.',
  too_little: "Less came than that part, so it didn't count.",
};
/** What a line is for, in words. */
export const forWhat = ({ why, part }) => (why === 'unmatched' ? 'Nothing says what it was for.' : `Junction41's part for ${PARTS[part] ?? 'an order'}. ${WHY[why] ?? ''}`.trim());

export const isOtherCoin = (line) => line.whyNot === 'token';
/** The amount with all its digits, as the server has it, and never as a number: a small one would print as 1e-7. */
const digits = (amount) => (amount.includes('.') ? amount.replace(/\.?0+$/, '') : amount);
export const amountOf = ({ amount, currency }) => `${digits(amount)} ${currency ?? NATIVE_CURRENCY}`;

/** An R-address, an i-address or a name with its @. The server asks the chain. */
export const isAddress = (text) => /^[Ri][1-9A-HJ-NP-Za-km-z]{33}$/.test(text) || /^[^/\\:*?"<>|@]+@$/.test(text);

/** The command that sends it. '*': with whatever is in the wallet that it runs in, as nobody here knows which address that is. */
export const returnCommand = (line, to) => `sendcurrency '*' ${shellQuote(`[{"address":${JSON.stringify(to)},"amount":${digits(line.amount)}}]`)}`;
