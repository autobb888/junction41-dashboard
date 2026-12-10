// The public authenticity view of one identity, for the score card and the badge (Task 9, ruling D2).
//
// Returns { state, view?, retryAfterMs?, waiting, retry }. state is loading | ok | none | unavailable | error.
// retry() honours Retry-After: pressed before the server's wait is over, it waits out the rest, then asks again.
import { useState, useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '../utils/api';
import { loadAuthenticity } from '../utils/authenticity';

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
    loadAuthenticity(identity, apiFetch).then((r) => {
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

  if (!identity) return { state: 'none', waiting: false, retry };
  if (!result || result.key !== key) return { state: 'loading', waiting, retry };
  return { ...result, waiting, retry };
}
