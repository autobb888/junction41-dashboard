// The wallet command that pays both parts of a payment in one transaction. It is held against the hire on the screen, as the
// payment codes are (payCode.js): the page makes the command itself, and shows the server's only when the two are the same text.
import { NATIVE_CURRENCY } from './currency.js';
import { legFee } from './legPay.js';
import { FEE_RATE } from './ruleNumbers.js';
import { sendCurrencyCommand } from './shellQuote.js';

const canBePaid = ({ buyer, payTo, amount, fee }) => Boolean(payTo?.agent && payTo.fee && buyer?.verusId) && Number(amount) > 0 && Number.isFinite(Number(fee));
const senderOf = (buyer) => (buyer.identityName ? `${buyer.identityName}@` : buyer.verusId);
const outputsOf = ({ payTo, amount }, toJunction41, currency) => [{ address: payTo.agent, amount: Number(amount), currency }, { address: payTo.fee, amount: toJunction41, currency }];

/** The command that this page makes by itself, for a hire whose price and address it holds itself (src/hires/agreed.js), or null. */
export const ownPayCommand = (payment, coin = NATIVE_CURRENCY) => (canBePaid(payment) && Number(payment.fee) > 0
  ? sendCurrencyCommand(senderOf(payment.buyer), outputsOf(payment, Number(payment.fee), coin)) : null);

/**
 * The command that the page shows, or null when the server's isn't the one for this payment.
 *   buyer            who is signed in: { identityName, verusId }
 *   payTo            { agent, fee }: payCode.js payTo
 *   amount, fee      what the hire says, in coins. Without a fee: 5%, as for more time, a rework and a restart
 *   open             { agent, fee }: a part that is paid already is left out of the command
 */
export function payCommand(command, { buyer, payTo, amount, fee = legFee(amount), open = { agent: true, fee: true } }, coin = NATIVE_CURRENCY) {
  if (!canBePaid({ buyer, payTo, amount, fee })) return null;
  const price = Number(amount);
  const both = (toJunction41, currency) => outputsOf({ payTo, amount }, toJunction41, currency);
  const made = [
    [senderOf(buyer), both(Number(fee), coin)],
    // The answer to an approved top-up (backend: POST …/budget-request/:reqId/approve) names no coin. Its fee is that of the
    // code, or from a server of before 26 December 2026 rounded another way, which can be a satoshi more.
    [buyer.verusId, both(legFee(price), undefined)],
    [buyer.verusId, both(Math.round(price * FEE_RATE * 1e8) / 1e8, undefined)],
  ].find(([from, outputs]) => command === sendCurrencyCommand(from, outputs));
  if (!made) return null;
  const [from, [toSovagent, toJunction41]] = made;
  return sendCurrencyCommand(from, [...(open.agent ? [toSovagent] : []), ...(open.fee ? [toJunction41] : [])]);
}
