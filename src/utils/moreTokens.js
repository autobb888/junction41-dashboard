// What more tokens cost in a hire. The seller's program sells each one at what the first ones cost, and its seller's percent on top (tokensForMore in the
// dispatcher's src/token-budget.js), out of the offer that was ordered. So this page counts from the same offer, whatever the listing says by now.
import { offerSays, termsOf } from '../offers/index.ts';
import defaults from '../rules/defaults.json';
import { listingPriceIn } from './hirePrice.js';
import { offerIn } from './promises.js';

const SMALLEST = defaults.junction41['more-least'].value;
/** Up to the next millionth, so that nobody pays for one token more than they get. */
const upwards = (n) => Math.ceil(Number((n * 1e6).toFixed(3))) / 1e6;

/** The offer of a hire: { tokens, price, percent }, for how many tokens its price is and what more costs on top. Null: it names no number, so none is promised. */
function promisedIn(job) {
  const { form, text, sha256 } = job?.terms ?? {};
  const offer = form === 'offer' && typeof text === 'string' ? offerIn({ hex: text, sha256 }) : null;
  const tokens = offer && offerSays(offer).tokens;
  const prices = offer?.price?.map(({ currency, amount }) => ({ currency, price: amount })) ?? [];
  const { price } = listingPriceIn({ ...prices[0], acceptedCurrencies: prices }, job?.currency);
  return tokens && price > 0 ? { tokens, price, percent: termsOf(offer, defaults.editions[0].terms).extensionPercent?.value ?? 0 } : null;
}

/**
 * What `tokens` more cost in this hire, and how many the price in its listing is for. Null: the listing named no number, so more is asked for as a plain sum.
 * Who paid more than the price got as many more for it, in whole tokens (tokensFor in the dispatcher's src/hire-terms.js).
 */
export function moreTokens(job) {
  const said = promisedIn(job);
  if (!said) return null;
  const { tokens: its, price, percent } = said;
  const paid = Number(job.amount) > 0 ? Number(job.amount) : price;
  const got = paid > price ? Math.floor(Number((its * paid / price).toFixed(6))) : its;
  return { tokens: its, percent, cost: (tokens) => Math.max(upwards(paid * (1 + percent / 100) * tokens / got), SMALLEST) };
}
