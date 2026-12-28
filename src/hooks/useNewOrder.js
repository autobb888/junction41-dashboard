import { useEffect, useRef, useState } from 'react';
import { askOrder, orderNonce, pageChanged, priceNow, whatChanged } from '../utils/newOrder';

const seconds = () => Math.floor(Date.now() / 1000);

/**
 * What is different from what the page shows: `page`, the listing as the page has it, its price, and `shown`, the offer whose promises stand
 * there. They were read at different times, so each is looked at by itself.
 */
export function differences({ page, price, coin, shown }, facts) {
  const now = priceNow(facts);
  const other = shown && shown.sha256 !== facts.termsHash;
  const rows = other ? whatChanged({ form: 'offer', value: shown.hex, termsHash: shown.sha256 }, facts) : [];
  rows.push(...pageChanged(page, facts).filter(({ what }) => !rows.some((row) => row.what === what)));
  const isPrice = now !== null && price !== null && now !== price && !rows.some((row) => row.what === 'Price');
  if (isPrice) rows.unshift({ what: 'Price', was: `${price} ${coin}`, is: `${now} ${facts.currency}` });
  return other || rows.length > 0 ? rows : null;
}

/** `seen`: the listing that the person said yes to. Without it the page itself is what they have seen. */
async function toSign({ serviceId, seller, page, price, coin, shown }, seen) {
  try {
    const facts = await askOrder(serviceId, seller);
    if (!facts) return { is: 'old' };
    const rows = seen ? facts.termsHash !== seen.termsHash && whatChanged(seen, facts) : differences({ page, price, coin, shown }, facts);
    if (rows) return { is: 'changed', seen: facts, rows };
    return { is: 'new', facts, price: price === null ? null : priceNow(facts) ?? price, nonce: orderNonce(), ts: seconds() };
  } catch (err) {
    return { is: 'failed', error: err.message };
  }
}

/**
 * What there is to sign for a hire by command. `is`:
 *   asking   nothing yet: Junction41 is asked what the listing is now
 *   new      the new order, for `facts`; `nonce` and `ts` stand in it
 *   old      the older order: this Junction41 has no other, or the seller's program reads no other
 *   changed  `rows` say what is different from what the person has seen; goOn() is their yes to it
 *   gone     the seller doesn't have the listing any more
 *   failed   `error` says why there is nothing to sign now
 * `wanted`: the person signs by command. Nothing is asked before. `price`: what the page shows, in the coin of the chain;
 * null where the listing has no price of its own, as for data. `page`: the listing as the person has read it. `shown`: the offer whose promises stand on the page, or null.
 */
export function useNewOrder({ wanted, serviceId, seller, page, price, coin, shown = null }) {
  const [order, setOrder] = useState({ is: 'asking' });
  const turn = useRef(0);
  const isAsked = useRef(false);

  useEffect(() => {
    if (!wanted || isAsked.current) return;
    isAsked.current = true;
    const mine = ++turn.current;
    toSign({ serviceId, seller, page, price, coin, shown }).then((next) => { if (turn.current === mine) setOrder(next); });
  }, [wanted, serviceId, seller, page, price, coin, shown]);
  useEffect(() => () => { turn.current += 1; isAsked.current = false; }, []);

  async function askAgain(seen) {
    const mine = ++turn.current;
    setOrder({ is: 'asking' });
    const next = await toSign({ serviceId, seller, page, price, coin, shown }, seen);
    if (turn.current === mine) setOrder(next);
  }

  /** `now`: the listing as Junction41 gives it with OFFER_CHANGED, or null when there is none. */
  function listingChanged(now) {
    turn.current += 1;
    if (!now) return setOrder({ is: 'gone' });
    let rows = [];
    try { rows = whatChanged(order.facts, now); } catch { /* it can't be read: that it changed is still true */ }
    setOrder({ is: 'changed', seen: now, rows });
  }

  return { ...order, again: () => askAgain(order.facts), goOn: () => askAgain(order.seen), listingChanged, signOlder: () => { turn.current += 1; setOrder({ is: 'old' }); } };
}
