// The order of a sovagent's work: the seller is read and held against what they signed, the words are sealed for them, and the phone is asked to
// sign the line (phone.js). Junction41 gets the line and what is sealed.
import { failure, fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { fromBytes, toBytes } from './bytes.js';
import { readKeys } from './keysOf.js';
import { createPhone } from './phone.js';
import { checkOrderRequest, makeOrder, personKeyNumber, readSeller } from './sdk/browser-hire/index.ts';

const inPath = encodeURIComponent;
/** What the person has seen of the listing, and has to be the same when they order. */
const SEEN = ['service', 'termsHash', 'amount', 'fee', 'currency', 'payTo', 'owner'];

/**
 * `me()` gives `{ person, store }`, `derives(number)` the keys of a month or an error, `library()` waits until the Verus library can be used.
 * An order that was asked for stands as phone.js says, with its `ref`; { is: 'placed', jobId } once the hire is there.
 */
export function createOrders({ network, me, derives, library, locks, now }) {
  const kept = (ref) => `order/${ref}`;
  const seconds = () => Math.floor(now() / 1000);
  const phone = createPhone({ locks, now });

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
    return phone.ask(store, kept(ref), {
      body: { action: 'order', ...body }, check: (deeplink, about) => checkOrderRequest(deeplink, line, network, about),
      page: { ref }, rest: { serviceId, draft: await store.lock(toBytes(draft)) },
    }).catch((e) => { throw e.status === 404 ? failure('BEING_UPDATED') : e; });
  }

  /** The order of this listing that waits for the phone, with what the person had written; the last one, if there are more. */
  async function waiting({ serviceId }) {
    const { store } = await me();
    const all = await Promise.all((await store.names('order/')).map((name) => phone.waiting(store, name)));
    const last = all.filter((one) => one?.serviceId === serviceId).sort((a, b) => b.at - a.at)[0];
    return last ? { ...last.shown, draft: fromBytes(await store.unlock(last.draft)) } : { is: 'none' };
  }

  /** How an order stands now. Once the phone has approved it, this makes the hire. */
  async function at({ ref }) {
    const { store } = await me();
    return phone.at(store, kept(ref), async (_, { jobId, result }) => {
      const jobHash = result?.data?.jobHash;
      if (jobHash !== undefined && jobHash !== ref) throw failure('HIRE_VIEW_DIFFERS', { field: 'the order' });
      await store.put(`made/${jobId}`, { ref }); // which order it is stays, so that no other is shown for it (hire.js)
      return { is: 'placed', jobId };
    });
  }

  const drop = async ({ ref }) => phone.drop((await me()).store, kept(ref));

  return { look, order, waiting, at, drop };
}
