import { useEffect, useRef, useState } from 'react';
import { usePausedRef } from '../context/PausedContext';
import { askHires } from '../hires/hireWorker.js';
import { passes } from '../hires/words.js';
import { useHireFailed } from './useHireFailed';

const AGAIN_MS = 10_000;
/** The words of a request come a moment before the request itself. */
const FOLLOWS_MS = 45_000;
const NOTHING = { toPay: [] };

/**
 * What comes after the order in a sealed hire that is open here (src/hires/steps.js): { toPay, problem, look }.
 *
 * It looks when `changed` changes, for a moment after that, and as long as something waits for somebody: no event says that the seller agreed, or that a
 * payment was counted. `isOpen` false: nothing is asked, and nothing of this is there.
 */
export function useSealedSteps(jobId, { isOpen, changed }) {
  const failed = useHireFailed();
  const paused = usePausedRef();
  const [state, setState] = useState(NOTHING); // { of, … }
  const [until, setUntil] = useState(0);
  const now = useRef(null); // the look that counts: what an older one brings is dropped

  async function look() {
    const mine = {};
    now.current = mine;
    try {
      const next = await askHires('steps', { jobId });
      if (now.current !== mine) return;
      setState({ of: jobId, ...next });
      for (const row of next.toPay) if (row.code) failed(row, jobId);
    } catch (problem) {
      if (now.current !== mine) return;
      setState((was) => ({ ...(passes(problem) && was.of === jobId ? was : NOTHING), of: jobId, problem }));
      failed(problem, jobId);
    }
  }

  useEffect(() => {
    if (!isOpen) return undefined;
    look();
    setUntil(Date.now() + FOLLOWS_MS);
    return () => { now.current = null; };
  }, [jobId, isOpen, changed]); // eslint-disable-line react-hooks/exhaustive-deps

  const is = isOpen && state.of === jobId ? state : NOTHING;
  const isWaiting = Boolean(is.problem) || is.toPay.length > 0;
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setInterval(() => { if (!paused.current && (isWaiting || Date.now() < until)) look(); }, AGAIN_MS);
    return () => clearInterval(timer);
  }, [jobId, isOpen, isWaiting, until, paused]); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...is, look };
}
