// The page's side of the worker of the sealed hires: one for the whole tab, because it holds the keys.
import { browserProblem } from '../sovdata/saleWorker.js';
import { talkTo } from '../utils/talkToWorker.js';

let running = null;

/** A question to the worker (core.js has them all), which starts with the first one. */
export function askHires(type, fields, onProgress) {
  running ??= talkTo(new Worker(new URL('./hire.worker.js', import.meta.url), { type: 'module' }), () => { running = null; });
  return running.ask(type, fields, onProgress);
}

/** Ends it, with every key in it: somebody signs out, or somebody else signed in. */
export function stopHires() {
  running?.stop();
}

/** What this browser lacks for a sealed hire, or null. */
export const hireProblem = () => browserProblem() ?? (globalThis.navigator?.locks ? null : 'no-locks');
