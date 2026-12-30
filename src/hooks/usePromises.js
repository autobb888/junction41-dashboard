import { useEffect, useRef, useState } from 'react';
import { fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { pageChanged } from '../utils/newOrder';
import { CANT_READ, canRead, isOtherOffer, offerOf, promisesOf } from '../utils/promises';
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
 * { state: 'reading' | 'ready' | 'failed', promises, offer, found }; `promises` null: this page can't read the offer; `found`: the listing by itself.
 *   look()          reads it again, for a step that doesn't name the listing's terms itself. Null: it is the one that stands here. Else
 *                   the sentence that says why not to go on; what is new stands here or in it then.
 *   ofOrder(facts)  the same for the offer that an order names (utils/newOrder.js), and nothing of helpers: an order has its own switch for them.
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
  // What the person has read of it: what the page had, and after a look what that found. A dataset has a text of its own there.
  const seen = mine.isLooked || !listing || listing.dataset ? mine.found : listing;
  async function look() {
    const now = ++turn.current;
    const next = await readListing(id);
    if (turn.current === now && (next.found || !mine.found)) setRead({ ...next, isLooked: true }); // what was read before stays when it can't be read again
    if (!next.found) return CANT_LOOK;
    if (!canRead(offerOf(next.found))) return CANT_READ;
    if (!mine.found || isOtherOffer(offerOf(next.found), offer)) return OTHER;
    const news = pageChanged(seen, next.found);
    return news.length > 0 ? `The seller has changed this listing. ${news.map(({ what, is }) => `${what}: ${is}`).join(' ')} Read it, then go on.` : null;
  }
  const listed = listing?.dataset ? listing : mine.found ?? listing;
  const of = (one, state = 'ready', about = listed) => (server && state === 'ready'
    ? { state, offer: one, promises: promisesOf(about, one, server.rules), look }
    : { state: state === 'ready' ? 'reading' : state, offer: null, promises: null, look });
  return { ...of(offer, mine.found ? 'ready' : mine.id ? 'failed' : 'reading'), found: mine.found, ofOrder: (facts) => of(offerOf(facts), 'ready', { ...listed, reads: [] }) };
}
