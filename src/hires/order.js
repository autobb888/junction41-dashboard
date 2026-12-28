// The order of a sovagent's work: the seller is read and held against what they signed, the words are sealed for them, and the phone is asked to
// sign the line. Junction41 gets the line and what is sealed. What waits for the phone is kept, so that another tab, or this one after it was
// loaded again, goes on with it.
import { failure, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { READS } from '../utils/reads.js';
import { fromBytes, toBytes } from './bytes.js';
import { codeOf } from './codes.js';
import { readKeys } from './keysOf.js';
import { checkOrderRequest, makeOrder, personKeyNumber, readSeller } from './sdk/browser-hire/index.ts';

const RAIL = '/v1/jobs/sealed-consent';
const POLL_LIMIT_MS = 15_000;
const KEPT_MS = 15 * 60_000; // longer than Junction41 lets a request wait

const READS_HEADER = { 'X-J41-Reads': READS };
const inPath = encodeURIComponent;
/** What the person has seen of the listing, and has to be the same when they order. */
const SEEN = ['service', 'termsHash', 'amount', 'fee', 'currency', 'payTo', 'owner'];
const isTrouble = ({ code, status }) => code === 'UNREACHABLE' || status === 429 || status >= 500;

/**
 * `me()` gives `{ person, store }`, `derives(number)` the keys of a month or an error, `library()` waits until the Verus library can be used.
 * How an order stands is one of
 *   { is: 'asked', ref, deeplink, lines, … }   the phone has to approve it. `outage`: why Junction41 doesn't say how it stands
 *   { is: 'placed', jobId }                    the hire is there
 *   { is: 'refused', code }                    it can't be made any more, and nothing was ordered
 *   { is: 'ended' }                            nobody approved it in time, or it was taken back
 */
export function createOrders({ network, me, derives, library, locks, now }) {
  const kept = (ref) => `order/${ref}`;
  const seconds = () => Math.floor(now() / 1000);
  const shown = ({ ref, deeplink, lines }) => ({ is: 'asked', ref, deeplink, lines });

  /** The seller as they are now. What isn't right about them is an error, and then there is nothing to order with. */
  async function read(store, { serviceId, seller }) {
    const get = (path) => fetchWithin(path, { ms: PRESS_LIMIT_MS });
    const [facts, keys, binding] = await Promise.all([
      get(`/v1/services/${inPath(serviceId)}/order`).catch((e) => { throw e.status === 404 ? failure('LISTING_GONE') : e; }),
      readKeys(seller),
      get(`/v1/keys/bindings/${inPath(seller)}`).catch((e) => { if (e.status === 404) return null; throw e; }),
    ]);
    const seen = `seen/${seller}`;
    const from = readSeller({ network, seller, service: facts?.service, binding, keys, order: facts, seen: await store.get(seen), isMarked: false, now: seconds() });
    await store.change(seen, (saved) => ({ value: saved?.epoch > from.seen.epoch ? saved : from.seen }));
    return { from, says: { facts, ...Object.fromEntries(SEEN.map((name) => [name, from[name]])) } };
  }

  /** What the page shows before anybody orders. */
  const look = async (which) => (await read((await me()).store, which)).says;

  /** `seen`: what `look` gave, or this with `changed`: the person has said yes to that and to nothing else. `draft` is what the page needs to go on after a reload. */
  async function order({ serviceId, seller, draft, deadline, seen }) {
    const { person, store } = await me();
    const number = personKeyNumber(seconds());
    const [derive] = await derives(number);
    await library();
    const { from, says } = await read(store, { serviceId, seller });
    if (SEEN.some((name) => seen?.[name] !== says[name])) return { is: 'changed', ...says };

    const { ref, line, body } = await makeOrder({ derive, keyNumber: number, buyer: person, from, text: draft.text, deadline, sovguardToBuyer: null, sovguardToSeller: null, now: seconds() });
    const asking = jsonBody({ action: 'order', ...body });
    const { challengeId, deeplink } = await fetchWithin(`${RAIL}/challenge`, { method: 'POST', ...asking, headers: { ...asking.headers, ...READS_HEADER }, ms: PRESS_LIMIT_MS })
      .catch((e) => { throw e.status === 404 ? failure('BEING_UPDATED') : e; });
    const { lines } = checkOrderRequest(deeplink, line, network);
    const made = { serviceId, ref, challengeId, deeplink, lines, at: now(), until: now() + KEPT_MS, draft: await store.lock(toBytes(draft)) };
    await store.put(kept(ref), made);
    return shown(made);
  }

  /** The order of this listing that waits for the phone, with what the person had written; the last one, if there are more. */
  async function waiting({ serviceId }) {
    const { store } = await me();
    const all = await Promise.all((await store.names('order/')).map((name) => store.get(name)));
    const last = all.filter((one) => one?.serviceId === serviceId && one.challengeId).sort((a, b) => b.at - a.at)[0];
    return last ? { ...shown(last), draft: fromBytes(await store.unlock(last.draft)) } : { is: 'none' };
  }

  /** How an order stands now. Once the phone has approved it, this makes the hire. */
  async function at({ ref }) {
    const { store } = await me();
    const one = await store.get(kept(ref));
    if (!one) return { is: 'ended' };
    if (!one.challengeId) return { is: 'placed', jobId: one.jobId };
    try {
      const is = await fetchWithin(`${RAIL}/status/${inPath(one.challengeId)}`, { ms: POLL_LIMIT_MS });
      if (is.status === 'completed') return await placed(store, one, is.jobId);
      if (is.status === 'refused') return await gone(store, one, { is: 'refused', code: codeOf(is.code) });
      if (is.status === 'expired') return await gone(store, one, { is: 'ended' });
      if (is.status !== 'awaiting_confirm') return shown(one);
      return await locks.request(`j41-hires/order/${ref}`, () => confirm(store, ref));
    } catch (e) {
      if (isTrouble(e)) return { ...shown(one), outage: codeOf(e.code) };
      if (e.status === 404 || e.code === 'EXPIRED') return gone(store, one, { is: 'ended' });
      throw e;
    }
  }

  async function confirm(store, ref) {
    const one = await store.get(kept(ref));
    if (!one?.challengeId) return one ? { is: 'placed', jobId: one.jobId } : { is: 'ended' }; // another tab was first, or it was taken back
    let made;
    try {
      made = await fetchWithin(`${RAIL}/confirm/${inPath(one.challengeId)}`, { method: 'POST', headers: READS_HEADER, ms: PRESS_LIMIT_MS });
    } catch (e) {
      if (isTrouble(e) || [401, 404].includes(e.status) || e.code === 'EXPIRED') throw e;
      if (e.code === 'CHALLENGE_USED' || e.code === 'NOT_READY') return shown(one); // the next look says what became of it
      return gone(store, one, { is: 'refused', code: codeOf(e.code) });
    }
    const jobHash = made.result?.data?.jobHash;
    if (jobHash !== undefined && jobHash !== ref) {
      await store.drop(kept(ref));
      throw failure('HIRE_VIEW_DIFFERS', { field: 'the order' });
    }
    return placed(store, one, made.jobId);
  }

  /** Its words are at the seller's now. The number of the hire stays for a moment, for a tab that slept; which order it is stays, so that no other is shown for it (hire.js). */
  async function placed(store, { ref, serviceId }, jobId) {
    await store.put(`made/${jobId}`, { ref });
    await store.put(kept(ref), { serviceId, jobId, until: now() + KEPT_MS });
    return { is: 'placed', jobId };
  }
  async function gone(store, { ref }, how) {
    await store.drop(kept(ref));
    return how;
  }

  /** The person takes it back: nobody confirms it any more, whatever the phone does. Unless the hire was there first. */
  async function drop({ ref }) {
    const { store } = await me();
    return locks.request(`j41-hires/order/${ref}`, () => store.change(kept(ref), (saved) => (saved && !saved.challengeId
      ? { value: saved, result: { is: 'placed', jobId: saved.jobId } } : { value: undefined, result: { is: 'ended' } })));
  }

  return { look, order, waiting, at, drop };
}
