import { useCallback, useEffect, useRef, useState } from 'react';
import { owedBackFor, owedParts } from '../utils/moneyBack';
import { coins } from '../utils/packs';
import PayItBack from './PayItBack';

const LOOK_MS = 30_000;
const LISTED = <code>j41-dispatcher refunds list</code>;
const WHY = { paid_twice: 'They paid twice by mistake, so this is no fault of yours. If it was meant for something else, the two of you can say so in the chat.', address_revoked: 'They paid to an address of yours that no longer counted.' };

function OneBack({ leg, job, isRead, onDone }) {
  const isHeld = Boolean(leg.claimId); // a dispatcher has it in its list
  const refund = {
    jobId: job.id, legId: leg.legId, amount: leg.amount, currency: leg.currency, to: leg.buyerVerusId ?? leg.payAddress,
    paymentsSeen: [...(leg.paymentsSeen ?? []), ...(job.refundsSeen ?? [])], paymentAmbiguities: [...(leg.paymentAmbiguities ?? []), ...(job.paymentAmbiguities ?? [])],
  };
  return (
    <li>
      {leg.legId !== `hire:${job.id}` && <p><b>{`${coins(leg.amount, leg.currency)} back to the buyer.`}</b> {WHY[leg.why] ?? 'They paid it for something that didn\'t come about.'}</p>}
      {isHeld ? <p>Your dispatcher has this refund in its list and asks you there ({LISTED}). Send nothing by hand. If it doesn&apos;t run any more, look in your wallet first whether it has sent the refund already.</p>
        : <p>If you run a dispatcher, it asks you for this refund: approve it there ({LISTED}), and send nothing by hand. If you run none, send it from your wallet and name the transaction here. Junction41 also finds it by itself once it is confirmed.</p>}
      <PayItBack refund={refund} label={isHeld ? "My dispatcher doesn't run any more" : undefined} canSend={isRead} onDone={onDone} />
    </li>
  );
}

/** What the seller of this hire owes its buyer back, from the seller's own list. Nothing is offered to pay before Junction41 lists it, nor when the list was never read. */
export default function MoneyBack({ job, onUpdate }) {
  const [read, setRead] = useState({ state: 'reading', legs: [] });
  const isConfirmed = owedParts(job).every((part) => part.paymentConfirmed === true);
  const then = useRef();
  useEffect(() => { then.current = { onUpdate, isConfirmed }; });
  const turn = useRef(0);
  const jobId = job.id;
  const load = useCallback(() => {
    const mine = ++turn.current;
    owedBackFor(jobId).catch(() => null).then((legs) => {
      if (turn.current !== mine) return;
      setRead((before) => (legs ? { state: 'read', legs } : { state: 'failed', legs: before.legs }));
      if (legs?.length === 0 && then.current.isConfirmed) then.current.onUpdate?.(); // it was paid back meanwhile
    });
  }, [jobId]);
  useEffect(() => {
    load();
    const timer = setInterval(() => { if (globalThis.document?.visibilityState !== 'hidden') load(); }, LOOK_MS);
    return () => { turn.current += 1; clearInterval(timer); };
  }, [load]);
  return (
    <>
      {read.state === 'reading' && <p role="status">Reading how this refund stands…</p>}
      {read.state === 'failed' && <p role="alert">This page can&apos;t read how this refund stands, so don&apos;t send anything now. It looks again by itself. <button type="button" className="btn-secondary text-sm" onClick={load}>Look again</button></p>}
      {read.state === 'read' && read.legs.length === 0 && (
        <p role="status">{`${isConfirmed ? "This refund isn't on your list any more, so don't send anything." : "There is nothing to send yet: Junction41 waits until the buyer's payment is deep enough in the chain."} This page looks again by itself.`}</p>
      )}
      {read.legs.length > 0 && <ul className="pack-rows">{read.legs.map((leg) => <OneBack key={leg.legId} leg={leg} job={job} isRead={read.state === 'read'} onDone={() => { onUpdate?.(); load(); }} />)}</ul>}
    </>
  );
}
