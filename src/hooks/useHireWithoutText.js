import { useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';

/**
 * The job itself, for one that the inbox gives without its text: only there stand the listing's name of a sealed hire, and
 * whether the text of another one was removed. Null while it is being read, when it can't be read, and for a job that has its text.
 */
export function useHireWithoutText(details) {
  const id = details && !details.description ? details.id : null;
  const [read, setRead] = useState(null);
  useEffect(() => {
    if (!id) return undefined;
    let stopped = false;
    (async () => {
      try {
        const res = await apiFetch(`/v1/jobs/${encodeURIComponent(id)}`);
        const { data } = res.ok ? await res.json() : {};
        if (!stopped && data?.id === id) setRead(data);
      } catch { /* its page says more */ }
    })();
    return () => { stopped = true; };
  }, [id]);
  return read?.id === id ? read : null;
}
