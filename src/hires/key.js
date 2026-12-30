// The key of the person for their hires, one for each month: asked of their wallet, opened, and kept in this browser until they sign out.
import { failure, fetchBody, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { askForKey, checkKeyRequest, deriveWith, openKeyAnswer } from './sdk/browser-hire/index.ts';
import { fromBytes, toBytes } from './bytes.js';
import { codeOf } from './codes.js';

const REQUEST_LASTS_MS = 30 * 60_000; // by this browser's clock. When the server ends it earlier, it says so
const POLL_LIMIT_MS = 15_000;
const MOST_KEYS = 5; // of one month: more than one only for somebody with more than one wallet

/** So that the server deletes the wallet's answer now. If this doesn't arrive, it does so when the request ends. */
function forget(challengeId) {
  fetchWithin(`/v1/me/hire-key/${encodeURIComponent(challengeId)}`, { method: 'DELETE', ms: PRESS_LIMIT_MS }).catch(() => {});
}

/**
 * `me()` gives `{ person, store }`, `library()` waits until the Verus library can be used. How it stands is one of
 *   { is: 'here' }                         the key is in this browser. `isOther`: it has just come, and isn't the one that this browser had for this month
 *   { is: 'none' }                         it has to be asked for
 *   { is: 'asked', deeplink, until, … }    the wallet has to answer. `note`: why an answer didn't count; `outage`: why the server doesn't
 *                                          say how it stands; `isOthers`: another tab had asked already;
 *                                          `isAnswered`: the wallet has answered, and Junction41 still checks it
 *   { is: 'ended' }                        that request has just ended without an answer
 * each with the `number` of the month.
 */
export function createKeys({ network, me, library, locks, now }) {
  const root = (number) => `root/${number}`;
  const asked = (number) => `ask/${number}`;
  /** One at a time in all tabs of this browser. */
  const alone = (number, work) => locks.request(`j41-hires/key/${number}`, work);
  const shown = (number, { deeplink, until }) => ({ is: 'asked', number, deeplink, until });
  const without = async (store, number) => ({ is: (await store.get(root(number))) ? 'here' : 'none', number });

  /** `own()` gives the one-time key and what was asked for with it. */
  async function open(store, number, challengeId, own, sealed) {
    await library(); // before anything goes: a download that failed costs nobody a scan
    try {
      const { root: key, mark } = await openKeyAnswer({ keep: await own(), requestId: challengeId, sealed, subtle: crypto.subtle });
      const isOther = await store.change(root(number), (saved) => {
        const had = saved?.keys ?? [];
        const others = had.filter((one) => one.mark !== mark);
        return { value: { keys: [{ root: key, mark }, ...others].slice(0, MOST_KEYS) }, result: had.length > 0 && others.length === had.length };
      });
      return { is: 'here', number, ...(isOther && { isOther }) };
    } finally {
      await store.drop(asked(number));
      forget(challengeId);
    }
  }

  /** How it stands now. While the wallet has to answer, the server is asked. */
  async function look(number) {
    const { store } = await me();
    const ask = await store.get(asked(number));
    if (!ask) return without(store, number);
    let at;
    try {
      at = await fetchWithin(`/v1/me/hire-key/${encodeURIComponent(ask.challengeId)}`, { ms: POLL_LIMIT_MS });
    } catch (e) {
      if (e.status === 401) throw e;
      return { ...shown(number, ask), outage: codeOf(e.code) };
    }
    if (at.status === 'pending' && at.phoneAnswered) {
      // Its time doesn't run out while Junction41 is late: the page gives it time again before half of it is over.
      if (ask.until - now() < REQUEST_LASTS_MS / 2) await store.change(asked(number), (saved) => ({ value: saved?.challengeId === ask.challengeId ? { ...saved, until: now() + REQUEST_LASTS_MS } : saved }));
      return { ...shown(number, ask), isAnswered: true };
    }
    if (at.status === 'pending') return { ...shown(number, ask), ...(at.lastError && { note: codeOf(at.lastError) }) };
    return alone(number, async () => {
      if ((await store.get(asked(number)))?.challengeId !== ask.challengeId) return without(store, number); // another tab was first
      if (at.status === 'answered') return open(store, number, ask.challengeId, async () => fromBytes(await store.unlock(ask.keep)), at.sealed);
      await store.drop(asked(number));
      return { is: 'ended', number };
    });
  }

  /** Asks the wallet, unless the key is here or another tab has asked. `isAnother`: for the key of another wallet, beside the one that is here. */
  function ask(number, { isAnother = false } = {}) {
    return alone(number, async () => {
      const { person, store } = await me();
      const before = await store.get(asked(number));
      if (before) return { ...shown(number, before), isOthers: true };
      if (!isAnother && await store.get(root(number))) return { is: 'here', number };
      await library();
      const { body, keep } = await askForKey({ network, person, number });
      const { challengeId, deeplink, expectedSigner } = await fetchBody('/v1/me/hire-key', { method: 'POST', ...jsonBody(body), ms: PRESS_LIMIT_MS });
      try {
        if (expectedSigner !== person) throw failure('OTHER_PERSON');
        if (checkKeyRequest(deeplink, keep).requestId !== challengeId) throw failure('KEY_REQUEST_WRONG', { field: 'request' });
      } catch (e) {
        forget(challengeId);
        throw e;
      }
      const made = { challengeId, deeplink, until: now() + REQUEST_LASTS_MS, keep: await store.lock(toBytes(keep)) };
      await store.put(asked(number), made);
      return shown(number, made);
    });
  }

  // The sign-in that this worker asked for last: { challengeId, keep }. Nobody is signed in yet, so there is no store that its one-time key could lie in.
  let signIn = null;

  /** A sign-in that asks for the key too, so that both take one scan. Gives what the page has to show. */
  async function askSignIn(number) {
    signIn = null;
    await library();
    const { body, keep } = await askForKey({ network, person: null, number });
    const challenge = await fetchWithin('/auth/consent/challenge', { ...jsonBody(body), method: 'POST', ms: PRESS_LIMIT_MS });
    if (checkKeyRequest(challenge.deeplink, keep).requestId !== challenge.challengeId) throw failure('KEY_REQUEST_WRONG', { field: 'request' });
    signIn = { challengeId: challenge.challengeId, keep };
    return { challenge };
  }

  /** Once somebody is signed in with it. The wallet may have given no key: then it is asked for alone, as in every browser without one. */
  async function takeSignIn(challengeId) {
    if (signIn?.challengeId !== challengeId) return { is: 'none' };
    const { keep } = signIn;
    const { store } = await me();
    const { status, sealed } = await fetchWithin(`/v1/me/hire-key/${encodeURIComponent(challengeId)}`, { ms: POLL_LIMIT_MS });
    if (status !== 'answered') return without(store, keep.number);
    return alone(keep.number, () => open(store, keep.number, challengeId, () => keep, sealed));
  }

  async function all(number) {
    const saved = await (await me()).store.get(root(number));
    if (!saved) throw failure('NO_KEY');
    return saved.keys;
  }
  /** What the secrets of this month's hires are made with. The newest key comes first. */
  const derives = async (number) => (await all(number)).map((one) => deriveWith(crypto.subtle, one.root));
  /** The short sign of each of them, which tells one key from another and isn't secret. */
  const marks = async (number) => (await all(number)).map(({ mark }) => mark);

  return { look, ask, askSignIn, takeSignIn, derives, marks };
}
