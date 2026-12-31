// How the parts of a purchase come from Junction41, one by one: a line that breaks is tried again, and a part counts only with the size and the fingerprint that the
// seller's list names.
//
// What goes wrong here is the line or Junction41, and never the seller: DOWNLOAD_BROKE, PART_DAMAGED, RATE_LIMITED, REFUSED, UNAUTHORIZED.
import { sha256 } from '@noble/hashes/sha2.js';
import { apiFetch } from '../utils/api.js';
import { SealError, toHex } from './shared/index.ts';

const STALL_MS = 30_000;
/** What broke is asked for again three times, after these pauses. */
const PAUSES_MS = [1_000, 4_000, 15_000];
const LONGEST_PAUSE_MS = 60_000;
const NEWS_MS = 1_000;

/** For an error that may be gone a moment later. `after`: the pause that Junction41 asks for, in ms. */
const passing = (error, after) => Object.assign(error, { passes: true, after });

/** Why Junction41 doesn't hand it over. REFUSED has its own words for it. */
async function refusal(res) {
  const says = (await res.json().catch(() => null))?.error?.message;
  if (res.status === 401) return new SealError('UNAUTHORIZED', 'The session has ended.');
  if (res.status === 429) {
    const seconds = Number(res.headers.get('retry-after')); // a page of another origin may not be allowed to read it
    return passing(new SealError('RATE_LIMITED', 'Too many requests.'), seconds > 0 ? Math.min(seconds * 1000, LONGEST_PAUSE_MS) : undefined);
  }
  if (!says) return passing(new SealError('DOWNLOAD_BROKE', `HTTP ${res.status}`));
  const error = new SealError('REFUSED', says);
  return res.status >= 500 ? passing(error) : error;
}

/** What `read` makes of the answer. It is given up when nothing comes for 30 seconds; `goesOn` says that something did. */
async function fetchOnce(path, read) {
  const limit = new AbortController();
  let timer;
  const goesOn = () => {
    clearTimeout(timer);
    timer = setTimeout(() => limit.abort(), STALL_MS);
  };
  goesOn();
  try {
    const res = await apiFetch(path, { retry429: false, cache: 'no-store', signal: limit.signal });
    if (!res.ok) throw await refusal(res);
    return await read(res, goesOn);
  } catch (e) {
    throw e instanceof SealError ? e : passing(new SealError('DOWNLOAD_BROKE', 'The download broke off.'));
  } finally {
    clearTimeout(timer);
    limit.abort(); // what is left of an answer that nobody reads on
  }
}

/** `read` makes of an answer what is wanted. What broke is asked for again. */
export async function fetchAgain(path, { read, begins = () => {} }) {
  for (let again = 0; ; again += 1) {
    begins();
    try {
      return await fetchOnce(path, read);
    } catch (e) {
      if (!e.passes || again === PAUSES_MS.length) throw e;
      await new Promise((go) => { setTimeout(go, e.after ?? PAUSES_MS[again]); });
    }
  }
}

/** One part, with the size and the fingerprint that the manifest says. */
async function fetchPart(path, { part: { bytes, sha256: hash }, onBytes }) {
  const part = new Uint8Array(bytes); // here, because no room for it isn't a download that broke off
  let cameWrong = false;
  async function read(res, goesOn) {
    const body = res.body.getReader();
    let here = 0;
    for (;;) {
      const { done, value } = await body.read();
      if (done) break;
      goesOn();
      here += value.length;
      if (here > bytes) break;
      part.set(value, here - value.length);
      onBytes(here);
    }
    if (here < bytes) throw new Error('It ended too early.');
    if (here === bytes && toHex(sha256(part)) === hash) return part;
    const damaged = new SealError('PART_DAMAGED', 'A part did not arrive as it was stored.');
    if (cameWrong) throw damaged;
    cameWrong = true;
    throw passing(damaged);
  }
  return fetchAgain(path, { read, begins: () => onBytes(0) });
}

/**
 * All the parts that `list` names, in its order. `tell` gets { part, of, done }: how many are here, of how many, and how much of all the bytes, from 0 to 1. It hears
 * that at each new try, and at least every second in which something comes: whoever waits for it can tell a weak line from one that is dead.
 *
 * `here`: the parts that have come, by their fingerprints. When the line broke they stay in it, for the next time.
 */
export async function fetchParts({ jobId, deliveryNumber, list }, tell, here) {
  const of = list.length;
  const total = list.reduce((sum, { bytes }) => sum + bytes, 0);
  let before = 0;
  for (const [no, part] of list.entries()) {
    let said;
    const onBytes = (bytes) => {
      const at = performance.now();
      const done = (before + bytes) / total;
      if (bytes > 0 && done - said.done < 0.01 && at - said.at < NEWS_MS) return;
      said = { at, done };
      tell({ part: no, of, done });
    };
    if (!here.has(part.sha256)) here.set(part.sha256, await fetchPart(`/v1/jobs/${jobId}/sealed/${deliveryNumber}/parts/${no + 1}`, { part, onBytes }));
    before += part.bytes;
  }
  tell({ part: of, of, done: 1 });
  return list.map(({ sha256: hash }) => here.get(hash));
}
