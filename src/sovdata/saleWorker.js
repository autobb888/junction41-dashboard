// The page's side of the sale worker, which opens and seals with the Verus library away from the page.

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

const failure = ({ code, message }) => Object.assign(new Error(message), { code });

/**
 * A promise method per message of workerCore.js. It rejects with an error whose `code` is the worker's, or
 * WORKER_FAILED (the worker didn't start, or died) or STOPPED. After either of those two, start another worker.
 */
export function startSaleWorker() {
  const worker = new Worker(new URL('./sale.worker.js', import.meta.url), { type: 'module' });
  const asked = new Map();
  let lastId = 0;
  let ended = null;

  function end(code, message) {
    ended ??= failure({ code, message });
    worker.terminate();
    for (const { reject } of asked.values()) reject(ended);
    asked.clear();
  }
  worker.onerror = () => end('WORKER_FAILED', 'The worker did not start, or stopped because of an error.');
  worker.onmessage = ({ data: { id, progress, error, ...answer } }) => {
    const { resolve, reject, onProgress } = asked.get(id);
    if (progress) {
      onProgress?.(progress);
      return;
    }
    asked.delete(id);
    if (error) reject(failure(error));
    else resolve(answer);
  };

  const ask = (type) => (fields, onProgress) => new Promise((resolve, reject) => {
    if (ended) throw ended;
    lastId += 1;
    asked.set(lastId, { resolve, reject, onProgress });
    worker.postMessage({ ...fields, type, id: lastId });
  });

  return {
    load: ask('load'),
    newOneTimeKey: ask('newOneTimeKey'),
    openAnswer: ask('openAnswer'),
    roundTrip: ask('roundTrip'),
    openSale: ask('openSale'), // the one that also says how far it is
    checkSkill: ask('checkSkill'),
    stop: () => end('STOPPED', 'The worker was stopped.'),
  };
}
