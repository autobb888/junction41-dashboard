import { useEffect, useState } from 'react';
import { useConfirmations } from '../../hooks/useConfirmations';
import { useInvoice } from '../../hooks/useInvoice';
import { useStep } from '../../hooks/useStep';
import { amountText } from '../../utils/currency';
import { leftText } from '../../utils/date';
import { saleView } from '../../utils/saleStage';
import { safeWalletDeeplink } from '../../utils/walletDeeplink';
import AwayNote from '../AwayNote';
import WalletRequest from '../WalletRequest';

const PAYMENT = { fee: 'of the platform fee', agent: 'to the seller' };
const HERE = { fee: 'The platform fee is here.', agent: 'The payment to the seller is here.' };

/** It comes into view again when `state` changes: a code takes more room than the line that stands for it until it is there. */
function Frame({ state, onClose, children }) {
  return (
    <section {...useStep(state)} className="dataset-step sale-pay" aria-label="Payment">
      {children}
      <button type="button" className="btn-secondary text-sm self-start" onClick={onClose}>Close</button>
    </section>
  );
}

/** Steps 1 and 2: the code of the part that comes next. `gone`: this part was here a moment ago. */
function PayPart({ job, view: { part, parts, state }, gone, away, onUpdate, onClose }) {
  const { invoice, refusal } = useInvoice({ jobId: job.id, part, stage: job.sale.stage, onRefused: onUpdate });
  const [, tick] = useState(0); // the time that is left goes down, also when there is no news of the order
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 10_000);
    return () => clearInterval(timer);
  }, []);

  const fee = part === 'fee';
  const other = fee ? 'agent' : 'fee';
  const coins = (amount) => `${amountText(amount)} ${job.currency}`;
  const deeplink = safeWalletDeeplink(invoice?.deeplink);
  const late = invoice?.late;
  const left = leftText(late ? late.completeBy : job.sale.payBy);
  return (<Frame state={invoice ? 'code' : refusal ? 'refused' : 'asking'} onClose={onClose}>
    <div role="status">
      <h3>{fee ? `1 of 2: the platform fee, ${coins(job.payment.feeAmount)}` : `2 of 2: the seller, ${coins(job.amount)}`}</h3>
      {parts[other] && <p>{HERE[other]}</p>}
      {state === 'failed' && <p className="sale-warning">Your first payment of it failed, so it is paid once more.</p>}
      {gone && state !== 'failed' && refusal?.kind !== 'news' && <p className="sale-warning">{`Junction41 doesn't see your payment ${PAYMENT[part]} any more. Look in your wallet first: if it's still there, don't pay again. Open “I have paid, but it isn't shown here” above.`}</p>}
    </div>
    {away && <AwayNote />}
    {late && <p className="sale-warning">{`${late.message}${left ? ` ${left} left.` : ''}`}</p>}
    {!late && left && state === 'sealed' && <p>{`You have ${left} left to pay both parts.`}</p>}
    {refusal && !(away && refusal.kind === 'trouble') && <p role={refusal.kind === 'final' ? 'alert' : 'status'} className="sale-warning">{refusal.text}</p>}
    {!invoice && !refusal && <p role="status">Getting the code…</p>}
    {invoice && !deeplink && <p role="alert">This code can&apos;t be shown. Reload the page.</p>}
    {deeplink && (<>
      <WalletRequest deeplink={deeplink} advice={false} size={240} />
      {!away && <p>Have you paid? Then wait, and don&apos;t pay again: Junction41 sees it after a minute or so, and this page goes on by itself.</p>}
      <p>{`The code asks for ${coins(invoice.amount)}, to `}<code>{invoice.address}</code>. Pay with the wallet that approved this order, and only once.</p>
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
  const { step, part, parts } = view;
  const confirmations = useConfirmations(job);
  // What was here while this was open. A part that goes away may still be on its way, and nobody should pay it twice.
  const [had, setHad] = useState({ fee: false, agent: false });
  if (parts.fee && !had.fee) setHad({ ...had, fee: true });
  else if (parts.agent && !had.agent) setHad({ ...had, agent: true });
  if (step !== 3) return <PayPart job={job} view={view} gone={had[part]} away={away} onUpdate={onUpdate} onClose={onClose} />;
  return (
    <Frame state="here" onClose={onClose}>
      <div role="status">
        <h3>Both payments are here</h3>
        <p>{waitText(parts, confirmations)} There&apos;s nothing left to pay.</p>
      </div>
      {away && <AwayNote />}
    </Frame>
  );
}
