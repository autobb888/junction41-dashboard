import { useState } from 'react';
import { formatDate } from '../utils/date';
import { fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { settling } from '../utils/settling';

/** The buyer's word that a hire is settled between the two. `dispute`: as the server has it, or null. */
export default function SettleHire({ job, dispute = null, me, onSettled }) {
  const [step, setStep] = useState({ is: 'idle' });
  const settledAt = step.settledAt ?? job.settledAt;
  const is = settling({ ...job, settledAt }, me, dispute);
  if (is === 'said') return <p className="settle-hire">{`You said on ${formatDate(settledAt)} that this is settled between you and the seller.`}</p>;
  if (!is) return null;

  async function settle() {
    if (step.is === 'sending') return;
    setStep({ is: 'sending' });
    try {
      const said = await fetchWithin(`/v1/jobs/${encodeURIComponent(job.id)}/settled`, { method: 'POST', ms: PRESS_LIMIT_MS });
      setStep({ is: 'idle', settledAt: said.settledAt });
      onSettled?.();
    } catch (err) {
      setStep({ is: 'asked', says: err.says ?? "There was no answer from Junction41. Try again: said twice, it counts once." });
    }
  }
  return (
    <section className="settle-hire" aria-label="It is settled">
      <p>Have you and the seller sorted this out? Then say so: every warning about this hire goes for good. It changes no payment and no dispute, and you can&apos;t take it back.</p>
      {step.is === 'idle' ? <button type="button" className="btn-secondary" onClick={() => setStep({ is: 'asked' })}>It is settled</button> : (
        <div className="dataset-check">
          <button type="button" className="btn-primary" aria-disabled={step.is === 'sending'} onClick={settle}>Yes, it is settled</button>
          <button type="button" className="btn-secondary" onClick={() => setStep({ is: 'idle' })}>Not yet</button>
        </div>
      )}
      {step.says && <p role="alert" className="dataset-problem">{step.says}</p>}
    </section>
  );
}
