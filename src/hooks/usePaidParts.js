import { useEffect, useRef, useState } from 'react';
import { usePausedRef } from '../context/PausedContext';
import { legKey, seenForLeg } from '../utils/legPay';

const API_BASE = import.meta.env.VITE_API_URL || '';
const LOOK_MS = 6000;
const either = (now, was) => ({ agent: now.agent ?? was.agent, fee: now.fee ?? was.fee });

/**
 * What became of the two parts of a payment that is open here, looked at every few seconds: { recorded, seen, left, setRecorded }, each { agent, fee }.
 * `seen` is { txid, confirmations, required } of a part that waits for its confirmations, or null. `left`: what is still to be paid, and only that has a code.
 *
 * `job`: as the page has it. It reads it again when the chat says that a payment was seen, and then the code goes at once, before the next look here.
 * `leg`: what is paid, as for legKey, with { kind: 'hire' } for the hire itself. Without one nothing is looked at. `readRecorded(job)` gives { agent, fee, done } as Junction41 has it on record, or null.
 */
export function usePaidParts({ job, jobId, leg, recorded: first, readRecorded, onDone }) {
  const key = leg ? legKey(jobId, leg) : null;
  const [is, setIs] = useState(() => ({ recorded: first, seen: seenForLeg(job, key) }));
  const isDone = useRef(false);
  const paused = usePausedRef();

  const { paymentsSeen: news, paymentAmbiguities: unclear } = job ?? {}; // of the last reading of the hire, whatever is made of that on the way here
  useEffect(() => {
    const now = seenForLeg({ paymentsSeen: news, paymentAmbiguities: unclear }, key);
    if (now.agent || now.fee) setIs((was) => ({ ...was, seen: either(now, was.seen) }));
  }, [news, unclear, key]);

  useEffect(() => {
    if (!key) return undefined;
    let isOver = false;
    const look = async ({ whole }) => {
      const res = await fetch(`${API_BASE}/v1/jobs/${jobId}`, { credentials: 'include' });
      if (!res.ok) return;
      const now = (await res.json()).data;
      // After that, never before: a part that goes on record in between would be neither seen nor recorded, and its code would come back.
      const recorded = whole ? await readRecorded?.(now) : null;
      if (isOver) return;
      const seen = seenForLeg(now, key);
      setIs((was) => (recorded ? { recorded: { agent: Boolean(recorded.agent), fee: Boolean(recorded.fee) }, seen } : { ...was, seen: either(seen, was.seen) }));
      if (!recorded?.done || isDone.current) return;
      isDone.current = true;
      clearInterval(timer);
      onDone?.();
    };
    const again = (how) => look(how).catch(() => {}); // no answer: the next look asks again
    const timer = setInterval(() => { if (!paused.current) again({ whole: true }); }, LOOK_MS);
    again({ whole: false });
    return () => { isOver = true; clearInterval(timer); };
  }, [jobId, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const { recorded, seen } = is;
  return {
    recorded, seen, left: { agent: !recorded.agent && !seen.agent, fee: !recorded.fee && !seen.fee },
    setRecorded: (next) => setIs((was) => ({ ...was, recorded: next })),
    /** Says once that it is paid. */
    finish() { if (!isDone.current) { isDone.current = true; onDone?.(); } },
  };
}
