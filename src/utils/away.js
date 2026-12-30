import { pressedBefore } from './lastPress.js';
import { hearUse, withUse } from './lastUse.js';

/**
 * Somebody who was away for more than an hour still reads and writes in chats here. For everything else Junction41 answers SESSION_NOT_FRESH until they have
 * signed in again. Then the sign-in window opens by itself, takes only the same VerusID (context/AuthContext.jsx), and what was pressed is sent once more. So
 * no page has to know of it, and what is typed in one stays.
 *
 * Whoever presses something at a computer that was left alone need not be the one who scans later. So the window says what is done after the scan and can let
 * go of it (components/AfterTheScan.jsx), and what was pressed long before the scan isn't sent at all.
 */
export const NOT_FRESH = 'SESSION_NOT_FRESH';
export const AWAY = 'You were away for a while. Scan once to go on.';
/** Why something that was pressed wasn't sent, although they have signed in again. */
export const PRESSED_LONG_AGO = { code: 'PRESSED_LONG_AGO', message: 'That was a while ago, so nothing was sent. Press it again if you still want it.' };
const NOT_WANTED = { code: 'NOT_WANTED', message: 'You chose not to do this, so nothing was sent.' };
/** What a page says of a call that was refused for this, by the code. */
export const AWAY_WORDS = { [NOT_FRESH]: AWAY, [PRESSED_LONG_AGO.code]: PRESSED_LONG_AGO.message, [NOT_WANTED.code]: NOT_WANTED.message };
const LIMIT_MS = 30_000;
const SOON_MS = 3 * 60_000;

let openWindow = null;
let scan = null; // one window for everything that waits
let signedInAt = 0;
let isClosed = false;

let waiting = []; // { isRead, name, at, answer }
const hearers = new Set();
function setWaiting(now) {
  waiting = now;
  for (const hear of hearers) hear();
}
/** For useSyncExternalStore: what waits for the scan. `name`: the button that was pressed, or null. `at`: when it began to wait. */
export const whatWaits = () => waiting;
export function onWaiting(hear) {
  hearers.add(hear);
  return () => hearers.delete(hear);
}

/** Is it sent if the phone answers at `scannedAt`? What is only read harms nobody. */
export const isSoon = ({ isRead, at }, scannedAt) => isRead || (at <= scannedAt && scannedAt - at < SOON_MS);

/** Nothing that was pressed is sent. The window stays for the sign-in. */
export function letGo() {
  const pressed = waiting.filter(({ isRead }) => !isRead);
  setWaiting(waiting.filter(({ isRead }) => isRead));
  for (const { answer } of pressed) answer(NOT_WANTED);
}

/** `open()` shows the sign-in window. It resolves to when the phone of the one who is signed in here has answered, or false when they didn't sign in again. */
export function setScan(open) {
  openWindow = open;
  isClosed = false;
}

/** Whoever closed the window has pressed something that asks for it again. */
export const askAnew = () => { isClosed = false; };

/**
 * For what was refused: true to send it once more, false to leave it at that, or the refusal that the page gets instead. What a page reads by itself doesn't
 * open the window again after somebody has closed it.
 */
export async function scanAgain({ isRead, sentAt }) {
  if (sentAt < signedInAt) return isSoon({ isRead, at: sentAt }, signedInAt) || PRESSED_LONG_AGO; // it was under way while they signed in
  if (!openWindow || (isRead && isClosed)) return false;
  const answered = new Promise((answer) => { setWaiting([...waiting, { isRead, name: pressedBefore(sentAt), at: Date.now(), answer }]); });
  scan ??= openWindow().catch(() => false).then((scannedAt) => {
    scan = null;
    isClosed = !scannedAt;
    if (scannedAt) signedInAt = Date.now();
    const waited = waiting;
    setWaiting([]);
    for (const one of waited) one.answer(Boolean(scannedAt) && (isSoon(one, scannedAt) || PRESSED_LONG_AGO));
  });
  return answered;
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
export function watchFetch(at, ask = scanAgain) {
  const bare = at.fetch.bind(at);
  const send = (url, options) => bare(url, withUse(options));
  at.fetch = async (url, options = {}) => {
    const sentAt = Date.now();
    const res = await send(url, options);
    if (options.isQuiet || !await isAway(res)) return res;
    const isRead = ['GET', undefined].includes(options.method);
    const may = await ask({ isRead, sentAt });
    if (may === true) return send(url, anew(options));
    return may ? new Response(JSON.stringify({ error: may }), { status: 403, headers: { 'Content-Type': 'application/json' } }) : res;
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
    asked.get(away.no)(away.may);
    asked.delete(away.no);
    return true;
  };
}
