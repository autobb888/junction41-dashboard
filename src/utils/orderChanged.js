// What is different between a listing as somebody has read it and as it is now, before anything is ordered.
import { helpersWords } from './helpers.js';
import { pageChanged, priceNow, whatChanged } from './newOrder.js';
import { isSameSums } from './sameSums.js';

/**
 * What is different from what the page shows: `page`, the listing as the page has it, its price, and `shown`, the offer whose promises stand
 * there. They were read at different times, so each is looked at by itself.
 */
export function differences({ page, price, coin, shown }, facts) {
  const now = priceNow(facts);
  const other = shown && shown.sha256 !== facts.termsHash;
  const rows = other ? whatChanged({ form: 'offer', value: shown.hex, termsHash: shown.sha256 }, facts) : [];
  rows.push(...pageChanged(page, facts).filter(({ what }) => !rows.some((row) => row.what === what)));
  const isPrice = now !== null && price !== null && now !== price && !rows.some((row) => row.what === 'Price');
  if (isPrice) rows.unshift({ what: 'Price', was: `${price} ${coin}`, is: `${now} ${facts.currency}` });
  return other || rows.length > 0 ? rows : null;
}

const costOf = ({ amount, currency }) => `${amount} ${currency}`;
/** What is different between two looks at the seller. The listing doesn't say whom the money goes to, what a bounty pays, nor whether helpers can be allowed. */
export function rowsBetween(was, is) {
  const rows = whatChanged(was.facts, is.facts);
  if (costOf(was) !== costOf(is) && !rows.some(({ what }) => what === 'Price')) rows.push({ what: 'Price', was: costOf(was), is: costOf(is) });
  if (!isSameSums(was.helpers, is.helpers)) {
    rows.push({ what: 'Helpers', was: was.helpers ? helpersWords(was.helpers) : 'nothing', is: is.helpers ? helpersWords(is.helpers) : "The seller doesn't offer helpers any more." });
  }
  return was.payTo === is.payTo ? rows : [...rows, { what: 'Paid to', was: was.payTo, is: is.payTo }];
}
