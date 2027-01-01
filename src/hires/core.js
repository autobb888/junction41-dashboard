// What the worker of the sealed hires does, apart from being a worker (that is hire.worker.js). It asks Junction41 itself, and the page
// gives it wishes and draws what comes back. No key, no secret of a hire and no sentence of an error goes out of it, but for the key of a rented computer: that one is a
// file for whoever pressed for it (access.js).
import { libraryFrom } from '../sovdata/library.js';
import { failure, fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { fromBytes, packed, toBytes, unpacked } from './bytes.js';
import { errorOut } from './codes.js';
import { enter as enterStore } from './keep.js';
import { createHires } from './hire.js';
import { createKeys } from './key.js';
import { createOrders } from './order.js';
import { createTry } from './tryKey.js';
import { personKeyNumber, useVerusLib as giveLibrary } from './sdk/browser-hire/index.ts';

/** `loadRaw` fetches the WebAssembly file. Returns `handle(message)`, a promise of the answer; an error is one too. */
export function createCore({ loadRaw, network, enter = enterStore, locks = globalThis.navigator?.locks, now = Date.now }) {
  const load = libraryFrom(loadRaw);
  const library = async () => giveLibrary(await load());

  let mine;
  /** Who is signed in, by the server's word and not the page's, and what this browser keeps for them. */
  const me = () => (mine ??= (async () => {
    const session = await fetchWithin('/auth/session', { ms: PRESS_LIMIT_MS });
    if (!session?.authenticated) throw failure('SIGNED_OUT');
    return { person: session.verusId, store: await enter(session.verusId) };
  })().catch((e) => { mine = undefined; throw e; }));

  const keys = createKeys({ network, me, library, locks, now });
  const orders = createOrders({ network, me, derives: keys.derives, library, locks, now });
  const hires = createHires({ network, me, derives: keys.derives, library, locks, now });
  const tried = createTry({ network, me, library, locks, now });
  /** The month whose key it is about: that of a hire, or this one. The page never says a number. */
  const monthOf = async (jobId) => (jobId ? hires.numberOf(jobId) : personKeyNumber(Math.floor(now() / 1000)));

  const handlers = {
    key: async ({ jobId }) => keys.look(await monthOf(jobId)),
    askKey: async ({ jobId, isAnother }) => keys.ask(await monthOf(jobId), { isAnother }),
    askSignIn: async () => keys.askSignIn(await monthOf()),
    signInKey: async ({ challengeId }) => keys.takeSignIn(challengeId),
    tryKey: tried.look,
    tryAsk: tried.ask,
    seller: orders.look,
    order: orders.order,
    salePrice: orders.price,
    orderSale: orders.orderSale,
    winner: orders.winner,
    award: orders.award,
    orderOf: orders.waiting,
    orderAt: orders.at,
    dropOrder: orders.drop,
    hire: hires.look,
    say: hires.say,
    sendFile: hires.putFile,
    openFile: hires.openFile,
    access: hires.access.look,
    accessFile: hires.access.openFile,
    openSale: hires.openSale,
    sold: hires.sold,
    sendBack: hires.sendBack,
    end: hires.end,
    steps: hires.steps.look,
    step: hires.steps.ask,
    stepAt: hires.steps.at,
    dropStep: hires.steps.drop,
    pauseFee: hires.steps.pauseFee,
    // What somebody types before they order. The page keeps it for this tab, and can't read it itself.
    lock: async ({ draft }) => ({ kept: packed(await (await me()).store.lock(toBytes(draft))) }),
    unlock: async ({ kept }) => {
      const { store } = await me();
      return { draft: await store.unlock(unpacked(kept)).then(fromBytes, () => null) };
    },
  };

  /** `tell(progress)`: how far a long one is. */
  return async function handle({ type, ...fields }, tell) {
    try {
      if (!Object.hasOwn(handlers, type)) throw new Error('no such message');
      return await handlers[type](fields, tell);
    } catch (e) {
      return { error: errorOut(e) };
    }
  };
}
