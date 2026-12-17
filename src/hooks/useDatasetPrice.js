import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sha256 } from '@noble/hashes/sha2.js';
import { questionHash } from '../sovdata/shared/index.ts';
import { apiFetch } from '../utils/api.js';
import { canPayIn } from '../utils/currency.js';

// In how many seconds to ask the same question again. The server sends them as Retry-After, which a page of another origin
// cannot read.
const ASK_AGAIN_AFTER = { SELLER_COUNTING: 2, SELLER_BUSY: 5 };
const LOST_AGAIN_AFTER = 5;
const GIVE_UP_AFTER = 240;
const NOTHING = { key: null, price: null, busy: false, waiting: null, error: null };

/**
 * One request: { price }, { error }, or {} when signed out. With `again` it can be asked again in so many seconds: the seller is
 * counting and { says } so, or there was no answer at all ({ error }).
 */
async function askPrice({ seller, datasetId, edition, question }, hash, signal) {
  try {
    const res = await apiFetch(`/v1/datasets/${encodeURIComponent(seller)}/${encodeURIComponent(datasetId)}/price`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ edition, ...question }), retry429: false, signal,
    });
    const { data, error } = await res.json();
    if (res.status === 401) return {};
    if (!res.ok) {
      const again = ASK_AGAIN_AFTER[error.code];
      return again ? { again, says: error.message } : { error };
    }
    if (!canPayIn(data.currency)) return { error: { code: 'CURRENCY_NOT_ACCEPTED' } };
    return data.questionHash === hash ? { price: data } : { error: { message: 'Junction41 answered another question than this one, so there is no price. Check the price again.' } };
  } catch {
    return { again: LOST_AGAIN_AFTER, error: { message: 'Junction41 did not answer. Check your connection, then check the price again.' } };
  }
}

/**
 * The exact price of one question on one edition of a dataset, from the server (POST /v1/datasets/:seller/:id/price). `ask`
 * asks for it. While the seller counts, the same question is asked again, up to 4 minutes. `waiting` is { says, seconds } from
 * the first moment on, `says` null until the server said why. `clear` stops that. Another question, or no question, takes the
 * price down, and so does `refuse` when an order for it was refused. `kept` is a price from before the page was loaded again.
 */
export function useDatasetPrice({ seller, datasetId, edition, question, kept }) {
  const hash = useMemo(() => (question && edition ? questionHash(datasetId, edition, question, { sha256 }) : null), [datasetId, edition, question]);
  const key = hash && `${seller}/${hash}`;
  const [answer, setAnswer] = useState(() => (hash && kept?.questionHash === hash ? { ...NOTHING, key, price: kept } : NOTHING));
  const stop = useRef(() => {});
  const clear = useCallback(() => { stop.current(); setAnswer(NOTHING); }, []);
  // Also when the window closes. With the drawing itself, or it ends what a quick press has started.
  useLayoutEffect(() => clear, [key, clear]);
  const refuse = (error) => { stop.current(); setAnswer({ ...NOTHING, key, error }); };

  function ask() {
    if (!key) return;
    clear();
    const request = new AbortController();
    const since = Date.now();
    let says = null; // what the seller is doing, once the server said so
    let due = Infinity; // when to ask again; not while a request is on its way
    const show = (now) => setAnswer({ ...NOTHING, key, ...now });
    const waiting = () => ({ busy: true, waiting: { says, seconds: Math.floor((Date.now() - since) / 1000) } });
    const end = (now) => { stop.current(); show(now); };
    async function send() {
      due = Infinity;
      const { again, ...got } = await askPrice({ seller, datasetId, edition, question }, hash, request.signal);
      if (request.signal.aborted) return;
      // One lost request doesn't end a wait that the seller has confirmed.
      if (!again || (got.error && !says)) { end(got); return; }
      says = got.says ?? says;
      due = Date.now() + again * 1000;
      show(waiting());
    }
    const timer = setInterval(() => {
      if (Date.now() - since >= GIVE_UP_AFTER * 1000) { end({ error: { message: 'There is no price after 4 minutes. Check the price again later; nothing was ordered.' } }); return; }
      show(waiting());
      if (Date.now() >= due) send();
    }, 1000);
    stop.current = () => { clearInterval(timer); request.abort(); };
    show(waiting());
    send();
  }

  const { price, busy, waiting, error } = answer.key === key ? answer : NOTHING; // the price of the question before this one is gone at once
  return { price, busy, waiting, error, ask, clear, refuse };
}
