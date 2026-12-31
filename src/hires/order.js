// The order of a sovagent's work, a computer, data or a skill, and the award of a bounty, which is an order too: the seller is read and held against what they signed,
// the words are sealed for them, and the phone is asked to sign the line (phone.js). Junction41 gets the line and what is sealed.
import { keepsAccountSovguard } from '../account/form.ts';
import { failure, fetchBody, fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { READS_AWARD } from '../utils/reads.js';
import { isSameSums } from '../utils/sameSums.js';
import { fromBytes, toBytes } from './bytes.js';
import { codeOf } from './codes.js';
import { readKeys } from './keysOf.js';
import { createPhone } from './phone.js';
import { createPrices, isSamePrice } from './price.js';
import { checkOrderRequest, makeOrder, personKeyNumber, readSeller } from './sdk/browser-hire/index.ts';
import { awardFor } from './sdk/hires/bounty-line.ts';
import { HIRE_TEXT_MAX } from './sdk/sealed-hire/format/packet.ts';
import { hireFee } from './sdk/signing/hire-v1.ts';

const inPath = encodeURIComponent;
const get = (path, headers) => fetchWithin(path, { ms: PRESS_LIMIT_MS, headers });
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
  let hasWords = false; // does this Junction41 know the word of an account? It can learn to while the page is open.

  /**
   * What the buyer's own VerusID says about SovGuard. No page here can have Junction41's SovGuard look at what comes in, and an order that names it would promise that. So
   * whoever's account asks for it signs nothing here. A Junction41 that knows no such word isn't asked for it; one that doesn't answer what it knows is.
   */
  async function keepsWord(person) {
    hasWords ||= await fetchBody('/v1/version', { ms: PRESS_LIMIT_MS }).then((version) => version.features?.includes('account-sovguard.v1') ?? false, () => true);
    if (!hasWords) return;
    const account = await get(`/v1/accounts/${inPath(person)}`).catch((e) => { if (e.status === 404) return null; throw e; });
    const word = account?.sovguard ?? null;
    if (!keepsAccountSovguard(word, 'none')) throw failure(word === 'unreadable' ? 'ACCOUNT_SOVGUARD_UNREADABLE' : 'ACCOUNT_ASKS_FOR_SOVGUARD');
  }

  /** The seller as they are now. What isn't right about them is an error, and then there is nothing to order with. Nor is there when the buyer's own account asks for more. */
  async function read({ store, person }, { serviceId, seller }) {
    await keepsWord(person);
    const [facts, keys, binding] = await Promise.all([
      get(`/v1/services/${inPath(serviceId)}/order`).catch((e) => { throw e.status === 404 ? failure('LISTING_GONE') : e; }),
      readKeys(seller),
      get(`/v1/keys/bindings/${inPath(seller)}`).catch((e) => { if (e.status === 404) return null; throw e; }),
    ]);
    const seen = `seen/${seller}`;
    // Junction41 doesn't say here whether they have the mark on the chain. So what is said without a key is true with it and without it (SELLER_NOT_YET).
    const from = readSeller({ network, seller, service: facts?.service, binding, keys, order: facts, seen: await store.get(seen), isMarked: false, now: seconds() });
    await store.change(seen, (saved) => ({ value: saved?.epoch > from.seen.epoch ? saved : from.seen }));
    return { from, says: { facts, helpers: from.helpers, ...Object.fromEntries(SEEN.map((name) => [name, from[name]])) } };
  }

  /** The same to hire them from this page. What calls a model is a program, and the key for the calls has to end up there. */
  async function readToHire(mine, which) {
    const is = await read(mine, which);
    if (is.from.kind === 'model') throw failure('MODEL_NEEDS_PROGRAM');
    return is;
  }

  /** The one who is awarded a bounty, as they are now. What they are paid and hired for is what the poster signed, and nothing else that Junction41 says of it. */
  async function readWinner(mine, { bountyId, applicantId }) {
    const path = `/v1/bounties/${inPath(bountyId)}`;
    const [bounty, asked] = await Promise.all([get(path), get(`${path}/orders?applicantIds=${inPath(applicantId)}`, { 'X-J41-Reads': READS_AWARD })]);
    const no = asked.refused?.find((one) => one.applicantId === applicantId);
    if (no) throw failure(codeOf(no.code));
    const application = bounty.applications?.find((one) => one.id === applicantId);
    if (!application?.service_id) throw failure('APPLICANT_NEEDS_LISTING');
    const { from, says } = await read(mine, { serviceId: application.service_id, seller: application.applicant_verus_id });
    if (from.kind !== 'work') throw failure('LISTING_KIND_NOT_BOUNTY');
    if (!from.readsMore) throw failure('SELLER_NO_BOUNTY');
    const { amount, currency, text } = awardFor(bounty, { from: mine.person, to: from.seller });
    if (text.length > HIRE_TEXT_MAX) throw failure('BOUNTY_TOO_LONG');
    return { from, bounty, says: { ...says, helpers: null, amount, currency, fee: hireFee(amount) } }; // an award can't allow any helpers
  }

  /** What the page shows before anybody orders, or awards. */
  const look = async (which) => (await readToHire(await me(), which)).says;
  const winner = async (which) => (await readWinner(await me(), which)).says;

  const prices = createPrices({ read: async (which) => read(await me(), which), library, now });

  /**
   * One order, sealed and with the phone. `seen`: what the page showed (`look`, `winner`, the price, or this with `changed`): the person has said yes to that and to
   * nothing else. `readNow` reads it again, `what` goes into the order, `how` to the phone. `helpers`: the sums that they said yes to, or null.
   */
  async function make({ store, person }, seen, { readNow, what, how, helpers = null }) {
    const number = personKeyNumber(seconds());
    const [derive] = await derives(number);
    await library();
    const { from, bounty, sale, item, isMoved, says } = await readNow();
    if (isMoved) return { is: 'changed', now: item };
    // For how much helpers may be hired matters to nobody who doesn't allow any.
    if (SEEN.some((name) => seen?.[name] !== says[name]) || (helpers && !isSameSums(helpers, says.helpers)) || (sale && !isSamePrice(seen.sale, says.sale))) return { is: 'changed', ...says };

    const { ref, line, body } = await makeOrder({ derive, keyNumber: number, buyer: person, from, ...what, helpers: Boolean(helpers), ...(bounty && { bounty }), ...(sale && { sale }), sovguardToBuyer: null, sovguardToSeller: null, now: seconds() });
    const { is, page, rest, ...more } = how;
    // Its record goes with the hire: what the seller sends is held against that, and Junction41 isn't asked for the edition again.
    const its = sale && { sale: await store.lock(toBytes({ record: sale.record })) };
    return phone.ask(store, kept(ref), { ...more, rest: { ...rest, ...its }, body: { ...is, ...body }, kind: from.kind, check: (deeplink, about) => checkOrderRequest(deeplink, line, network, about), page: { ref, ...page } })
      .catch((e) => {
        if (e.status === 404) throw failure('BEING_UPDATED');
        throw helpers && e.code === 'HIRE_LINE_NOT_YET' ? failure('HELPERS_NOT_YET') : e; // a Junction41 from before there were helpers
      });
  }

  /** `draft` is what the page needs to go on after a reload. Its `helpers` are the two sums up to which the person allows some, if they do. */
  async function order({ serviceId, seller, draft, deadline, seen }) {
    const mine = await me();
    const { store } = mine;
    return make(mine, seen, {
      readNow: () => readToHire(mine, { serviceId, seller }), what: { text: draft.text, deadline }, helpers: draft.helpers,
      how: { is: { action: 'order' }, rest: { serviceId, draft: await store.lock(toBytes(draft)) } },
    });
  }

  /** Data or a skill. `which` as in price.js, and `draft` as in `order`, with the `datasetId`: a seller has one listing for all of them. */
  async function orderSale({ draft, seen, ...which }) {
    const mine = await me();
    const { store } = mine;
    return make(mine, seen, {
      readNow: () => prices.toOrder(which), what: {},
      how: { is: { action: 'order' }, rest: { serviceId: which.serviceId, draft: await store.lock(toBytes({ ...draft, datasetId: which.item.datasetId })) } },
    });
  }

  /** One winner of a bounty: their hire is there as soon as the phone has signed. */
  async function award({ bountyId, applicantId, seen }) {
    const mine = await me();
    return make(mine, seen, {
      readNow: () => readWinner(mine, { bountyId, applicantId }), what: {},
      how: { is: { action: 'award', bountyId, applicantId }, reads: READS_AWARD, page: { applicantId }, rest: { bountyId, applicantId } },
    });
  }

  /**
   * The order of this listing that waits for the phone, with what the person had written, or the award of this bounty (to this applicant); the last one, if there
   * are more. `datasetId`: which of the things that a seller of data has in one listing.
   */
  async function waiting({ serviceId, datasetId, bountyId, applicantId }) {
    const { store } = await me();
    const isIt = (one) => (bountyId ? one.bountyId === bountyId && (!applicantId || one.applicantId === applicantId) : one.serviceId === serviceId);
    const all = await Promise.all((await store.names('order/')).map((name) => phone.waiting(store, name)));
    for (const one of all.filter((each) => each && isIt(each)).sort((a, b) => b.at - a.at)) {
      const draft = one.draft && fromBytes(await store.unlock(one.draft));
      if (draft?.datasetId === datasetId) return { ...one.shown, ...(draft && { draft }) };
    }
    return { is: 'none' };
  }

  /** How an order stands now. Once the phone has approved it, this makes the hire. */
  async function at({ ref }) {
    const { store } = await me();
    return phone.at(store, kept(ref), async ({ sale }, { jobId, result }) => {
      const jobHash = result?.data?.jobHash;
      if (jobHash !== undefined && jobHash !== ref) throw failure('HIRE_VIEW_DIFFERS', { field: 'the order' });
      await store.put(`made/${jobId}`, { ref }); // which order it is stays, so that no other is shown for it (hire.js)
      if (sale) await store.put(`sale/${jobId}`, sale);
      return { is: 'placed', jobId };
    });
  }

  const drop = async ({ ref }) => phone.drop((await me()).store, kept(ref));

  return { look, winner, price: prices.look, order, orderSale, award, waiting, at, drop };
}
