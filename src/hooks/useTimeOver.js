import { useEffect, useState } from 'react';
import { parseDate } from '../utils/date';
import { payByOf, payTimeIsOver } from '../utils/payBy';
import { timeIsOver } from '../utils/sealedHire';

const LONGEST_WAIT_MS = 2 ** 31 - 1; // a timer of a browser goes off at once for anything longer

/** The page is drawn again when this time comes. */
function useDrawnAt(time) {
  const [looks, setLooks] = useState(0);
  const end = parseDate(time)?.getTime();
  useEffect(() => {
    const left = end - Date.now();
    if (!(left > 0)) return undefined;
    const timer = setTimeout(() => setLooks((n) => n + 1), Math.min(left, LONGEST_WAIT_MS));
    return () => clearTimeout(timer);
  }, [end, looks]);
}

/** Whether the time to complain about this hire is over, or that of a rented computer (utils/sealedHire.js timeIsOver). The page changes by itself when it ends. */
export function useTimeOver(job) {
  const isOver = timeIsOver(job);
  useDrawnAt(job?.status === 'delivered' && !isOver ? job.reviewWindowExpiresAt : null);
  return isOver;
}

/** Whether the time to pay this hire is over (utils/payBy.js), in the same way. */
export function usePayTimeOver(job) {
  useDrawnAt(payByOf(job));
  return payTimeIsOver(job);
}
