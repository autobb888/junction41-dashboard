import { useEffect, useState } from 'react';
import { fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin';

const MAX_AGE_MS = 60_000;
const MOST = 100; // accounts in one question
const ADDRESS = /^i[1-9A-HJ-NP-Za-km-z]{33}$/; // anything else, and Junction41 refuses the whole question

const kept = new Map(); // account → { at, answer }
let waiting = new Map(); // account → what takes its answer: those that this page has asked for and that aren't on their way yet

/** The warnings of up to 100 accounts, by account. null: they can't be read. 'unknown': this Junction41 doesn't have the address yet, and that isn't "no warning". */
async function read(accounts) {
  try {
    const rows = await fetchWithin(`/v1/warnings?accounts=${accounts.join(',')}`, { ms: PRESS_LIMIT_MS });
    return new Map(rows.map((r) => [r.account, r.warning]));
  } catch (err) { return err.status === 404 ? 'unknown' : null; }
}

function send() {
  const all = [...waiting];
  waiting = new Map();
  for (let i = 0; i < all.length; i += MOST) {
    const some = all.slice(i, i + MOST);
    read(some.map(([account]) => account)).then((found) => some.forEach(([account, take]) => {
      if (!found) kept.delete(account); // the next one asks again
      take(found && found !== 'unknown' ? { state: 'ready', warning: found.get(account) ?? null } : { state: 'failed' });
    }));
  }
}

/** What is known about one account: { state: 'ready' | 'failed', warning }. */
export function askWarning(account) {
  if (!ADDRESS.test(account)) return Promise.resolve({ state: 'failed' });
  const before = kept.get(account);
  if (before && Date.now() - before.at < MAX_AGE_MS) return before.answer;
  const mine = { at: Date.now(), answer: new Promise((take) => {
    if (waiting.size === 0) setTimeout(send, 0); // all that stands on the page now goes in one question
    waiting.set(account, take);
  }) };
  kept.set(account, mine);
  return mine.answer;
}

/** What is known about these accounts: { [account]: { state: 'ready' | 'failed', warning } } of those that were read. */
export function useWarnings(accounts) {
  const which = accounts.join(' ');
  const [read, setRead] = useState({});
  useEffect(() => {
    let stopped = false;
    const all = which.split(' ').filter(Boolean);
    if (all.length > 0) Promise.all(all.map(askWarning)).then((answers) => { if (!stopped) setRead(Object.fromEntries(all.map((account, i) => [account, answers[i]]))); });
    return () => { stopped = true; };
  }, [which]);
  return read;
}

/** The warning about one account, or null: also while it is read, and when it can't be. Without an account nothing is asked. */
export const useWarning = (account) => useWarnings(account ? [account] : [])[account]?.warning ?? null;
