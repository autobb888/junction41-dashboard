import { useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';

const MAX_AGE_MS = 10 * 60_000; // a tab stays open for days, and the server is updated meanwhile
let kept = null; // { at, answer }

async function read() {
  const res = await apiFetch('/v1/version');
  const said = res.ok ? await res.json() : null;
  if (typeof said?.version !== 'string') throw new Error(`/v1/version: ${res.status}`);
  // A server that names no edition is from before the first one with a date.
  return { features: Array.isArray(said.features) ? said.features : [], forms: Array.isArray(said.forms) ? said.forms : [], rules: typeof said.rules === 'string' ? said.rules : '0' };
}

const NOT_KNOWN = { features: [], forms: [], rules: null };

/** Does this Junction41 read this form of a signed text? `server`: useServer's. */
export const readsForm = (server, kind, v) => Boolean(server?.forms?.some((form) => form?.kind === kind && form.v === v));

/**
 * What this Junction41 can do (`features`), which signed texts it reads (`forms`) and which edition of its rules holds now (`rules`), from GET /v1/version. Null while it is
 * being read. When it can't be read: no feature, no form, and no edition.
 */
export function useServer() {
  const [server, setServer] = useState(null);
  useEffect(() => {
    let stopped = false;
    if (!kept || Date.now() - kept.at > MAX_AGE_MS) {
      const mine = { at: Date.now() };
      mine.answer = read().catch(() => { if (kept === mine) kept = null; return NOT_KNOWN; });
      kept = mine;
    }
    kept.answer.then((answer) => { if (!stopped) setServer(answer); });
    return () => { stopped = true; };
  }, []);
  return server;
}
