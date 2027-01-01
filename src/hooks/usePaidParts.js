import { useEffect, useRef, useState } from 'react';
import { usePausedRef } from '../context/PausedContext';
import { legKey, seenForLeg } from '../utils/legPay';

const API_BASE = import.meta.env.VITE_API_URL || '';
const LOOK_MS = 6000;
const either = (now, was) => ({ agent: now.agent ?? was.agent, fee: now.fee ?? was.fee });

/**
 * What became of the two parts of a payment that is open here, looked at every few seconds and when the tab comes to the front: { recorded, seen, left, unclear, isGone,
 * setRecorded, finish }, the first four { agent, fee }.
 * `seen` is { txid, confirmations, required } of a part that waits for its confirmations, or null. `left`: what is still to be paid, and only that has a code.
 * `unclear`: a payment for it fits another order as well, so it has no code either, and isn't paid.
 *
 * `job`: as the page has it. It reads it again when the chat says that a payment was seen, and then the code goes at once, before the next look here.
 * `leg`: what is paid, as for legKey, with { kind: 'hire' } for the hire itself. Without one nothing is looked at. `readRecorded(job)` gives { agent, fee, done, isGone } as Junction41 has it on record, or null.
 * `isGone`: what is paid here has ended, and nothing can be paid for it any more.
 */
export function usePaidParts({ job, jobId, leg, recorded: first, readRecorded, onDone }) {
  const key = leg ? legKey(jobId, leg) : null;
  const [is, setIs] = useState(() => ({ recorded: first, seen: seenForLeg(job, key), isGone: false }));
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
    let asked = 0;
    let shown = 0;
    const look = async () => {
      const mine = ++asked;
      const res = await fetch(`${API_BASE}/v1/jobs/${jobId}`, { credentials: 'include' });
      if (!res.ok) return;
      const now = (await res.json()).data;
      // After that, never before: a part that goes on record in between would be neither seen nor recorded, and its code would come back.
      const recorded = await readRecorded?.(now);
      if (isOver || mine < shown) return; // or the answer to a later look is there already, and a part paid since then would get its code back
      shown = mine;
      const seen = seenForLeg(now, key);
      setIs((was) => (recorded ? { recorded: { agent: Boolean(recorded.agent), fee: Boolean(recorded.fee) }, seen, isGone: Boolean(recorded.isGone) } : { ...was, seen: either(seen, was.seen) }));
      if (!recorded?.done || isDone.current) return;
      isDone.current = true;
      clearInterval(timer);
      onDone?.();
    };
    const again = () => look().catch(() => {}); // no answer: the next look asks again
    const timer = setInterval(() => { if (!paused.current) again(); }, LOOK_MS);
    const inFront = () => { if (!paused.current && !isDone.current && document.visibilityState !== 'hidden') again(); }; // a browser slows the timers of a hidden tab
    document.addEventListener('visibilitychange', inFront);
    again();
    return () => { isOver = true; clearInterval(timer); document.removeEventListener('visibilitychange', inFront); };
  }, [jobId, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const { recorded, seen, isGone } = is;
  return {
    recorded, seen, isGone, left: { agent: !recorded.agent && !seen.agent, fee: !recorded.fee && !seen.fee },
    unclear: { agent: !recorded.agent && Boolean(seen.agent?.isUnclear), fee: !recorded.fee && Boolean(seen.fee?.isUnclear) },
    setRecorded: (next) => setIs((was) => ({ ...was, recorded: next })),
    /** Says once that it is paid. */
    finish() { if (!isDone.current) { isDone.current = true; onDone?.(); } },
  };
}
