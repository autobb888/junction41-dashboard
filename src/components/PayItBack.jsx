import { useEffect, useId, useRef, useState } from 'react';
import { NATIVE_CURRENCY } from '../utils/currency';
import { isTxid, onItsWay, unclearFor } from '../utils/legPay';
import { keepNamed, namedFor, nameRefund } from '../utils/moneyBack';
import { coins } from '../utils/packs';
import CopyButton from './CopyButton';
import RefundOnItsWay from './RefundOnItsWay';
import RefundPayPanel from './RefundPayPanel';
import UnclearRefunds from './UnclearRefunds';
import WarningBadge from './WarningBadge';

const ASK_AGAIN_MS = 30_000;

/** The transaction that was named, until it counts. It stands in place of the address and the field, so that nobody pays twice. */
function Named({ legId, txid, onDone, onRefused, onOther }) {
  const [waits, setWaits] = useState('Asking Junction41…');
  const then = useRef();
  useEffect(() => { then.current = { onDone, onRefused }; });
  useEffect(() => {
    let isBusy = false;
    let stopped = false;
    async function ask() {
      if (isBusy) return;
      isBusy = true;
      const answer = await nameRefund(legId, txid);
      isBusy = false;
      if (answer.waits) {
        if (!stopped) setWaits(answer.waits);
        return;
      }
      clearInterval(timer);
      keepNamed(legId, null);
      if (stopped) return;
      if (answer.isDone) { setWaits(null); then.current.onDone(); } else then.current.onRefused(answer.refused);
    }
    const timer = setInterval(ask, ASK_AGAIN_MS);
    ask();
    return () => { stopped = true; clearInterval(timer); };
  }, [legId, txid]);
  return (
    <>
      <div className="refund-way" role="status">
        <p>{waits ? `You named this transaction for the refund. ${waits} Don't pay again. This page asks again by itself while it is open.` : 'Junction41 has your payment on record.'}</p>
        <p className="dataset-id">{txid}</p>
      </div>
      {waits && <button type="button" className="btn-secondary" onClick={onOther}>Name another one</button>}
    </>
  );
}

/** A payment that came for nothing: Junction41 has no code for it, so it goes back by hand. */
function ByHand({ refund, canSend, onDone }) {
  const { legId } = refund;
  const id = useId();
  const [txid, setTxid] = useState(() => namedFor(legId) ?? '');
  const [isNamed, setIsNamed] = useState(txid !== '');
  const [says, setSays] = useState(null);
  function name() {
    const sent = txid.trim().toLowerCase();
    if (!isTxid(sent)) { setSays('A transaction has 64 letters and digits.'); return; }
    keepNamed(legId, sent);
    setTxid(sent);
    setSays(null);
    setIsNamed(true);
  }
  if (isNamed) {
    return (
      <Named
        legId={legId} txid={txid} onDone={onDone}
        onRefused={(why) => { setSays(why); setIsNamed(false); }} onOther={() => { keepNamed(legId, null); setIsNamed(false); }}
      />
    );
  }
  return (
    <div className="my-warning-pay">
      <UnclearRefunds list={refund.paymentAmbiguities} leg={`srefund:${legId}`} />
      <p>Have you sent it already? Then don&apos;t pay again: name that transaction below.</p>
      {canSend && (
        <>
          <p>{`Send ${coins(refund.amount, refund.currency ?? NATIVE_CURRENCY)} to`} <code>{refund.to}</code><WarningBadge account={refund.to} name={refund.to} /> <CopyButton text={refund.to} /></p>
          <p>Send it from your VerusID or from one of its own addresses. A payment from anywhere else doesn&apos;t count.</p>
        </>
      )}
      <label htmlFor={id}>Transaction of the payment</label>
      <input id={id} type="text" className="dataset-field font-mono" value={txid} placeholder="64 letters and digits" onChange={(e) => { setTxid(e.target.value); setSays(null); }} />
      <button type="button" className="btn-secondary" onClick={name}>Name the transaction</button>
      {says && <p role="alert" className="dataset-problem">{says}</p>}
    </div>
  );
}

/**
 * How one refund goes back to its buyer, for the seller and for the owner of a sovagent that a host runs. What was sent already, or may have been, is said first.
 * `canSend`: false while nobody knows whether it was paid meanwhile: then no address is shown, and what was typed stays.
 * `refund`: { jobId, legId, amount, currency?, to, paymentsSeen?, paymentAmbiguities? }. With a legId it is a payment that came for nothing, without one a refund that has a code.
 */
export default function PayItBack({ refund, onDone, label = 'Pay it back', canSend = true }) {
  const { jobId, legId, to, paymentsSeen, paymentAmbiguities } = refund;
  const leg = legId ? `srefund:${legId}` : `refund:${jobId}`;
  const seen = onItsWay(paymentsSeen, leg);
  const [isPressed, setIsPressed] = useState(() => Boolean(legId && namedFor(legId)));
  const isOpen = isPressed || unclearFor(paymentAmbiguities, leg).length > 0; // to be read before they pay again
  if (seen) return <RefundOnItsWay seen={seen} />;
  if (!to) return <p>The buyer hasn&apos;t said yet where to.</p>;
  if (!isOpen && !canSend) return null;
  if (!isOpen) return <button type="button" className="btn-primary" onClick={() => setIsPressed(true)}>{label}</button>;
  if (legId) return <ByHand refund={refund} canSend={canSend} onDone={onDone} />;
  return <RefundPayPanel job={{ id: jobId, currency: NATIVE_CURRENCY, buyerVerusId: to, paymentAmbiguities }} owed={refund.amount} onRecorded={onDone} />;
}
