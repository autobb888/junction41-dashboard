// What the worker of the sealed hires does, apart from being a worker (that is hire.worker.js). It asks Junction41 itself, and the page
// gives it wishes and draws what comes back. No key, no secret of a hire and no sentence of an error goes out of it.
import { libraryFrom } from '../sovdata/library.js';
import { failure, fetchWithin, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { errorOut } from './codes.js';
import { enter as enterStore } from './keep.js';
import { createKeys } from './key.js';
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
  const thisMonth = () => personKeyNumber(Math.floor(now() / 1000));

  const handlers = {
    key: () => keys.look(thisMonth()),
    askKey: ({ isAnother }) => keys.ask(thisMonth(), { isAnother }),
  };

  return async function handle({ type, ...fields }) {
    try {
      if (!Object.hasOwn(handlers, type)) throw new Error('no such message');
      return await handlers[type](fields);
    } catch (e) {
      return { error: errorOut(e) };
    }
  };
}
