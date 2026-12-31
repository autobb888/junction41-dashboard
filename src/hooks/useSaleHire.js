// The hire of a dataset, once there is an order: Junction41 makes a request of it, the phone approves that, and this
// browser confirms it. Only then is there a job. An approval counts once and for ten minutes, and an answer can be lost on
// the way. So nothing is sent twice without asking Junction41 first what became of it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PHONE_POLL_MS } from '../utils/actionPhone';
import { datasetRefusalText, hireGoesBackTo, isSoldAs } from '../utils/datasetForm';
import { failure, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { forgetKey, recall, recallUnder, refusalText, remember } from '../utils/saleKey';
import { safeWalletDeeplink } from '../utils/walletDeeplink';
import { READS } from '../utils/reads';
import { readDataset } from './useDatasets';
import { afterRefused } from '../utils/phoneAnswer';

const REQUEST_LASTS_MS = 10 * 60_000;
const AT_LEAST_MS = 2 * 60_000; // what Junction41 leaves for the confirmation, when its own check of the approval was late
const POLL_LIMIT_MS = 15_000;
const SETTLED_AFTER_MS = 10_000; // a hire is written in far less, once its approval is used

const AGAIN = 'Continue with your wallet again.';
const TAKEN_BACK = 'The request to your phone is taken back, so nothing was ordered.';
const ENDED = `This request has ended: it lasts 10 minutes, and nothing was ordered. If you did approve it, the approval came too late, or another hire was started in this browser after it. ${AGAIN}`;
const RAN_OUT = `Your approval has run out: it counts for 10 minutes, and nothing was ordered. ${AGAIN}`;
const TAKEN = `Another hire was started in this browser after this one, perhaps in another tab, so your approval does not count any more. Nothing was ordered. ${AGAIN}`;
const USED_UP = 'Your approval was used up, and Junction41 does not say that the hire was made. Approve it once more: if it was made after all, you come to that one, and nothing is bought twice.';
const NOT_THROUGH = 'The hire did not get through. Your approval still counts: confirm it again, now or in a minute.';

/** What this page says better than the server. */
const WORDS = { UNREACHABLE: refusalText('UNREACHABLE'), BAD_LINK: refusalText('BAD_LINK'), EXPIRED: RAN_OUT, NOT_FOUND: RAN_OUT };

const SEND_AGAIN = 'There was no clear answer. Send it again, now or in a minute: the same signed order is never made twice.';

const isOver = (request) => Date.now() >= request.endsAt;
/** This browser can't use the approval. After its ten minutes that says nothing of another hire: the cookie for it is gone too. */
const notOurs = (request) => (isOver(request) ? RAN_OUT : TAKEN);

/** Refused before the approval counted, or perhaps not refused at all: the status of the request tells. */
const isUnclear = ({ status, code }) => !status || status >= 500 || ['ALREADY_USED', 'NOT_READY', 'RATE_LIMITED', 'UNAUTHORIZED'].includes(code);

const IDLE = { phase: 'idle', request: null, says: null };

const datasetOf = (order) => JSON.parse(order).datasetTerms.dataset;

/**
 * `order` is the body of POST /v1/jobs/consent/challenge, or null while there is nothing to order. Another order has nothing
 * of the one before; the same one again goes on where it was, also after a reload. But a hire from this `seller` that was
 * confirmed without a clear answer comes before any order: there is no other until it is settled what became of it.
 *
 *   phase    idle → asking → waiting → approved → confirming; or checking, when it is not clear what became of the hire. With a
 *            command: idle → sending
 *   request  {challengeId, deeplink, endsAt} from waiting on
 *   says     why it goes on here: a refusal, a lost answer, a request that ended. `unpaid`: too many orders are not paid yet
 *   outage   a code, while Junction41 doesn't say how the request stands
 *   isAnswered  a phone has answered, and Junction41 still checks that; `answerRefused`: the code why such an answer didn't count
 *   earlier  while checking: the dataset of the hire that is asked about, when that is not the `order`
 *
 * `isSkill`: the order is for a skill, not for a dataset.
 *
 * `onBack({error})` or `({now})`: not for this price, or not for this dataset as it is `now`. `onNewKey(says)`: not with this
 * key. `onJob(job, {existing, datasetId})`: there is a job; `existing` when the buyer had it open before. `onEarlier(says)`:
 * the `earlier` hire was not made, and the window can go on.
 */
export default function useSaleHire({ seller, order, isSkill = false, onBack, onNewKey, onJob, onEarlier }) {
  const { user, refreshUser } = useAuth();
  const orders = `${user?.verusId}/order/${seller}`;
  const onScreen = order && JSON.stringify(order);

  /** `of`: the order that this is about, as text. */
  function recalled() {
    const { of, phase, request } = recallUnder(orders).find((kept) => kept.phase === 'checking') ?? (order && recall(`${orders}/${order.datasetTerms.dataset}`)) ?? {};
    return phase === 'checking' || (of && of === onScreen) ? { ...IDLE, of, phase, request } : { ...IDLE, of: onScreen };
  }
  const place = `${orders} ${onScreen}`;
  const [state, setState] = useState(recalled);
  const [stateOf, setStateOf] = useState(place);
  if (stateOf !== place) { // React draws again at once, so nothing of the one before shows with another order
    setStateOf(place);
    setState(recalled());
  }
  const turn = useRef(0); // what an older turn still brings is dropped
  function nextTurn() {
    turn.current += 1;
    return turn.current;
  }
  useLayoutEffect(() => () => { nextTurn(); }, [place]); // with the drawing itself, or it ends what a quick press has started

  /** The next phase, also for a page that is loaded again. One that was confirming then has to ask what came of it. */
  function go(next, of = onScreen) {
    setState({ ...IDLE, of, ...next });
    const name = `${orders}/${datasetOf(of)}`;
    if (next.request) remember(name, { of, phase: next.phase === 'confirming' ? 'checking' : next.phase, request: next.request });
    else forgetKey(name);
  }

  function finish(job, existing) {
    nextTurn();
    go({}, state.of);
    onJob(job, { existing, datasetId: datasetOf(state.of) });
  }

  /** `at`: the request it is about, if there was one already. */
  function refused({ code, says }, at) {
    // This code also stands for a request that is not well formed. Only terms that don't fit the dataset are the question's.
    const ofTerms = code !== 'VALIDATION_ERROR' || says?.startsWith('datasetTerms');
    const error = { code: ofTerms ? code : null, message: code === 'CLAIM_MISMATCH' ? notOurs(at) : WORDS[code] ?? says };
    const to = hireGoesBackTo(error.code);
    go({ says: to ? null : datasetRefusalText(error), unpaid: code === 'TOO_MANY_UNPAID_SALES' });
    if (to === 'price') onBack({ error });
    if (to === 'key') onNewKey(datasetRefusalText(error));
    if (['BUYER_MISMATCH', 'SALE_NUMBER_UNKNOWN'].includes(code)) refreshUser(); // perhaps somebody else signed in, in another tab
  }

  /** The dataset is read again before each press that counts. False when nothing is to be sent; `back` is where this was. */
  async function isStillSold(mine, back) {
    const { dataset: now, gone } = await readDataset(order.sellerVerusId, order.datasetTerms.dataset, isSkill);
    if (mine !== turn.current) return false;
    if (now && now.serviceId === order.serviceId && isSoldAs(now, order.datasetTerms)) return true;
    if (now || gone) {
      go({});
      onBack(gone ? { error: { code: 'DATASET_NOT_FOUND' } } : { now });
    } else go({ ...back, says: 'Junction41 could not check the price of this dataset, so nothing was sent. Try again.' });
    return false;
  }

  /** `hasSovguard`: the buyer's account asks for Junction41's SovGuard on what comes in, so the order has it. */
  async function start({ hasSovguard = false } = {}) {
    const mine = nextTurn();
    go({ phase: 'asking' });
    if (!await isStillSold(mine, {})) return;
    try {
      const made = await fetchWithin('/v1/jobs/consent/challenge', { ...jsonBody(hasSovguard ? { ...order, sovguardEnabled: true } : order), method: 'POST', ms: PRESS_LIMIT_MS });
      if (mine !== turn.current) return;
      if (made.existing) {
        finish(made.job, true);
        return;
      }
      if (!safeWalletDeeplink(made.deeplink)) throw failure('BAD_LINK');
      // Ten minutes from now on, and not until the server's `expiresAt`: this computer's clock may be wrong.
      go({ phase: 'waiting', request: { challengeId: made.challengeId, deeplink: made.deeplink, endsAt: Date.now() + REQUEST_LASTS_MS } });
    } catch (e) {
      if (mine === turn.current) refused(e);
    }
  }

  /** Only the press on this page makes the hire, so a request that waits for the phone or for that press can be taken back. */
  function takeBack() {
    nextTurn();
    go({ says: TAKEN_BACK });
  }

  async function confirm() {
    const { request } = state;
    const mine = nextTurn();
    go({ phase: 'confirming', request });
    if (!await isStillSold(mine, { phase: 'approved', request })) return;
    try {
      const made = await fetchWithin(`/v1/jobs/consent/confirm/${request.challengeId}`, { method: 'POST', ms: PRESS_LIMIT_MS });
      if (mine === turn.current) finish(made.existing ? made.job : made, Boolean(made.existing));
    } catch (e) {
      if (mine !== turn.current) return;
      if (isUnclear(e)) go({ phase: 'checking', request });
      // The server may have given the approval back. If not, the next press finds out.
      else if (e.code === 'DATASET_NOT_AVAILABLE') go({ phase: 'approved', request, says: datasetRefusalText(e) });
      else refused(e, request);
    }
  }

  /**
   * The order, signed with a command: `signed` is { line, words, signature }, and `ref` the number of its hire. There is no request and
   * no approval, and the same line again is the same hire, so a lost answer is only said. Gives the refusal, or null.
   */
  async function send(signed, ref) {
    const mine = nextTurn();
    go({ phase: 'sending' });
    if (!await isStillSold(mine, {})) return null;
    try {
      const body = { ...signed, datasetTerms: order.datasetTerms };
      const made = await fetchWithin('/v1/jobs', { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-J41-Reads': READS }, method: 'POST', ms: PRESS_LIMIT_MS });
      if (mine !== turn.current) return null;
      // One for the same question that was open before has a number of its own.
      if (!made.existing && made.jobHash !== ref) go({ says: "Junction41 answered with another hire than the one that you signed. Don't pay anything. Look at your jobs first." });
      else finish(made, Boolean(made.existing));
      return null;
    } catch (e) {
      if (mine !== turn.current) return null;
      if (isUnclear(e)) go({ says: SEND_AGAIN });
      else if (e.code === 'OFFER_CHANGED') go({}); // the step shows what is different
      else refused(e);
      return e;
    }
  }

  const { phase, request, of } = state;
  const earlier = phase === 'checking' && of !== onScreen ? datasetOf(of) : null;
  useEffect(() => {
    if (!['waiting', 'approved', 'checking'].includes(phase)) return undefined;
    const mine = turn.current;
    let failedInARow = 0;
    let last = {}; // what the status was, and since when
    let isAnswered = false; // the phone's approval is there, and Junction41 still checks it

    /** Nobody asks any more. `next`: where the order is now; of an earlier one only that is kept, and the window goes on. */
    function end({ says, ...next }) {
      nextTurn();
      go({ says, ...next }, of);
      if (!earlier) return;
      setState(recalled());
      onEarlier(says === USED_UP ? `Junction41 doesn't say whether your hire of ${earlier} from before was made. Look at your open jobs before you hire it again.`
        : `Your hire of ${earlier} from before did not get through, and nothing was ordered.`);
    }

    function read() {
      return fetchWithin(`/v1/jobs/consent/status/${request.challengeId}`, { ms: POLL_LIMIT_MS }).catch((e) => {
        if (e.code === 'NOT_FOUND') return { status: 'expired' };
        throw e;
      });
    }

    async function look() {
      if (phase === 'approved') {
        if (isOver(request)) end({ says: RAN_OUT });
        return;
      }
      // A hire that may have been made is looked for as long as it takes. A request ends after its time, unless Junction41 has the phone's answer.
      const isPast = phase === 'waiting' && isOver(request);
      let now;
      try {
        now = await read();
      } catch (e) {
        if (mine !== turn.current) return;
        if (isPast && !isAnswered) { end({ says: ENDED }); return; }
        failedInARow += 1;
        if (failedInARow > 1) setState((s) => ({ ...s, outage: e.code ?? e.name }));
        return; // the next look asks again
      }
      if (mine !== turn.current) return;
      failedInARow = 0;
      const { status, jobId, answerRefused } = now;
      isAnswered = status === 'pending' && now.phoneAnswered === true;
      if (isPast && status === 'pending' && !isAnswered) { end({ says: afterRefused(answerRefused, ENDED) }); return; }
      setState((s) => ({ ...s, outage: null, isAnswered, answerRefused }));
      if (status !== last.status) last = { status, since: Date.now() };
      const isSettled = Date.now() - last.since >= SETTLED_AFTER_MS;
      if (jobId) finish({ id: jobId }, false); // the number is enough: its page reads it
      // An earlier hire may have been confirmed a moment ago, in a window that was closed. Junction41 can still be at it.
      else if (status === 'awaiting_confirm' && (!earlier || isSettled)) end({ phase: 'approved', request: isPast ? { ...request, endsAt: Date.now() + AT_LEAST_MS } : request, says: phase === 'checking' ? NOT_THROUGH : null });
      else if (status === 'expired') end({ says: phase === 'waiting' ? afterRefused(answerRefused, ENDED) : RAN_OUT });
      else if (isSettled && (phase === 'checking' || status === 'completed')) end({ says: status === 'completed' ? USED_UP : notOurs(request) });
    }

    look();
    const timer = setInterval(look, PHONE_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') look(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [phase, request]); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...state, earlier, start, confirm, send, takeBack };
}
