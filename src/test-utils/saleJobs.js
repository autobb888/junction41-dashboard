// Test-only (and for scripts/swam-preview.mjs): an order for a dataset in each stage, as GET /v1/jobs/:id gives it. `salesAt`
// makes them around a moment; the tests have theirs at 2026-12-16 12:00 UTC.
import { FEE_R, SELLER_R } from './payCodes.js';

const HOUR = 60;
const DAY = 24 * HOUR;

const TERMS = {
  v: 2, dataset: 'orchard-2026', edition: 3, editionSha256: 'ab'.repeat(32), buy: 'rows',
  where: [{ field: 'color', op: 'eq', value: 'red' }], rows: 214, price: '0.0001', sale: 7, sealTo: 'cd'.repeat(43),
};
const WHOLE = { ...TERMS, buy: 'whole', price: '0.5', where: undefined, rows: undefined };
export const datasetTerms = (terms = TERMS) => ({
  v: 2, termsVersion: 2, datasetId: terms.dataset, where: terms.where ?? [], canonical: JSON.stringify(terms), hash: 'ef'.repeat(32), unitPrice: terms.price, unitCurrency: 'VRSCTEST',
});
export const BOUGHT_WHOLE = { amount: 0.5, datasetTerms: datasetTerms(WHOLE), sale: { buy: 'whole', rows: 12400, bytes: 3145728, price: '0.5' } };

/** Goes over the order in any stage: a skill was bought. An older Junction41 doesn't say `kind`. */
export const A_SKILL = { ...BOUGHT_WHOLE, sale: { ...BOUGHT_WHOLE.sale, kind: 'package', rows: 0 } };

/** What happens if the data turns out to be bad: the server's words. */
export const IF_BAD = { sendAgainHours: 24, refundPercent: 100, text: "If the buyer disputes the order, the seller has 24 hours to send the right data, once. If it doesn't come, the seller owes the buyer the whole price back." };

export const SELLER_TX = 'a1'.repeat(32);
export const FEE_TX = 'f1'.repeat(32);
export const OTHER_TX = 'c1'.repeat(32);
export const PAID = { txid: SELLER_TX, platformFeeTxid: FEE_TX, platformFeeVerified: true, verified: true };
/** A part that was seen on the chain and isn't counted yet. `side` is 'labour' (the seller's) or 'fee'. */
export const seen = (side, confirmations = 0, required = 1) => ({ leg: 'hire:j-sale', side, txid: side === 'fee' ? FEE_TX : SELLER_TX, confirmations, required });

export function salesAt(nowMs) {
  const at = (minutes) => new Date(nowMs + minutes * 60_000).toISOString();
  // The extra day after the hour; a payment needs some minutes to be confirmed, so the last invoice is given 5 minutes before.
  const SEALED = { sealedAt: at(-20), payBy: at(40), payUntil: at(40 + DAY - 5) };
  const LAPSED = { sealedAt: at(-2 * HOUR), payBy: at(-HOUR) };
  const STAGES = {
    hired: ['requested', { answerBy: at(23 * HOUR) }],
    sealed: ['accepted', SEALED],
    expired: ['cancelled', { ...LAPSED, partsExpireAt: at(23 * HOUR), payUntil: at(23 * HOUR - 5) }],
    released: ['delivered', { ...SEALED, payUntil: null, releasedAt: at(-5), partsExpireAt: at(7 * DAY - 5) }],
    declined: ['cancelled', { declineReason: 'edition_gone' }],
    unanswered: ['cancelled', {}],
    cancelled: ['cancelled', { stage: 'closed' }], // the buyer did it
    closed: ['cancelled', { sealedAt: at(-27 * HOUR), payBy: at(-26 * HOUR), partsExpireAt: at(-2 * HOUR), partsDeletedAt: at(-2 * HOUR) }],
  };

  /** An order in this stage. `over` goes over the job; its `sale` and `payment` go over theirs. */
  function saleJob(stage, over = {}) {
    const [status, times] = STAGES[stage] ?? ['accepted', {}];
    const ordered = new Date((Date.parse(times.sealedAt) || nowMs - 20 * 60_000) - 40 * 60_000).toISOString();
    return {
      id: 'j-sale', jobHash: 'h-sale', status, serviceType: 'dataset', serviceId: 's-data', buyerVerusId: 'iMe', sellerVerusId: 'iSeller',
      description: 'Rows of a dataset.', amount: 0.0214, currency: 'VRSCTEST', datasetTerms: datasetTerms(), paymentsSeen: [],
      delivery: null, session: null, seller: {}, signatures: { request: 's' }, timestamps: { created: ordered, requested: ordered },
      ...over,
      payment: { address: ['sealed', 'expired', 'released'].includes(stage) ? SELLER_R : null, platformFeeAddress: FEE_R, txid: null, verified: false, platformFeeTxid: null, platformFeeVerified: false, feeAmount: 0.00107, sellerRefund: null, platformFeeReturnNote: null, paidTwice: [], ...(stage === 'released' ? PAID : {}), ...over.payment },
      sale: {
        stage, sale: 7, sealTo: 'cd'.repeat(43), edition: 3, editionSha256: 'ab'.repeat(32), buy: 'rows', rows: 214, bytes: 62464, price: '0.0001',
        hire: { text: 'the order', signature: 'AgX', form: 'signdata' }, manifestHash: null, answerBy: null, sealedAt: null, payBy: null, payUntil: null, releasedAt: null, partsExpireAt: null, partsDeletedAt: null,
        declineReason: null, declineNote: null, deliveryNumber: 1, check: null, deliverAgainBy: null, disputeAnswer: null, ifBad: IF_BAD, ...times, ...over.sale,
      },
    };
  }

  return { at, saleJob, stages: Object.keys(STAGES) };
}

export const NOW = Date.parse('2026-12-16T12:00:00Z');
export const { at, saleJob, stages: EVERY_STAGE } = salesAt(NOW); // EVERY_STAGE: the names that saleJob knows
