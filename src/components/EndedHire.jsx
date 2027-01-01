import { useId, useRef, useState } from 'react';
import { isDeclined } from '../utils/declined';
import { fetchBody, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { isTxid } from '../utils/legPay';
import { owedParts } from '../utils/moneyBack';
import { endedUnpaid, takesLatePayment } from '../utils/paymentState';
import { payeeUnnamedOf, sellerText, upperFirst } from '../utils/payee';
import { shown } from '../utils/visibleText';
import MoneyBack from './MoneyBack';
import PriceBack from './PriceBack';

const NO_TXID = 'That is no transaction number. It has 64 characters, 0 to 9 and a to f. Your wallet shows it with the payment.';

/** Why a report was refused, in plain words. */
function refusal({ code, status, says }, job) {
  switch (code) {
    case 'TX_NOT_FOUND': return "Junction41 can't find this payment yet. If you have just sent it, report it again in a minute. If it stays like this, check the number.";
    case 'SENDER_MISMATCH': return "This payment wasn't sent by the identity that made this hire, so it doesn't count for it.";
    case 'TX_PREDATES_JOB': return "This payment is older than this hire, so it can't be for it.";
    case 'TXID_ALREADY_USED': return 'This payment is on record for something else already, and a payment counts only once.';
    case 'INVALID_PAYMENT': return `This payment doesn't pay ${payeeUnnamedOf(job)} for this hire. If it paid only Junction41's fee, contact support to get it back.`;
    case 'INSUFFICIENT_PAYMENT': return `This payment is less than the price of ${job.amount} ${job.currency}, so it isn't put on record. Ask ${payeeUnnamedOf(job)} to send the money back.`;
    case 'JOB_NOT_PAYABLE':
    case 'PAYMENT_ALREADY_RECORDED': return 'Junction41 takes no payment for this hire any more. It may have one on record already.';
    default:
  }
  if (status === 429) return 'That was too many times in a row. Wait a minute, then report it again.';
  if (code === 'TX_VERIFICATION_FAILED' || !(status < 500) || !says) return "Junction41 couldn't check this payment just now. Report it again in a minute.";
  return says;
}

/** One payment for both parts goes to /payment-combined, one to the sovagent alone to /payment. The buyer doesn't have to know which. */
async function report(job, txid) {
  const options = { ...jsonBody({ txid }), ms: PRESS_LIMIT_MS };
  if (!job.payment?.platformFeeTxid) {
    try {
      return await fetchBody(`/v1/jobs/${job.id}/payment-combined`, { ...options, method: 'POST' });
    } catch (err) {
      // It has no output for the fee, or one that is too small; or a fee came in meanwhile.
      if (!['INVALID_PAYMENT', 'INSUFFICIENT_FEE', 'JOB_CANCELLED'].includes(err.code)) throw err;
    }
  }
  return fetchBody(`/v1/jobs/${job.id}/payment`, { ...options, method: 'POST' });
}

function ReportLate({ job, onTaken, onUpdate }) {
  const [txid, setTxid] = useState('');
  const [answer, setAnswer] = useState(null); // { text }, with `busy` until there is one
  const busy = useRef(false);
  const id = useId();

  async function send(event) {
    event.preventDefault();
    if (busy.current) return;
    const sent = txid.trim().toLowerCase();
    if (!isTxid(sent)) { setAnswer({ text: NO_TXID }); return; }
    busy.current = true;
    setAnswer({ busy: true, text: 'Asking Junction41…' });
    try {
      const { data } = await report(job, sent);
      onTaken(data?.payment ?? null);
      onUpdate?.();
    } catch (err) {
      setAnswer({ text: refusal(err, job) });
      if (['JOB_NOT_PAYABLE', 'PAYMENT_ALREADY_RECORDED'].includes(err.code)) onUpdate?.();
    } finally {
      busy.current = false;
    }
  }

  return (
    <form onSubmit={send}>
      <p>{`Report the payment here, so that it is owed back to you by ${payeeUnnamedOf(job)}.`}</p>
      <label htmlFor={id}>Transaction number</label>
      <input id={id} className="dataset-field" value={txid} onChange={(e) => setTxid(e.target.value)} placeholder="From your wallet" autoComplete="off" autoCapitalize="off" spellCheck={false} />
      <button type="submit" className="btn-secondary text-sm" aria-disabled={answer?.busy || undefined}>Report the payment</button>
      {answer && <p role={answer.busy ? 'status' : 'alert'}>{answer.text}</p>}
    </form>
  );
}

/** What the seller wrote with their no. `intro` says whose words they are. */
const Note = ({ intro, note }) => note && <div><p>{intro}</p><blockquote>{shown(note)}</blockquote></div>;
/** Why the seller said no, for one of the two. `declined`: as the hire has it. */
export const WhyDeclined = ({ declined, buyer }) => (
  <>
    <p>{buyer ? declined.message : `The buyer reads: ${declined.message}`}</p>
    <Note intro={buyer ? 'The seller wrote:' : 'You wrote:'} note={declined.note} />
  </>
);

/** What a buyer with a payment on record reads before how it comes back. The payment of a declined hire may have been there before the no, or have come after it. */
function whyBack(job, payment, unpaid) {
  if (unpaid) return 'It came too late for this hire. ';
  if (!isDeclined(job) || payment.sellerRefund?.status !== 'owed') return '';
  const hours = job.terms?.refundHours;
  return `The seller said no to this hire, so ${job.runBy ? `${payeeUnnamedOf(job)} owes` : 'they owe'} you the whole price back${hours ? `, within ${hours} hours once your payment is confirmed` : ''}. `;
}

function ForBuyer({ job, unpaid, onUpdate }) {
  const [taken, setTaken] = useState(null); // the payment of a report that Junction41 took, until the hire is read again
  const payment = job.payment?.txid ? job.payment : taken ?? job.payment;
  const back = payment?.sellerRefund?.message ?? payment?.platformFeeReturnNote;
  const form = <ReportLate job={job} onTaken={setTaken} onUpdate={onUpdate} />;
  const declined = isDeclined(job) ? job.declined : null;
  const hasFeeBack = (payment?.paidTwice ?? []).some((p) => p.part === 'fee'); // it came, and stands with what goes back (utils/legPay.js strandedNotices)
  return (
    <>
      {declined && <WhyDeclined declined={declined} buyer />}
      {declined && !payment?.txid && <p>Don&apos;t pay for it any more, also not with a code that you still have.</p>}
      {unpaid && <p>{`${upperFirst(sellerText(job))} accepted this hire, but no confirmed payment for it came in time. So it has ended. Don't pay for it any more, also not with a code that you still have.`}</p>}
      {(back || payment?.txid) && <p role="status">{`${payment.txid ? `Junction41 has your payment on record. ${whyBack(job, payment, unpaid)}` : ''}${back ?? ''}`.trim()}</p>}
      {payment?.txid && !payment.platformFeeTxid && !hasFeeBack && <p>Did you also pay Junction41&apos;s fee, in a payment of its own? Contact support to get it back.</p>}
      {!payment?.txid && takesLatePayment(job) && (unpaid
        ? <section className="late-payment"><h3>Did you pay for it?</h3>{form}</section>
        : <details className="late-payment"><summary>I have paid for this hire</summary>{form}</details>)}
      {unpaid && !payment?.txid && !takesLatePayment(job) && <p>If you did pay for it, contact support: a payment for a hire this old can&apos;t be reported here.</p>}
    </>
  );
}

function whyEnded(job, unpaid) {
  if (isDeclined(job)) return 'You said no to this hire.';
  if (unpaid) return "You accepted this hire, but the buyer didn't pay for it in time. So it has ended.";
  return job.payment?.sellerRefund ? 'This hire was cancelled.' : null;
}

/** What goes back is for the seller to send, with their dispatcher or by hand. Of a sovagent that a host runs it is its owner's. */
function ForSeller({ job, unpaid, onUpdate }) {
  const why = whyEnded(job, unpaid);
  const refund = job.payment?.sellerRefund;
  const then = refund?.status === 'refunded' ? `${job.runBy ? `${upperFirst(payeeUnnamedOf(job))} has` : 'You have'} returned the payment that came for it.`
    : why && !job.payment?.txid ? 'There is nothing left for you to do.' : null;
  return (
    <>
      {refund?.status === 'owed' ? <p>{why} The buyer&apos;s payment for it is on record, and <PriceBack job={job} /></p>
        : (why || then) && <p>{[why, then].filter(Boolean).join(' ')}</p>}
      {!job.runBy && owedParts(job).length > 0 && <MoneyBack job={job} onUpdate={onUpdate} />}
      {isDeclined(job) && <WhyDeclined declined={job.declined} />}
    </>
  );
}

/** A hire that Junction41 calls `cancelled`, also one that the seller declined: why it ended, how money that came for it goes back, and where the buyer reports a payment that came too late. */
export default function EndedHire({ job, buyer, onUpdate, className = '' }) {
  const unpaid = endedUnpaid(job);
  if (!buyer && !whyEnded(job, unpaid) && owedParts(job).length === 0) return null;
  return (
    <div className={`ended-hire ${className}`}>
      {buyer ? <ForBuyer job={job} unpaid={unpaid} onUpdate={onUpdate} /> : <ForSeller job={job} unpaid={unpaid} onUpdate={onUpdate} />}
    </div>
  );
}
