import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';

// A conversation can name one listing many times, and a price can change: what was read is used again for five minutes.
const MAX_AGE_MS = 5 * 60_000;
const kept = new Map(); // id → { at, reading }

async function fetchListing(id) {
  const res = await apiFetch(`/v1/services/${encodeURIComponent(id)}`);
  if (res.status === 404) return { state: 'gone' };
  const service = res.ok ? (await res.json()).data : null;
  if (!service) throw new Error(`listing ${id}: ${res.status}`);
  return { state: 'ready', service };
}

function read(id) {
  const known = kept.get(id);
  if (known && Date.now() - known.at < MAX_AGE_MS) return known.reading;
  const entry = { at: Date.now() };
  entry.reading = fetchListing(id).catch(() => {
    if (kept.get(id) === entry) kept.delete(id);
    return { state: 'failed' };
  });
  kept.set(id, entry);
  return entry.reading;
}

/** One listing, from Junction41: { state: 'reading' | 'ready' | 'gone' | 'failed', service, retry }. */
export function useListing(id) {
  const [answer, setAnswer] = useState({ id, state: 'reading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    read(id).then((found) => { if (!stopped) setAnswer({ id, ...found }); });
    return () => { stopped = true; };
  }, [id, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return answer.id === id ? { ...answer, retry } : { id, state: 'reading', retry };
}
