import { useId, useState } from 'react';
import { amountText } from '../../utils/currency';
import { fetchBody, jsonBody, PRESS_LIMIT_MS } from '../../utils/fetchWithin';
import { isTxid } from '../../utils/legPay';
import { troubleText } from '../../utils/saleKey';

const NO_TXID = 'That is no transaction id. It has 64 characters, 0 to 9 and a to f. Your wallet shows it with the payment.';

/**
 * The way to tell Junction41 of a payment that it didn't find by itself, where its sentences send people to. It takes one at
 * every time, also after the order has ended: then it is what has to come back. `parts`: what is here already. Not `shown`,
 * only an answer that came is still here.
 */
export default function ReportPayment({ job, parts, shown, onUpdate }) {
  const [chosen, setChosen] = useState(null);
  const [txid, setTxid] = useState('');
  const [answer, setAnswer] = useState(null); // { text }, with `busy` until there is one, or `refused`
  const id = useId();
  const part = chosen ?? (parts.fee ? 'agent' : 'fee');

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
      setAnswer({ refused: true, text: status < 500 && says ? says : `${troubleText(code)} Send it again: a payment counts only once.` });
    }
  }

  const choice = (name, text, amount) => (
    <div>
      <input type="radio" id={`${id}-${name}`} name={id} checked={part === name} onChange={() => setChosen(name)} />
      <label htmlFor={`${id}-${name}`}>{`${text}, ${amountText(amount)} ${job.currency}`}</label>
    </div>
  );
  const said = answer && <p role={answer.refused ? 'alert' : 'status'}>{answer.text}</p>;
  if (!shown) return said;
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
        <input id={`${id}-txid`} className="dataset-field" value={txid} onChange={(e) => setTxid(e.target.value)} placeholder="Its id, from your wallet" autoComplete="off" autoCapitalize="off" spellCheck={false} />
        <button type="submit" className="btn-secondary text-sm" aria-disabled={answer?.busy || undefined}>Send</button>
        {said}
      </form>
    </details>
  );
}
