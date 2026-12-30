/**
 * When somebody last used this website in this browser, in any of its tabs. A page that stands open asks Junction41 things by itself, and that isn't somebody
 * being there: with each call it says for how long nobody was. An hour after the last use Junction41 wants the phone again for what changes something (away.js).
 *
 * Use is what only a person does. `scroll` isn't in the list, for a chat also moves to its last message by itself.
 */
const BY_HAND = ['keydown', 'input', 'pointerdown', 'click', 'wheel', 'touchstart', 'touchmove'];
const KEPT = 'j41-used'; // in localStorage, for the other tabs. Only the time.
const WRITE_MS = 5_000;
const SAY_MS = 30_000; // sooner than that it counts as now
const TELL_MS = 5 * 60_000;

let usedAt = 0; // in this tab
let writtenAt = 0;
let toldAt = 0; // the last use that Junction41 has heard of
let tell = null;

/** Nothing has happened later than now: the clock was set back. */
const past = (at) => (at <= Date.now() ? at : 0);
function kept() {
  try { return Number(localStorage.getItem(KEPT)); } catch { return 0; } // blocked, or this is a worker
}
export const lastUse = () => Math.max(past(usedAt), past(kept()));

function used() {
  usedAt = Date.now();
  if (Math.abs(usedAt - writtenAt) >= WRITE_MS) {
    writtenAt = usedAt;
    try { localStorage.setItem(KEPT, usedAt); } catch { /* each tab knows of itself */ }
  }
  if (usedAt - toldAt >= TELL_MS) {
    toldAt = usedAt;
    tell?.();
  }
}

/** Notes from now on when somebody uses this page. Whoever has just opened it is there. */
export function watchUse(page) {
  toldAt = Date.now(); // what it asks when it is opened says it
  used();
  for (const what of BY_HAND) page.addEventListener(what, ({ isTrusted }) => { if (isTrusted) used(); }, { capture: true, passive: true });
}

/** `ask` runs when somebody uses the page and Junction41 hasn't heard of any use for five minutes. Null: nobody is signed in. */
export function tellOfUse(ask) { tell = ask; }

/** For a worker, which sees no use: what the page says of the last one. */
export function hearUse(at) { usedAt = Math.max(usedAt, at ?? 0); }

/** The options of a call that is sent now. Only one that brings the sign-in with it says for how many seconds nobody has used the page. */
export function withUse(options) {
  if (options.credentials !== 'include') return options;
  toldAt = lastUse();
  const unused = Date.now() - toldAt;
  if (unused < SAY_MS) return options;
  const headers = new Headers(options.headers);
  headers.set('X-J41-Unused', String(Math.floor(unused / 1000)));
  return { ...options, headers };
}
