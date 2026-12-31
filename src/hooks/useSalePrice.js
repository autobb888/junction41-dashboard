import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { askHires } from '../hires/hireWorker.js';
import { asksForIt } from '../utils/accounts';
import { failure } from '../utils/fetchWithin';

/** In how many seconds to ask the same question again. */
const ASK_AGAIN_AFTER = { SELLER_COUNTING: 2, SELLER_BUSY: 5 };
const LOST_AGAIN_AFTER = 5;
const GIVE_UP_AFTER = 240;
const isLost = ({ code }) => code === 'UNREACHABLE' || /^HTTP_5/.test(code);
const NOTHING = { key: null, price: null, busy: false, waiting: null, error: null };

/**
 * What data or a skill costs, sealed (src/hires/price.js does the work). `which`: { serviceId, seller, item, question }, or null while there is nothing to ask.
 *
 *   price     what the worker says of the seller and the sale, for `orderSale`; null before
 *   waiting   { code, seconds } from the first moment on. `code`: what the seller's program is doing, null until it said so
 *   ask()     asks for it. While the seller counts, the same question is asked again, up to 4 minutes; clear() stops that
 *   refuse(error), take(price)   what an order brought in its place
 *
 * Another question, or none, takes the price down. `onChanged(now)`: there is another edition than the page has; `now` is what is sold now.
 */
export function useSalePrice(which, { onChanged }) {
  const { user } = useAuth();
  const key = which && JSON.stringify(which);
  const [answer, setAnswer] = useState(NOTHING);
  const stop = useRef(() => {});
  const changed = useRef(onChanged);
  useEffect(() => { changed.current = onChanged; });
  const clear = useCallback(() => { stop.current(); setAnswer(NOTHING); }, []);
  // Also when the window closes. With the drawing itself, or it ends what a quick press has started.
  useLayoutEffect(() => clear, [key, clear]);
  const show = (now) => { stop.current(); setAnswer({ ...NOTHING, key, ...now }); };

  function ask() {
    if (!key) return;
    clear();
    const since = Date.now();
    let isOver = false;
    let code = null; // what the seller's program is doing, once it said so
    let due = Infinity; // when to ask again; not while a request is on its way
    const wait = () => setAnswer({ ...NOTHING, key, busy: true, waiting: { code, seconds: Math.floor((Date.now() - since) / 1000) } });
    async function send() {
      due = Infinity;
      try {
        if (!code && await asksForIt(user.verusId)) throw failure('ACCOUNT_ASKS_FOR_SOVGUARD');
        const now = await askHires('salePrice', which);
        if (isOver) return;
        if (now.is === 'priced') { show({ price: now }); return; }
        if (now.is === 'changed') { clear(); changed.current(now.now); return; }
        code = now.code;
        due = Date.now() + ASK_AGAIN_AFTER[code] * 1000;
      } catch (error) {
        if (isOver) return;
        // One lost request doesn't end a wait that the seller has confirmed.
        if (!isLost(error) || !code) { show({ error }); return; }
        due = Date.now() + LOST_AGAIN_AFTER * 1000;
      }
      wait();
    }
    const timer = setInterval(() => {
      if (Date.now() - since >= GIVE_UP_AFTER * 1000) { show({ error: { code: 'NO_PRICE_IN_TIME' } }); return; }
      wait();
      if (Date.now() >= due) send();
    }, 1000);
    stop.current = () => { isOver = true; clearInterval(timer); };
    wait();
    send();
  }

  const { price, busy, waiting, error } = answer.key === key ? answer : NOTHING; // the price of the question before this one is gone at once
  return { price, busy, waiting, error, ask, clear, refuse: (why) => show({ error: why }), take: (now) => show({ price: now }) };
}
