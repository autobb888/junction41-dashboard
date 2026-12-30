import { scanAgain } from './away.js';
import { lastUse } from './lastUse.js';

const failure = ({ code, message, field }) => Object.assign(new Error(message ?? code), { code, ...(field && { field }) });

/**
 * Questions to a worker and its answers. `ask(type, fields, onProgress)` rejects with an error that has the worker's `code`, or WORKER_FAILED
 * (it didn't start, or died) or STOPPED. After either of those two, start another worker. `onEnd` hears that it came to that. A worker whose calls need
 * another sign-in first asks for it with `away` (away.js askThePage). Each message says when the page was last used, for what the worker asks by itself.
 */
export function talkTo(worker, onEnd) {
  const asked = new Map();
  let lastId = 0;
  let ended = null;

  function end(code, message) {
    ended ??= failure({ code, message });
    worker.terminate();
    for (const { reject } of asked.values()) reject(ended);
    asked.clear();
    onEnd?.();
  }
  worker.onerror = () => end('WORKER_FAILED', 'The worker did not start, or stopped because of an error.');
  worker.onmessage = ({ data: { id, progress, error, away, ...answer } }) => {
    if (away) {
      scanAgain(away).then((isDone) => worker.postMessage({ away: { no: away.no, isDone }, usedAt: lastUse() }));
      return;
    }
    const { resolve, reject, onProgress } = asked.get(id);
    if (progress) {
      onProgress?.(progress);
      return;
    }
    asked.delete(id);
    if (error) reject(failure(error));
    else resolve(answer);
  };

  return {
    ask: (type, fields, onProgress) => new Promise((resolve, reject) => {
      if (ended) throw ended;
      lastId += 1;
      asked.set(lastId, { resolve, reject, onProgress });
      worker.postMessage({ ...fields, type, id: lastId, usedAt: lastUse() });
    }),
    stop: () => end('STOPPED', 'The worker was stopped.'),
  };
}
