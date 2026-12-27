import { useId, useRef, useState } from 'react';
import { useStep } from '../hooks/useStep';
import { afterNo, canSayNo, isDeclined, NO_REASONS, noRefusal, noteProblem } from '../utils/declined';
import { fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { isSealed } from '../utils/sealedHire';
import Choices from './Choices';
import PriceBack from './PriceBack';
import { HireReaders } from './Readers';

/** What the no does, to be read before it is said. */
function WhatItDoes({ job }) {
  const back = afterNo(job);
  const owes = back ? '' : job.status === 'requested' ? 'Nobody owes anything, unless the buyer has paid for it already: then the whole price goes back to them. ' : 'Nobody owes anything. ';
  return (
    <>
      {back === 'price' && <p className="say-no-price">The buyer has paid for this hire. If you say no, <PriceBack job={job} />{job.runBy ? '' : ' If you run a dispatcher, it asks you for the refund then. If you run none, the page of this hire shows you how to send it.'} If the refund is late, buyers see a warning.</p>}
      {back === 'fee' && <p>The buyer has paid Junction41&apos;s fee for this hire, and gets it back from Junction41. You owe nothing, unless they have paid the price too: then it goes back to them.</p>}
      <p>{`The buyer reads your reason, and the hire ends. ${owes}The no counts against neither of you.`}</p>
    </>
  );
}

/**
 * The seller says no to a hire that they haven't taken, or that nobody has paid. `onAnswered` reads the hire again, whatever the answer was. This stays where it is meanwhile:
 * why a no wasn't taken is to be read also when the hire has gone on and takes none any more.
 */
export default function SayNo({ job, onAnswered }) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [answer, setAnswer] = useState(null); // { text }, with `busy` until there is one, and `isTaken` when it was
  const busy = useRef(false);
  const place = useStep(isOpen || null);
  const can = canSayNo(job) && !answer?.isTaken;
  if (isDeclined(job) || (!can && !answer)) return null; // declined: EndedHire says it

  async function send(event) {
    event.preventDefault();
    if (busy.current) return;
    const words = note.trim();
    const problem = reason ? noteProblem(words) : 'Pick a reason first.';
    if (problem) { setAnswer({ text: problem }); return; }
    busy.current = true;
    setAnswer({ busy: true, text: 'Telling Junction41…' });
    try {
      await fetchWithin(`/v1/jobs/${job.id}/decline`, { ...jsonBody({ reason, ...(words && { note: words }) }), ms: PRESS_LIMIT_MS, method: 'POST' });
      setAnswer({ isTaken: true, text: `You said no to this hire. The buyer reads why${afterNo(job) === 'price' ? ', and the price goes back to them' : ''}.` });
    } catch (err) {
      setAnswer({ text: noRefusal(err, job) });
    } finally {
      busy.current = false;
      onAnswered?.();
    }
  }

  return (
    <div {...place} className="say-no" data-open={(can && isOpen) || Boolean(answer) || undefined}>
      {can && !isOpen && <button type="button" className="btn-danger text-sm" onClick={() => setIsOpen(true)}>Say no</button>}
      {can && isOpen && (
        <form onSubmit={send}>
          <Choices legend="Why do you say no?" words={NO_REASONS} value={reason} onChange={(picked) => { setReason(picked); setAnswer(null); }} />
          {isSealed(job) ? <p>This hire is sealed, so there is no place for a note here: Junction41 could read it.</p> : (
            <div>
              <label htmlFor={id}>Your note to the buyer (optional)</label>
              <input id={id} type="text" className="dataset-field" maxLength={200} value={note} onChange={(e) => { setNote(e.target.value); setAnswer(null); }} />
              <HireReaders job={job} />
            </div>
          )}
          <WhatItDoes job={job} />
          <div className="flex gap-2 flex-wrap">
            <button type="submit" className="btn-danger text-sm" aria-disabled={answer?.busy || undefined}>Say no to this hire</button>
            <button type="button" className="btn-secondary text-sm" aria-disabled={answer?.busy || undefined} onClick={() => { if (!busy.current) { setIsOpen(false); setAnswer(null); } }}>Back</button>
          </div>
        </form>
      )}
      {answer && <p role={answer.busy || answer.isTaken ? 'status' : 'alert'}>{answer.text}</p>}
    </div>
  );
}
