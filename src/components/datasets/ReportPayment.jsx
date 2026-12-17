import { useId, useState } from 'react';
import { setPaymentMark } from '../../hooks/usePaymentMark';
import { amountText } from '../../utils/currency';
import { fetchBody, jsonBody, PRESS_LIMIT_MS } from '../../utils/fetchWithin';
import { isTxid } from '../../utils/legPay';
import { troubleText } from '../../utils/saleKey';

const NO_TXID = 'That is no transaction id. It has 64 characters, 0 to 9 and a to f. Your wallet shows it with the payment.';
const COUNTED = 'This payment has counted for another order, and a payment counts only once.';

/**
 * The buyer's way to tell Junction41 of a payment that it didn't find by itself, where its sentences send people to. It takes
 * one at every stage: a part that was paid twice, or a payment that came after the end, is what has to come back.
 */
export default function ReportPayment({ job, view: { parts, canPay }, onUpdate }) {
  const [chosen, setChosen] = useState(null);
  const [txid, setTxid] = useState('');
  const [answer, setAnswer] = useState(null); // { text }, with `busy` until there is one, or `refused`
  const id = useId();
  const part = chosen ?? (parts.fee ? 'agent' : 'fee');

  // An answer is about the order as it was, so it goes when the order goes on. That a part is here now is no news after a good one.
  const stage = `${job.status} ${job.sale?.stage}`;
  const here = `${Boolean(parts.fee)} ${Boolean(parts.agent)}`;
  const [was, setWas] = useState({ stage, here });
  if (was.stage !== stage || was.here !== here) {
    setWas({ stage, here });
    if (!answer?.busy && (was.stage !== stage || answer?.refused)) setAnswer(null);
  }

  async function send(event) {
    event.preventDefault();
    if (answer?.busy) return;
    const sent = txid.trim().toLowerCase();
    if (!isTxid(sent)) { setAnswer({ refused: true, text: NO_TXID }); return; }
    setAnswer({ busy: true, text: 'Asking Junction41…' });
    const options = { ...jsonBody({ txid: sent }), ms: PRESS_LIMIT_MS };
    try {
      const { meta } = await (part === 'fee'
        ? fetchBody(`/v1/jobs/${job.id}/platform-fee`, { ...options, method: 'POST' })
        : fetchBody(`/v1/jobs/${job.id}/payment`, { ...options, method: 'POST' }));
      setAnswer({ text: [meta?.message, meta?.verificationNote].filter(Boolean).join(' ') || 'Junction41 has your payment.' });
      setTxid('');
      setChosen(null);
      onUpdate();
    } catch ({ code, status, says }) {
      if (code === 'TXID_ALREADY_USED') {
        // So nothing of this part was here, or is on its way: the payment panel has nothing to warn of.
        for (const mark of ['had', 'went']) setPaymentMark(mark, job.id, part, false);
        setAnswer({ refused: true, text: canPay && !parts[part] ? `${COUNTED} This order still needs one of its own.` : COUNTED });
        return;
      }
      setAnswer({ refused: true, text: status < 500 && says ? says : `${troubleText(code)} Send it again: a payment counts only once.` });
    }
  }

  const choice = (name, text, amount) => (
    <div>
      <input type="radio" id={`${id}-${name}`} name={id} checked={part === name} onChange={() => setChosen(name)} />
      <label htmlFor={`${id}-${name}`}>{`${text}, ${amountText(amount)} ${job.currency}`}</label>
    </div>
  );
  return (
    <details className="sale-order sale-report">
      <summary>I have paid, but it isn&apos;t shown here</summary>
      <form onSubmit={send}>
        <fieldset>
          <legend>What did you pay?</legend>
          {choice('fee', 'The platform fee', job.payment.feeAmount)}
          {choice('agent', 'The seller', job.amount)}
        </fieldset>
        <label htmlFor={`${id}-txid`}>Transaction</label>
        <input id={`${id}-txid`} className="dataset-field" value={txid} onChange={(e) => { setTxid(e.target.value); setChosen(part); }} placeholder="Its id, from your wallet" autoComplete="off" autoCapitalize="off" spellCheck={false} />
        <button type="submit" className="btn-secondary text-sm" aria-disabled={answer?.busy || undefined}>Send</button>
        {answer && <p role={answer.refused ? 'alert' : 'status'}>{answer.text}</p>}
      </form>
    </details>
  );
}
