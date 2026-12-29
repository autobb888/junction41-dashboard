import { useEffect } from 'react';
import { PHONE_POLL_MS } from '../utils/actionPhone';

/** Asks how a request stands while the phone has it: at once, for one that was found here can be long over, and when the person comes back to the page. `waitsFor`: which one, or null. */
export function usePhonePoll(waitsFor, ask) {
  useEffect(() => {
    if (!waitsFor) return undefined;
    ask();
    const onVisible = () => { if (document.visibilityState === 'visible') ask(); };
    const timer = setInterval(ask, PHONE_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [waitsFor]); // eslint-disable-line react-hooks/exhaustive-deps
}
