// What the person signs on their phone, by way of Junction41: an order, or a later step of a hire. No link goes out before it was held against what
// this browser asked for. A request that waits is kept, so that another tab, or this one after it was loaded again, goes on with it.
import { failure, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin.js';
import { READS } from '../utils/reads.js';
import { codeOf } from './codes.js';

const RAIL = '/v1/jobs/sealed-consent';
const POLL_LIMIT_MS = 15_000;
const TOLD_MS = 15 * 60_000;
const ASKED_MS = 24 * 3_600_000; // as long as Junction41 says what became of one, for a tab that slept
const SAVING_MS = 60_000;
const RAN_OUT = { is: 'ended', isSure: true }; // one that ran out never goes on there

/** Why an answer that Junction41 had to keep didn't count, if one didn't. */
const refusedIn = ({ answerRefused }) => answerRefused && { answerRefused: codeOf(answerRefused) };
/** It can't be done now, and the request stands. PAYMENT_NOT_MINED: a payment has lost its block since the phone approved it. */
const isTrouble = ({ code, status }) => code === 'UNREACHABLE' || code === 'PAYMENT_NOT_MINED' || status === 429 || status >= 500;

/**
 * Who the two are, as the page shows it beside the code and as the phone's lines say it. Something that Junction41 doesn't say stays missing: then no line can be
 * made of it, and nothing is asked. `kind`: what is hired, as this browser read it and not as Junction41 says it.
 */
const aboutOf = (given, kind) => given && { sellerName: given.sellerName, buyerName: given.buyerName, runBy: given.runBy, warning: given.warning, kind };

/** `check(deeplink, about)` is one of the SDK's: it throws where the request isn't the one, and else gives the lines. */
function held(check, deeplink, about) {
  try { return check(deeplink, about).lines; } catch (e) { throw e.code === 'HIRE_VALUE' ? failure('SIGN_REQUEST_WRONG', { field: e.field }) : e; }
}

/**
 * A request has a name in the store, and stands as one of
 *   { is: 'asked', deeplink, lines, about, … }   the phone has to approve it. `outage`: why Junction41 doesn't say how it stands, or can't do it now;
 *                                                `isAnswered`: a phone has answered, and Junction41 still checks it;
 *                                                `answerRefused`: the code why such an answer didn't count, and the request stands;
 *                                                `isSaving`: it is approved and done, and Junction41 couldn't store the review beside it yet
 *   { is: 'refused', code }                      it can't be done any more, and nothing was
 *   { is: 'ended', isSure: true }                it ran out before it was finished, whether the phone approved it or not: nothing came of it, Junction41 says. `answerRefused` too
 *   { is: 'ended' }                              it isn't here any more, and this browser can't say what came of it
 *   { is: 'dropped' }                            the person took it back before it was done, so nothing comes of it
 *   or what `done` made of it.
 */
export function createPhone({ locks, now }) {
  const shown = ({ page, deeplink, lines, about, savingSince }) => ({ is: 'asked', ...page, deeplink, lines, about, ...(savingSince && { isSaving: true }) });

  /** `kind`: what is hired. `page` goes to the page each time, `rest` stays here. Null: this very text was signed and done before. */
  async function ask(store, name, { body, kind, reads = READS, check, page, rest }) {
    const asking = jsonBody(body);
    const headers = { ...asking.headers, 'X-J41-Reads': reads };
    const given = await fetchWithin(`${RAIL}/challenge`, { method: 'POST', ...asking, headers, ms: PRESS_LIMIT_MS });
    if (body.jobId && !given.challengeId) return null;
    if (!given.deeplink) throw failure('SIGN_REQUEST_WRONG', { field: 'request' });
    const about = aboutOf(given.about, kind);
    const { challengeId, deeplink } = given;
    const made = { ...rest, page, reads, challengeId, deeplink, lines: held(check, deeplink, about), about, at: now(), until: now() + ASKED_MS };
    await store.put(name, made);
    return shown(made);
  }

  /**
   * How it stands now. Once the phone has approved it, this does what was signed. `done(kept, { jobId, result })` gives what is said of it from then on.
   * `beside(kept)`: what goes along only then, because Junction41 shall not have it before; or null.
   */
  async function at(store, name, done, beside = () => null) {
    const one = await store.get(name);
    if (!one) return { is: 'ended' };
    if (one.end) return one.end;
    try {
      const is = await fetchWithin(`${RAIL}/status/${encodeURIComponent(one.challengeId)}`, { ms: POLL_LIMIT_MS });
      if (is.status === 'completed') return await finish(store, name, one, done, is);
      if (is.status === 'refused') return await gone(store, name, one, { is: 'refused', code: codeOf(is.code) });
      if (is.status === 'expired') return await gone(store, name, one, { ...RAN_OUT, ...refusedIn(is) });
      if (is.status !== 'awaiting_confirm') return { ...shown(one), ...(is.phoneAnswered && { isAnswered: true }), ...refusedIn(is) };
      return await locks.request(`j41-hires/${name}`, () => confirm(store, name, one, done, beside));
    } catch (e) {
      if (isTrouble(e)) return { ...shown(one), outage: codeOf(e.code) };
      if (e.code === 'EXPIRED') return gone(store, name, one, RAN_OUT);
      if (e.status === 404) return gone(store, name, one, { is: 'ended' });
      throw e;
    }
  }

  async function confirm(store, name, { challengeId }, done, beside) {
    const one = await store.get(name);
    if (one?.end) return one.end; // another tab was first
    if (one?.challengeId !== challengeId) return { is: 'ended' }; // it isn't here any more, or another one has its name
    const its = await beside(one);
    const given = its && jsonBody(its);
    await store.put(name, { ...one, isSent: true });
    let made;
    try {
      made = await fetchWithin(`${RAIL}/confirm/${encodeURIComponent(challengeId)}`, { method: 'POST', ...given, headers: { ...given?.headers, 'X-J41-Reads': one.reads }, ms: PRESS_LIMIT_MS });
    } catch (e) {
      if (isTrouble(e) || [401, 404].includes(e.status) || e.code === 'EXPIRED') throw e;
      if (e.code === 'CHALLENGE_USED' || e.code === 'NOT_READY') return shown(one); // the next look says what became of it
      return gone(store, name, one, { is: 'refused', code: codeOf(e.code) });
    }
    return finish(store, name, one, done, made);
  }

  /** What became of it stays for a moment, for a tab that slept. */
  const over = (end) => ({ end, until: now() + TOLD_MS });
  async function finish(store, name, one, done, made) {
    const savingSince = one.savingSince ?? now();
    if (made.review?.state === 'pending' && now() < savingSince + SAVING_MS) { // the next question stores it, once the node is back
      const saving = { ...one, savingSince };
      await store.put(name, saving);
      return shown(saving);
    }
    const end = await done(one, made).catch(async (e) => { await store.drop(name); throw e; });
    await store.put(name, over(end));
    return end;
  }
  /** Only this request goes: another one can have its name by now. */
  const gone = (store, name, { challengeId }, how) => store.change(name, (saved) => ({ value: saved?.challengeId === challengeId ? over(how) : saved, result: how }));

  /** The person takes it back: nobody confirms it any more, whatever the phone does. Unless it was done first, or was sent and this browser doesn't know what came of it. */
  const drop = (store, name) => locks.request(`j41-hires/${name}`, () => store.change(name, (saved) => {
    if (!saved || saved.end) return { value: saved, result: saved?.end ?? { is: 'ended' } };
    const end = { is: saved.isSent ? 'ended' : 'dropped' };
    return { value: over(end), result: end };
  }));

  /** The one under this name of which nobody here knows yet how it ended, or null. Its time can be over: whoever finds it asks at once how it stands. */
  const waiting = async (store, name) => { const one = await store.get(name); return one?.challengeId ? { ...one, shown: shown(one) } : null; };

  return { ask, at, drop, waiting };
}
