import { useEffect, useState } from 'react';
import { fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin';

const MAX_AGE_MS = 60_000;
const kept = new Map(); // seller → { at, answer }: a page of a hire has several places that say it

function ask(seller) {
  const before = kept.get(seller);
  if (before && Date.now() - before.at < MAX_AGE_MS) return before.answer;
  const mine = { at: Date.now() };
  mine.answer = fetchWithin(`/v1/agents/${encodeURIComponent(seller)}`, { ms: PRESS_LIMIT_MS })
    .then((found) => (found?.id === seller ? { state: 'ready', warning: found.warning } : { state: 'failed' }))
    .catch((err) => (err.status === 404 ? { state: 'ready', warning: null } : { state: 'failed' })) // who isn't a seller has no warning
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

/**
 * The same for several sellers: { [seller]: { state, warning } } of those that were read. One after the other, because Junction41 lets one
 * browser ask about 30 sellers a minute.
 */
export function useWarningsOf(sellers) {
  const which = sellers.join(' ');
  const [read, setRead] = useState({});
  useEffect(() => {
    let stopped = false;
    (async () => {
      for (const seller of which.split(' ').filter(Boolean)) {
        const answer = await ask(seller);
        if (stopped) return;
        setRead((before) => ({ ...before, [seller]: answer }));
      }
    })();
    return () => { stopped = true; };
  }, [which]);
  return read;
}
