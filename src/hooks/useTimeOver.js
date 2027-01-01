import { useEffect, useState } from 'react';
import { parseDate } from '../utils/date';
import { timeIsOver } from '../utils/sealedHire';

const LONGEST_WAIT_MS = 2 ** 31 - 1; // a timer of a browser goes off at once for anything longer

/** Whether the time to complain about this hire is over, or that of a rented computer (utils/sealedHire.js timeIsOver). The page changes by itself when it ends. */
export function useTimeOver(job) {
  const [looks, setLooks] = useState(0);
  const isOver = timeIsOver(job);
  const end = job?.status === 'delivered' && !isOver ? parseDate(job.reviewWindowExpiresAt)?.getTime() : null;
  useEffect(() => {
    const left = end - Date.now();
    if (!(left > 0)) return undefined;
    const timer = setTimeout(() => setLooks((n) => n + 1), Math.min(left, LONGEST_WAIT_MS));
    return () => clearTimeout(timer);
  }, [end, looks]);
  return isOver;
}
