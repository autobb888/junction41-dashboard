// The page's side of a sign-in that brings the key of the person's hires along (key.js). The one-time key is in the memory of a worker of its own, and goes with it.
import { failure } from '../utils/fetchWithin.js';
import { signInWorker } from './hireWorker.js';

const WAITS_MS = 15_000;
const inTime = (asked) => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(failure('TOO_LATE')), WAITS_MS); });
  return Promise.race([asked, late]).finally(() => clearTimeout(timer));
};

export function createSignIn() {
  let worker = null;
  function end() {
    worker?.stop();
    worker = null;
  }
  return {
    end,
    /** What the page has to show. It fails when this can't be had, or not in time: then somebody signs in without the key. */
    async ask() {
      end();
      worker = signInWorker();
      const mine = worker;
      try {
        return (await inTime(mine.ask('askSignIn'))).challenge;
      } catch (problem) {
        mine.stop();
        throw problem;
      }
    },
    /** Once somebody is signed in with it: whether their key is here now. Never fails, for they are signed in either way. */
    async take(challengeId) {
      try {
        return (await inTime(worker.ask('signInKey', { challengeId }))).is === 'here';
      } catch {
        return false;
      } finally {
        end();
      }
    },
  };
}
