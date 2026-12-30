import { hearUse, withUse } from './lastUse.js';

/**
 * Somebody who was away for more than an hour still reads and writes in chats here. For everything else Junction41 answers SESSION_NOT_FRESH until they have
 * signed in again. Then the sign-in window opens by itself, takes only the same VerusID (context/AuthContext.jsx), and what was pressed is sent once more. So
 * no page has to know of it, and what is typed in one stays.
 */
export const NOT_FRESH = 'SESSION_NOT_FRESH';
export const AWAY = 'You were away for a while. Scan once to go on.';
const LIMIT_MS = 30_000;

let openWindow = null;
let waiting = null; // one window for everything that waits
let scannedAt = 0;
let isClosed = false;

/** `open()` shows the sign-in window. It resolves to whether the one who is signed in here has signed in again. */
export function setScan(open) {
  openWindow = open;
  isClosed = false;
}

/** Whoever closed the window has pressed something that asks for it again. */
export const askAnew = () => { isClosed = false; };

/** For what was refused: whether to send it once more. What a page reads by itself doesn't open the window again after somebody has closed it. */
export async function scanAgain({ isRead, sentAt }) {
  if (sentAt < scannedAt) return true; // it was under way while they signed in
  if (!openWindow || (isRead && isClosed)) return false;
  waiting ??= openWindow().catch(() => false).then((isDone) => {
    waiting = null;
    isClosed = !isDone;
    if (isDone) scannedAt = Date.now();
    return isDone;
  });
  return waiting;
}

/** Did Junction41 refuse this because they were away? */
export const isAway = async (res) => res.status === 403 && (await res.clone().json().catch(() => null))?.error?.code === NOT_FRESH;

/** A call gives up after a time, and a scan takes longer than that. */
function anew({ signal, ...options }) {
  if (!signal) return options;
  const limit = new AbortController(); // not AbortSignal.timeout: an older browser has none
  setTimeout(() => limit.abort(), LIMIT_MS); // it runs on until the body is read, which only the page knows
  return { ...options, signal: limit.signal };
}

/**
 * Every call of this page or worker goes through here from now on, and says when nobody has used the page (lastUse.js). `isQuiet` in its options: nobody
 * pressed for it, so no window opens.
 */
export function watchFetch(at, scan = scanAgain) {
  const bare = at.fetch.bind(at);
  const send = (url, options) => bare(url, withUse(options));
  at.fetch = async (url, options = {}) => {
    const sentAt = Date.now();
    const res = await send(url, options);
    if (options.isQuiet || !await isAway(res)) return res;
    const isRead = ['GET', undefined].includes(options.method);
    return await scan({ isRead, sentAt }) ? send(url, anew(options)) : res;
  };
}

/**
 * The same in a worker, which has no window and sees no use: the page is asked, and says with each message when it was last used (talkToWorker.js). Gives a
 * function that takes what the page says, and says whether that was its answer to this.
 */
export function askThePage(worker) {
  const asked = new Map();
  let no = 0;
  watchFetch(worker, (which) => new Promise((resolve) => {
    no += 1;
    asked.set(no, resolve);
    worker.postMessage({ away: { ...which, no } });
  }));
  return ({ away, usedAt }) => {
    hearUse(usedAt);
    if (!away) return false;
    asked.get(away.no)(away.isDone);
    asked.delete(away.no);
    return true;
  };
}
