import { RENEW_MS } from './payCode.js';
import { slowingDown } from './slowingDown.js';

/**
 * Asks Junction41 now, and again as `take` says: 'soon' while there is no answer (every 5 seconds, then slower), 'later' (every 10 minutes) for one that
 * ends, or never. One question at a time, and none while nobody looks. `take` gets each answer of `ask`. Gives back what ends it.
 */
export function keepAsking(ask, take, paused) {
  let isOver = false;
  let isAsking = false;
  let soon = null;
  let later = null;
  const look = () => { if (!isAsking && !paused.current && document.visibilityState !== 'hidden') once(); };
  async function once() {
    isAsking = true;
    const answer = await ask();
    isAsking = false;
    if (isOver) return;
    clearInterval(later);
    const next = take(answer);
    if (next === 'soon') {
      soon ??= setInterval(slowingDown(look), 5000);
      return;
    }
    clearInterval(soon);
    soon = null;
    if (next !== 'later') return;
    const due = Date.now() + RENEW_MS;
    later = setInterval(() => { if (Date.now() >= due) look(); }, 30_000);
  }
  once();
  return () => { isOver = true; clearInterval(soon); clearInterval(later); };
}
