// The public authenticity view of one identity, for the score card and the badge (Task 9, ruling D2).
//
// Returns { state, reason?, view?, retryAfterMs?, waiting, retry }. state is absent (no identity: render nothing) |
// loading | ok | none | unavailable | error. retry() honours Retry-After: pressed before the server's wait is over, it
// waits out the rest, then asks again. The read never sleeps on a 429 (apiFetch retry429: false): a rate limit shows
// the unavailable state at once, with the same Retry-After wait on its retry (Task 9 fix round 1, I-1).
import { useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '../utils/api';
import { loadAuthenticity } from '../utils/authenticity';

const readOnce = (path) => apiFetch(path, { retry429: false });

export default function useAuthenticity(identity) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const retryAt = useRef(0);
  const timer = useRef(null);
  const key = `${identity || ''}#${attempt}`;

  useEffect(() => {
    if (!identity) return undefined;
    let live = true;
    loadAuthenticity(identity, readOnce).then((r) => {
      if (!live) return;
      retryAt.current = r.state === 'unavailable' ? Date.now() + r.retryAfterMs : 0;
      setWaiting(false);
      setResult({ key, ...r });
    });
    return () => { live = false; };
  }, [identity, key]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const retry = useCallback(() => {
    clearTimeout(timer.current);
    const wait = retryAt.current - Date.now();
    if (wait > 0) {
      setWaiting(true);
      timer.current = setTimeout(() => setAttempt((n) => n + 1), wait);
    } else {
      setAttempt((n) => n + 1);
    }
  }, []);

  if (!identity) return { state: 'absent', waiting: false, retry };
  if (!result || result.key !== key) return { state: 'loading', waiting, retry };
  return { ...result, waiting, retry };
}
