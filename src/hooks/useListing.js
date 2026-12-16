import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';
import { datasetListing, listingKey } from '../utils/listing';

// A conversation can name one listing many times, and a price can change: what was read is used again for five minutes.
const MAX_AGE_MS = 5 * 60_000;
const kept = new Map(); // listingKey → { at, reading }

async function fetchListing({ id, seller, dataset }) {
  const path = dataset ? `/v1/datasets/${encodeURIComponent(seller)}/${encodeURIComponent(dataset)}` : `/v1/services/${encodeURIComponent(id)}`;
  const res = await apiFetch(path);
  if (res.status === 404) return { state: 'gone' };
  const found = res.ok ? (await res.json()).data : null;
  if (!found) throw new Error(`${path}: ${res.status}`);
  return { state: 'ready', service: dataset ? datasetListing(found) : found };
}

function read(link, key) {
  const known = kept.get(key);
  if (known && Date.now() - known.at < MAX_AGE_MS) return known.reading;
  const entry = { at: Date.now() };
  entry.reading = fetchListing(link).catch(() => {
    if (kept.get(key) === entry) kept.delete(key);
    return { state: 'failed' };
  });
  kept.set(key, entry);
  return entry.reading;
}

/**
 * What a link names ({ id, seller, dataset }, from `listingsIn`): a listing, or one dataset of a seller's catalog. Read
 * from Junction41: { state: 'reading' | 'ready' | 'gone' | 'failed', service, retry }.
 */
export function useListing(link) {
  const key = `${link.seller}/${listingKey(link)}`;
  const [answer, setAnswer] = useState({ key, state: 'reading' });
  const [attempt, setAttempt] = useState(0);
  const { id, seller, dataset } = link;
  useEffect(() => {
    let stopped = false;
    read({ id, seller, dataset }, key).then((found) => { if (!stopped) setAnswer({ key, ...found }); });
    return () => { stopped = true; };
  }, [key, id, seller, dataset, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return answer.key === key ? { ...answer, retry } : { state: 'reading', retry };
}
