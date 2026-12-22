import { useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';

let reading = null; // one read for the life of the page; whoever asks after a failed one reads again

async function read() {
  try {
    const res = await apiFetch('/v1/config');
    const modes = res.ok ? (await res.json()).data?.contractModes : null;
    if (Array.isArray(modes)) return modes.includes('pass');
  } catch { /* not known */ }
  reading = null;
  return false;
}

/**
 * Does Junction41 sell passes now (GET /v1/config, contractModes)? False while that isn't known: a page never offers what
 * may be switched off. Reads nothing unless `wanted`, for a page that has something to say about passes.
 */
export default function usePassesSold(wanted) {
  const [sold, setSold] = useState(false);
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    reading ??= read();
    reading.then((yes) => { if (live) setSold(yes); });
    return () => { live = false; };
  }, [wanted]);
  return Boolean(wanted) && sold;
}
