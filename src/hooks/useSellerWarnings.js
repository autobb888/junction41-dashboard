import { useEffect, useState } from 'react';
import { fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { askWarning } from './useWarning';

const MAX_AGE_MS = 60_000;
const kept = new Map(); // seller → { at, answer }: a page of a hire has several places that say it

function ask(seller) {
  const before = kept.get(seller);
  if (before && Date.now() - before.at < MAX_AGE_MS) return before.answer;
  const mine = { at: Date.now() };
  mine.answer = fetchWithin(`/v1/agents/${encodeURIComponent(seller)}`, { ms: PRESS_LIMIT_MS })
    .then((found) => (found?.id === seller && found.warning !== undefined ? { state: 'ready', warning: found.warning } : { state: 'failed' }))
    .catch((err) => (err.status === 404 ? askWarning(seller) : { state: 'failed' })) // no seller now, but an account can have a warning all the same
    .then((answer) => { if (answer.state === 'failed' && kept.get(seller) === mine) kept.delete(seller); return answer; });
  kept.set(seller, mine);
  return mine.answer;
}

/** The warnings about a seller, for a place that has no listing with them. { state: 'reading' | 'ready' | 'failed', warning }. */
export function useSellerWarnings(seller) {
  const [read, setRead] = useState({});
  useEffect(() => {
    if (!seller) return undefined;
    let stopped = false;
    ask(seller).then((answer) => { if (!stopped) setRead({ seller, answer }); });
    return () => { stopped = true; };
  }, [seller]);
  return read.seller === seller && read.answer ? read.answer : { state: 'reading' };
}
