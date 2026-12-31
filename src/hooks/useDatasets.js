import { useCallback, useEffect, useRef, useState } from 'react';
import { readSoon } from '../utils/said';

const API_BASE = import.meta.env.VITE_API_URL || '';
const NOTHING = { rows: [], next: null, catalogState: null, state: 'reading' }; // state: 'reading' | 'ready' | 'failed' | 'refused'

/** Names one dataset: two sellers can use the same id. */
export const datasetKey = (dataset) => `${dataset.seller}/${dataset.datasetId}`;

/** Can a page show it, and say what it costs? */
export const isReadable = (dataset) => Array.isArray(dataset?.fields) && Boolean(dataset.pricing || dataset.wholePrice || dataset.free);

/**
 * One dataset, or one `skill`, as it is for sale now, never from a cache: { dataset }, { gone: true } when it is not for sale,
 * { failed: true } when that could not be read.
 */
export async function readDataset(seller, datasetId, skill = false) {
  // Both addresses in full: the map of what calls what reads them here.
  const { data: dataset, error } = await readSoon(({ signal }) => (skill
    ? fetch(`${API_BASE}/v1/skills/${encodeURIComponent(seller)}/${encodeURIComponent(datasetId)}`, { cache: 'no-store', signal })
    : fetch(`${API_BASE}/v1/datasets/${encodeURIComponent(seller)}/${encodeURIComponent(datasetId)}`, { cache: 'no-store', signal })));
  if (error?.status === 404) return { gone: true };
  return isReadable(dataset) ? { dataset } : { failed: true };
}

/**
 * The list with its next page on it, and further pages until the dataset `until` is there. Never throws: a page that could not
 * be read leaves what there is, 'failed'. 'refused': this Junction41 can't look since a day, so asking again is no use.
 */
async function withNextPage({ q, seller, since, limit, until, skills }, { rows, next, catalogState }) {
  let found;
  try {
    do {
      const params = new URLSearchParams({ limit: String(limit) });
      if (q) params.set('q', q);
      if (seller) params.set('seller', seller);
      if (since) params.set('since', since);
      if (next) params.set('cursor', next);
      const page = await readSoon(({ signal }) => (skills ? fetch(`${API_BASE}/v1/skills?${params}`, { signal }) : fetch(`${API_BASE}/v1/datasets?${params}`, { signal })));
      if (page.error) return { rows, next, catalogState, error: page.error, state: since && page.error.status === 400 ? 'refused' : 'failed' };
      const known = new Set(rows.map(datasetKey));
      found = page.data.filter((d) => !known.has(datasetKey(d)));
      rows = [...rows, ...found];
      next = page.nextCursor;
      catalogState = page.sellerCatalogState ?? null;
    } while (until && next && found.length > 0 && !rows.some((d) => d.datasetId === until));
    return { rows, next, catalogState, state: 'ready' };
  } catch {
    return { rows, next, catalogState, state: 'failed' };
  }
}

/**
 * Datasets for sale (GET /v1/datasets), newest first, `limit` at a time: those with `q` in the title, or one `seller`'s (then
 * `catalogState` says how its catalog is). `since`: a day, for those whose edition is of that day or later. `more` reads the next page, or the failed one again. With `off`, nothing is read.
 * With `skills`, those instead (GET /v1/skills).
 */
export function useDatasets({ q = '', seller = '', since = '', limit, until = '', off = false, skills = false }) {
  const question = JSON.stringify([q, seller, since, limit, until, skills]);
  const [read, setRead] = useState({ ...NOTHING, question }); // what was read, for which question
  const asked = useRef(0); // an answer to an older question is dropped
  const list = read.question === question ? read : NOTHING;

  const readNext = useCallback((from) => {
    const mine = ++asked.current;
    withNextPage({ q, seller, since, limit, until, skills }, from).then((answer) => { if (asked.current === mine) setRead({ ...answer, question }); });
  }, [q, seller, since, limit, until, skills, question]);
  useEffect(() => {
    if (!off) readNext(NOTHING);
    return () => { asked.current += 1; };
  }, [readNext, off]);

  const more = () => { setRead({ ...list, question, state: 'reading' }); readNext(list); };
  return { ...list, more };
}
