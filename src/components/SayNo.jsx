import { useId, useRef, useState } from 'react';
import { useStep } from '../hooks/useStep';
import { canSayNo, isDeclined, NO_REASONS, noRefusal } from '../utils/declined';
import { fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { isSealed } from '../utils/sealedHire';
import Choices from './Choices';
import { HireReaders } from './Readers';

/**
 * The seller says no to a hire that nobody has paid. `onAnswered` reads the hire again, whatever the answer was. This stays where it is meanwhile:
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
    if (!reason) { setAnswer({ text: 'Pick a reason first.' }); return; }
    busy.current = true;
    setAnswer({ busy: true, text: 'Telling Junction41…' });
    const words = note.trim();
    try {
      await fetchWithin(`/v1/jobs/${job.id}/decline`, { ...jsonBody({ reason, ...(words && { note: words }) }), ms: PRESS_LIMIT_MS, method: 'POST' });
      setAnswer({ isTaken: true, text: 'You said no to this hire. The buyer reads why.' });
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
              <input id={id} type="text" className="dataset-field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
              <HireReaders job={job} />
            </div>
          )}
          <p>The buyer reads your reason. The hire ends, and nobody owes anything. It counts against neither of you.</p>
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
