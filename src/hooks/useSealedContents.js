import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../utils/api';
import { entryWords, frameBytes } from '../utils/sealedHire';

const PAGE = 100;
const PAGES_MAX = 10; // at one time; what is behind them comes with the next news
const WAIT_MS = 1000; // news often comes in a row

const row = (entry) => ({ no: entry.no, by: entry.by, at: entry.at, size: frameBytes(entry), ...entryWords(entry) });

async function read(path) {
  const res = await apiFetch(path);
  const body = res.ok ? await res.json() : null;
  if (!Array.isArray(body?.data)) throw new Error('unreadable');
  return body;
}

/** What is known of one hire. A new hire gets a new one, so a late answer never ends up in another. */
const start = (jobId) => ({ jobId, entries: [], files: [], high: null, low: 0, last: 0, isRead: false, hasFailed: false, isBusy: false, isAsked: false });

/**
 * What lies in a sealed hire: for each entry what it is, from whom, when and how large, and its files. Only that is kept of
 * an entry. The newest hundred are read, then what is new whenever `news` or the job's own count changes. `texts` false
 * reads the files alone.
 */
export function useSealedContents(job, { news = 0, texts = true } = {}) {
  const jobId = job.id;
  const last = Number.isSafeInteger(job.sealed?.last) ? job.sealed.last : 0;
  const isGone = Boolean(job.textsRemovedAt);
  const now = useRef(start(jobId));
  const timer = useRef(null);
  const [shown, setShown] = useState(now.current);
  const frames = (after, limit) => read(`/v1/jobs/${encodeURIComponent(jobId)}/frames?after=${after}&limit=${limit}`);

  async function readNew() {
    const at = now.current;
    if (at.isBusy) { at.isAsked = true; return; }
    at.isBusy = true;
    try {
      if (at.high === null) { at.low = Math.max(0, last - PAGE); at.high = at.low; }
      for (let page = 0; texts && page < PAGES_MAX; page += 1) {
        const { data, meta } = await frames(at.high, PAGE);
        const fresh = data.filter((e) => Number.isSafeInteger(e?.no) && e.no > at.high);
        at.entries = [...at.entries, ...fresh.map(row)];
        at.high = fresh.at(-1)?.no ?? at.high;
        at.last = Math.max(at.high, meta?.last ?? 0);
        if (fresh.length === 0 || meta?.more !== true) break;
      }
      at.files = (await read(`/v1/jobs/${encodeURIComponent(jobId)}/sealed-files`)).data;
      Object.assign(at, { isRead: true, hasFailed: false });
    } catch {
      at.hasFailed = true;
    }
    at.isBusy = false;
    if (now.current !== at) return;
    setShown({ ...at });
    if (at.isAsked) { at.isAsked = false; plan(); }
  }

  async function readEarlier() {
    const at = now.current;
    if (at.isBusy || at.low === 0) return;
    at.isBusy = true;
    const after = Math.max(0, at.low - PAGE);
    try {
      const { data } = await frames(after, at.low - after);
      at.entries = [...data.filter((e) => e?.no > after && e.no <= at.low).map(row), ...at.entries];
      Object.assign(at, { low: after, hasFailed: false });
    } catch {
      at.hasFailed = true;
    }
    at.isBusy = false;
    if (now.current === at) setShown({ ...at });
  }

  function plan() {
    timer.current ??= setTimeout(() => { timer.current = null; readNew(); }, WAIT_MS);
  }

  useEffect(() => {
    if (isGone) return;
    if (now.current.jobId !== jobId) { now.current = start(jobId); setShown(now.current); }
    const { isRead, isBusy, high } = now.current;
    if (!isRead && !isBusy) readNew();
    else if (news > 0 || last > (high ?? 0)) plan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, news, last, isGone]);
  useEffect(() => () => { clearTimeout(timer.current); timer.current = null; }, [jobId]);

  return { ...shown, readEarlier, readAgain: readNew };
}
