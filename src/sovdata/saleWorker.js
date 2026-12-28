// The page's side of the sale worker, which opens and seals with the Verus library away from the page.
import { talkTo } from '../utils/talkToWorker.js';

/** An older browser starts a module as an ordinary script, which fails. It also never reads `type`. */
function knowsModuleWorkers() {
  let read = false;
  try {
    new Worker('https://[', { get type() { read = true; return 'module'; } });
  } catch { /* always: that is no address, so nothing starts */ }
  return read;
}

/** What this browser lacks to run the worker, or null. */
export function browserProblem() {
  if (typeof Worker === 'undefined' || !knowsModuleWorkers()) return 'no-worker';
  if (typeof WebAssembly === 'undefined') return 'no-wasm';
  if (!globalThis.crypto?.subtle) return 'no-subtle';
  return null;
}

/** A promise method per message of workerCore.js (utils/talkToWorker.js says how they fail). */
export function startSaleWorker() {
  const { ask, stop } = talkTo(new Worker(new URL('./sale.worker.js', import.meta.url), { type: 'module' }));
  const asks = (type) => (fields, onProgress) => ask(type, fields, onProgress);
  return {
    load: asks('load'),
    newOneTimeKey: asks('newOneTimeKey'),
    openAnswer: asks('openAnswer'),
    roundTrip: asks('roundTrip'),
    openSale: asks('openSale'), // the one that also says how far it is
    checkSkill: asks('checkSkill'),
    stop,
  };
}
