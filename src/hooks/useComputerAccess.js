import { useEffect, useRef, useState } from 'react';
import { NOT_FRESH } from '../utils/away';
import { useHireFailed } from './useHireFailed';

const AGAIN_MS = 10_000;
const LOOKING = { is: 'looking' };
/** No way there now, and none for so long that the seller's program must be away: both end by themselves once it is back. */
const NO_WAY = ['COMPUTE_EDGE_NOT_OPEN', 'COMPUTE_EDGE_SELLER_AWAY'];

/**
 * The way into a rented computer, out of the seller's sealed messages (src/hires/access.js). `hire`: what useSealedHire gives of one that is open.
 * Gives { is: 'looking' | 'none' | 'there' | 'failed', …, problem, isAway, isDisputed, again }: a problem takes an older way in from the page.
 *
 * It looks when the seller sent something new, and while Junction41 has no way to the computer yet every 10 seconds, as long as somebody looks at the page. In a dispute
 * Junction41 opens none, so it doesn't ask again by itself.
 */
export function useComputerAccess(job, hire) {
  const failed = useHireFailed();
  const [state, setState] = useState(LOOKING);
  const turn = useRef(0);
  const sent = hire.items.findLast(({ isAccess }) => isAccess)?.no ?? null;
  const { access } = hire;
  const isTaken = hire.seller === 'taken'; // the page can hear that it is paid before this hire is read anew

  function look(isPressed) {
    const mine = ++turn.current;
    access(isPressed).catch((problem) => ({ is: 'failed', problem })).then((next) => {
      if (turn.current !== mine) return;
      setState(next);
      if (next.problem) failed(next.problem, `${job.id} access`);
    });
  }
  useEffect(() => {
    if (!isTaken) return undefined;
    look(false);
    return () => { turn.current += 1; };
  }, [job.id, sent, isTaken]); // eslint-disable-line react-hooks/exhaustive-deps

  const code = state.problem?.code;
  const hasNoWay = NO_WAY.includes(code);
  const isDisputed = hasNoWay && !['in_progress', 'delivered'].includes(job.status);
  const isWaiting = hasNoWay && !isDisputed;
  useEffect(() => {
    if (!isWaiting) return undefined;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') look(false); }, AGAIN_MS);
    return () => clearInterval(timer);
  }, [isWaiting]); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...state, isDisputed, isAway: code === NOT_FRESH, again: () => look(true) };
}
