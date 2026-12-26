import { useEffect, useRef, useState } from 'react';
import { fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { isOtherOffer, offerOf, promisesOf } from '../utils/promises';
import { useServer } from './useServer';

const OTHER = 'The seller has changed this listing. What they promise now stands above. Read it, then go on.';
const CANT_LOOK = "Junction41 can't say whether this listing is still the same, so nothing was ordered. Try again in a minute.";

/** { id, found }; without `found` it can't be read now. */
async function readListing(id) {
  try {
    const found = await fetchWithin(`/v1/services/${encodeURIComponent(id)}`, { ms: PRESS_LIMIT_MS });
    return found?.id === id ? { id, found } : { id };
  } catch { return { id }; }
}

/**
 * What the seller of a listing promises, read from its offer: lists don't have it, so the listing is asked for by itself.
 * { state: 'reading' | 'ready' | 'failed', promises, offer }; `promises` null: this page can't read the offer.
 *   look()          reads it again, for a step that doesn't name the offer itself. Null: it is the one that stands here. Else the
 *                   sentence that says why not to go on; what is new stands here then.
 *   ofOrder(facts)  the same for the offer that an order names (utils/newOrder.js).
 * `off`: nothing is asked.
 */
export function usePromises(listing, { off = false } = {}) {
  const id = off ? null : listing?.id ?? null;
  const [read, setRead] = useState({ id: null });
  const turn = useRef(0);
  const server = useServer();
  const mine = read.id === id ? read : {};

  useEffect(() => {
    if (!id) return undefined;
    const now = ++turn.current;
    readListing(id).then((next) => { if (turn.current === now) setRead(next); });
    return () => { turn.current += 1; };
  }, [id]);

  const offer = offerOf(mine.found);
  async function look() {
    const now = ++turn.current;
    const next = await readListing(id);
    if (turn.current === now && (next.found || !mine.found)) setRead(next); // what was read before stays when it can't be read again
    if (!next.found) return CANT_LOOK;
    return mine.found && !isOtherOffer(offerOf(next.found), offer) ? null : OTHER;
  }
  const of = (one, state = 'ready') => (server && state === 'ready'
    ? { state, offer: one, promises: promisesOf(mine.found ?? listing, one, server.rules), look }
    : { state: state === 'ready' ? 'reading' : state, offer: null, promises: null, look });
  return { ...of(offer, mine.found ? 'ready' : mine.id ? 'failed' : 'reading'), ofOrder: (facts) => of(offerOf(facts)) };
}
