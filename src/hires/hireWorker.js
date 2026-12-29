// The page's side of the worker of the sealed hires: one for the whole tab, because it holds the keys.
import { browserProblem } from '../sovdata/saleWorker.js';
import { talkTo } from '../utils/talkToWorker.js';

let running = null;

function start() {
  try { return new Worker(new URL('./hire.worker.js', import.meta.url), { type: 'module' }); } catch { throw Object.assign(new Error('no-worker'), { code: 'no-worker' }); }
}

/** A question to the worker (core.js has them all), which starts with the first one. What goes wrong is a promise that fails, and never thrown at who asks. */
export async function askHires(type, fields, onProgress) {
  running ??= talkTo(start(), () => { running = null; });
  return running.ask(type, fields, onProgress);
}

/** Ends it, with every key in it: somebody signs out, or somebody else signed in. */
export function stopHires() {
  running?.stop();
}

/** What this browser lacks for a sealed hire, or null. */
export const hireProblem = () => browserProblem() ?? (globalThis.navigator?.locks ? null : 'no-locks');
