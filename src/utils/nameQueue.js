// The names of addresses, asked for together: Junction41 takes few of these questions in a minute, and a page draws the same addresses again and again.
const TOGETHER_MS = 50; // what one screen wants comes in one question
const MOST = 50; // so many addresses it takes in one
const REST_MS = 3 * 60_000;
const REFUSED_MS = 60_000;

/**
 * `want(address)` can be called at each redraw: an address is on its way once, and one for which no name came back is asked for again only after some
 * minutes. After a 429 nothing is asked for as long as Junction41 says, or a minute, and then all that is open goes at once.
 *
 * `ask(addresses)` gives the response, `onNames({ address: name })` gets what is in it. It asks nothing before start() and after stop().
 */
export function createNameQueue({ ask, onNames }) {
  const open = new Set();
  const rests = new Map(); // address → until when it isn't asked for: without an end while it is on its way
  let timer = null, isRunning = false, freeAt = 0;

  function plan() {
    clearTimeout(timer);
    timer = isRunning && open.size > 0 ? setTimeout(send, Math.max(TOGETHER_MS, freeAt - Date.now())) : null;
  }

  async function send() {
    const some = [...open].slice(0, MOST);
    for (const address of some) { open.delete(address); rests.set(address, Infinity); }
    plan();
    const res = await ask(some).catch(() => null);
    if (res?.status === 429) {
      const seconds = Number(res.headers.get('retry-after'));
      freeAt = Date.now() + (seconds > 0 ? seconds * 1000 : REFUSED_MS);
      for (const address of some) { rests.delete(address); open.add(address); }
      plan();
      return;
    }
    const names = res?.ok ? (await res.json().catch(() => null))?.data : null;
    for (const address of some) rests.set(address, Date.now() + REST_MS);
    if (names) onNames(names);
  }

  return {
    want(address) {
      if (open.has(address) || Date.now() < (rests.get(address) ?? 0)) return;
      open.add(address);
      if (!timer) plan();
    },
    start() { isRunning = true; plan(); },
    stop() { isRunning = false; plan(); },
  };
}
