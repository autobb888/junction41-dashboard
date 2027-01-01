import { useCallback, useContext, useEffect } from 'react';
import { HireContext } from '../../context/HireContext';
import { useConfirmations } from '../../hooks/useConfirmations';
import { useInvoice } from '../../hooks/useInvoice';
import { usePayLink } from '../../hooks/usePayLink';
import { setPaymentMark, usePaymentMark } from '../../hooks/usePaymentMark';
import { usePayNumber } from '../../hooks/usePayNumber';
import { useStep } from '../../hooks/useStep';
import { amountText } from '../../utils/currency';
import { hasPassed, shortTime } from '../../utils/date';
import { ANY_WALLET, exactly } from '../../utils/legPay';
import { makePayCodes } from '../../utils/makePayCode';
import { lastBlockOf, payTo, toSats, WRONG_CODE } from '../../utils/payCode';
import { payeeText } from '../../utils/payee';
import { payBefore, saleView } from '../../utils/saleStage';
import AddressUnknown from '../AddressUnknown';
import AwayNote from '../AwayNote';
import CopyButton from '../CopyButton';
import OtherWallet from '../OtherWallet';
import PaidDirectly from '../PaidDirectly';
import WalletRequest from '../WalletRequest';

const PAYMENT = { fee: () => "of Junction41's fee", agent: (payee) => `to ${payee}` };
const HERE = { fee: () => "Junction41's fee is here.", agent: (payee) => `The payment to ${payee} is here.` };
const WAIT = "Have you paid? Then wait, and don't pay again: Junction41 sees it after a minute or so, and this page goes on by itself.";

/** It comes into view again when `state` changes: a code takes more room than the line that stands for it until it is there. */
function Frame({ state, onClose, children }) {
  return (
    <section {...useStep(state)} className="dataset-step sale-pay" aria-label="Payment">
      {children}
      <button type="button" className="btn-secondary text-sm self-start" onClick={onClose}>Close</button>
    </section>
  );
}

/** Steps 1 and 2: the code of the part that comes next. */
function PayPart({ job, view: { part, parts, state, died, waits }, away, onUpdate, onClose }) {
  const { invoice, refusal } = useInvoice({ jobId: job.id, part, stage: job.sale.stage, onRefused: onUpdate });
  const gone = usePaymentMark('had', job.id, part);
  const went = usePaymentMark('went', job.id, part);
  const goes = useCallback(() => setPaymentMark('went', job.id, part, true), [job.id, part]);

  const { late } = invoice ?? {};
  // While Junction41 is silent nobody but this computer's clock says that an order may be over, and then its code goes.
  const over = away && hasPassed(job.sale.payUntil);
  const fee = part === 'fee';
  const order = { address: payTo(job)[part], amount: fee ? job.payment.feeAmount : job.amount };
  const payee = payeeText(job.runBy, 'the seller');
  const unknown = order.address === null; // nobody can be paid at the moment, and the server gives no invoice either
  // Junction41's part has an amount of its own, by which it is told from that of another order at the same price. Without one it is the plain amount.
  const plainSats = toSats(order.amount);
  const given = usePayNumber(job.id, null, fee && !unknown ? { address: order.address, amountSats: plainSats, currency: job.currency } : null);
  const isNumbered = Boolean(given?.amountSats);
  const refused = refusal ? null : given?.refused;
  const isReady = invoice && given !== undefined && !given?.refused;
  // Of a sealed order, and with an amount of its own, the page writes the code itself, from what it held against the order. Junction41's answer
  // says that it can be paid, and until when: of two last blocks the earlier one counts.
  const isOwn = useContext(HireContext).isOwn || isNumbered;
  const ends = [isNumbered ? given.lastBlock : null, isOwn ? lastBlockOf(invoice) : null].filter(Boolean);
  const paid = { address: order.address, amountSats: isNumbered ? given.amountSats : plainSats, lastBlock: ends.length > 0 ? Math.min(...ends) : null };
  const { link: deeplink, other: otherCode, wrong } = usePayLink(over || !isReady ? null : isOwn ? makePayCodes(paid, job.currency) : invoice, paid);
  useEffect(() => {
    if (!deeplink) return undefined;
    const look = () => { if (document.visibilityState === 'hidden') goes(); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [deeplink, goes]);

  const other = fee ? 'agent' : 'fee';
  const coins = (amount) => `${amountText(amount)} ${job.currency}`;
  const news = refusal?.kind === 'news'; // Junction41 knows more of the payments than this page, which reads the order again
  return (<Frame state={isReady ? 'code' : refusal || refused ? 'refused' : 'asking'} onClose={onClose}>
    <div role="status">
      <h3>{fee ? `1 of 2: Junction41's fee, ${coins(order.amount)}` : `2 of 2: ${payee}, ${coins(order.amount)}`}</h3>
      {parts[other] && !news && <p>{HERE[other](payee)}</p>}
      {died.includes(part) && <p className="sale-warning">Your payment of it failed, so it is paid once more.</p>}
      {gone && !died.includes(part) && !news && <p className="sale-warning">{`Junction41 doesn't see your payment ${part === 'fee' ? 'of its fee' : PAYMENT[part](payee)} any more. Another order of yours at the same price may have it: if that one shows it, pay this one too. If not, look in your wallet first: if it's still there, don't pay again. Open “I have paid, but it isn't shown here” above.`}</p>}
      {went && !away && (!refusal || refusal.kind === 'trouble') && <p className="sale-warning">{WAIT}</p>}
    </div>
    <PaidDirectly seller={job.sellerVerusId} runBy={job.runBy} className="" />
    {away && <AwayNote />}
    {late && !over && <p className="sale-warning">{`${late.message} Pay before ${shortTime(job.sale.payUntil)}.`}</p>}
    {!late && !over && !waits.agent && state === 'sealed' && refusal?.kind !== 'final' && <p>{`Pay both parts before ${payBefore(job.sale)}.`}</p>}
    {unknown && <AddressUnknown className="sale-warning" />}
    {refusal && !((away || unknown) && refusal.kind === 'trouble') && <p role={refusal.kind === 'final' ? 'alert' : 'status'} className="sale-warning">{refusal.text}</p>}
    {refused && !over && <p role="alert" className="sale-warning">{refused}</p>}
    {!isReady && !refusal && !refused && !(invoice && over) && !unknown && <p role="status">Getting the code…</p>}
    {invoice && over && <p role="status">The time to pay is probably over, so the code is gone. It comes back if Junction41 still takes a payment.</p>}
    {isReady && !over && !deeplink && !unknown && <p role="alert">{wrong ? WRONG_CODE : "This code can't be shown. Reload the page."}</p>}
    {deeplink && (<>
      <WalletRequest deeplink={deeplink} advice={false} onOpen={goes} />
      <OtherWallet other={otherCode} />
      {!went && !away && <p>{WAIT}</p>}
      {isNumbered ? (<>
        <p>{`The code asks for ${coins(paid.amountSats / 1e8)} `}<CopyButton text={amountText(paid.amountSats / 1e8)} label="Copy" name="Copy the amount" />{', to '}<code>{order.address}</code>{' '}<CopyButton text={order.address} label="Copy" name="Copy the address" />{`. ${exactly()} Pay only once.`}</p>
        <p>{ANY_WALLET}</p>
      </>) : <p>{`The code asks for ${coins(order.amount)}, to `}<code>{order.address}</code>. Pay with the wallet that approved this order, and only once.</p>}
    </>)}
  </Frame>);
}

/** Step 3: "Waiting for 6 confirmations: 2 so far, about 4 minutes more." A block takes about a minute. */
function waitText({ fee, agent }, confirmations) {
  const waiting = [fee, agent].filter((part) => part.required);
  const required = waiting[0]?.required ?? confirmations;
  if (!required) return 'Waiting until they are confirmed.';
  const soFar = Math.min(...(waiting.length > 0 ? waiting.map((part) => part.confirmations) : [0]));
  const more = required - soFar;
  if (more <= 0) return 'They are confirmed. This page goes on in a moment.';
  const minutes = more === 1 ? 'about a minute' : `about ${more} minutes`;
  if (required === 1) return `Waiting for one confirmation, ${minutes}.`;
  return soFar === 0 ? `Waiting for ${required} confirmations, ${minutes}.` : `Waiting for ${required} confirmations: ${soFar} so far, ${minutes} more.`;
}

/**
 * Paying an order for a dataset with a phone wallet, which pays one thing at a time: first Junction41's fee, then the seller,
 * then their confirmations. Which step it is comes from the order as Junction41 has it, so it is the same after a reload and in
 * another tab, and no code stays for a part that is paid. `away`: no news of the order comes; its card reads that out.
 */
export default function PaySalePanel({ job, away, onUpdate, onClose }) {
  const view = saleView(job);
  const confirmations = useConfirmations(job);
  if (view.step !== 3) return <PayPart job={job} view={view} away={away} onUpdate={onUpdate} onClose={onClose} />;
  return (
    <Frame state="here" onClose={onClose}>
      <div role="status">
        <h3>Both payments are here</h3>
        <p>{waitText(view.parts, confirmations)} There&apos;s nothing left to pay.</p>
      </div>
      {away && <AwayNote />}
    </Frame>
  );
}
