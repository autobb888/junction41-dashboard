// The key a buyer's wallet makes for one sale: ask Junction41 for a sale number, show the wallet a request, wait, and
// open what comes back. The wallet makes the key from its Z seed, the buyer's identity, the identity Junction41 signs its
// requests with, the seller and the sale number. So asking again for the same sale should give the same key; with another
// Z seed, or another identity of Junction41's, the same sale number gives another key.
//
// The answer is closed to a one-time address this page makes for the request. That the answer is the buyer's is
// Junction41's word: its server checked the wallet's signature, and this page can't.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { startSaleWorker } from '../sovdata/saleWorker.js';
import { PHONE_POLL_MS } from '../utils/actionPhone';
import { failure, fetchBody, fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { forgetKey, idHex, isPageFault, numberIsUsed, recall, recallKey, remember, rememberKey } from '../utils/saleKey';
import { safeWalletDeeplink } from '../utils/walletDeeplink';

const NO_ANSWER_AFTER_MS = 60_000;
const POLL_LIMIT_MS = 15_000;
const REQUEST_LASTS_MS = 30 * 60_000;

/** What the server may say of a request that no answer can reach any more, or not for this page. */
const ENDS = { REQUEST_EXPIRED: 'REQUEST_EXPIRED', NOT_FOUND: 'REQUEST_EXPIRED', FORBIDDEN: 'OTHER_IDENTITY' };

/**
 * `seller`: an i-address, a name, or "wallet-check" for Junction41's own identity. `sale`: the number of a sale there is
 * already, to get its key once more; without one the key is for a new number, the same one until a hire has used it
 * (numberIsUsed). `sealTo`: the address of that sale. A key for another address is of no use to it, and isn't kept. Another
 * seller, or another identity signed in, starts anew by itself.
 *
 *   phase    idle → making → waiting → opening → ready; or failed
 *   request  {seller, sale, challengeId, deeplink, …} while there is one
 *   answer   {seller, sale, addressHex, wrapped, before}: the last key. `before`: the address it had at the scan before
 *   sealed   the wallet's answer, from when it came until it is opened
 *   problem  a code for refusalText. While waiting it is a note: anybody can cause one, and the right answer still counts
 *   isAnswered  while waiting: the wallet has answered, and Junction41 still checks it
 *   outage   while waiting: a code for outageText, when Junction41 doesn't say how the request stands. `problem` is old then
 *   start()  a request for the key of `sale`, or of a new number; clear() first when there is an answer
 *   again()  one more request, for the same sale when that has an answer
 *   openAgain()  the same answer once more; null unless the page was at fault that it did not open
 *   clear()  forget it all
 *
 * The keys themselves are only in the worker and in sessionStorage (utils/saleKey.js), so this goes on after a reload.
 */
export default function useSaleKey({ seller, sale: wanted, sealTo }) {
  const { user, refreshUser } = useAuth();
  const pair = `${user?.verusId}/${seller}`;
  const place = wanted ? `${pair}/${wanted}` : pair;
  const requestName = `${place}/request`;

  function recalled() {
    const request = recall(requestName);
    const kept = recall(`${pair}/${wanted ?? recall(`${pair}/new`)}`);
    const answer = sealTo && kept?.addressHex !== sealTo ? null : kept;
    return { phase: request ? 'waiting' : answer ? 'ready' : 'idle', request, answer, problem: null };
  }
  const [state, setState] = useState(recalled);
  const [stateOf, setStateOf] = useState(place);
  if (stateOf !== place) { // React draws again at once, so nothing of the one before shows under the other's name
    setStateOf(place);
    setState(recalled());
  }
  const turn = useRef(0); // what an older turn still brings is dropped
  const worker = useRef(null);

  /** Ends what is going on, also a download that hangs. */
  function nextTurn() {
    worker.current?.stop();
    turn.current += 1;
    return turn.current;
  }
  useLayoutEffect(() => () => { nextTurn(); }, [place]); // with the drawing itself, or it ends what a quick press has started

  /** A new worker for each piece of work: one that failed may be of no use any more. */
  async function inWorker(work) {
    const mine = startSaleWorker();
    worker.current = mine;
    try {
      await mine.load();
      return await work(mine);
    } finally {
      mine.stop();
    }
  }

  function fail(e) {
    setState((s) => ({ ...s, phase: 'failed', problem: e.code ?? e.name }));
    refreshUser(); // somebody else may have signed in from another tab: then this starts anew
  }

  async function ask(answer) {
    const mine = nextTurn();
    setState({ phase: 'making', request: null, answer, problem: null });
    try {
      const oneTime = await inWorker((w) => w.newOneTimeKey());
      const sale = answer ?? (wanted ? { seller, sale: wanted } : await fetchWithin('/v1/datasets/sales', { ...jsonBody({ seller }), method: 'POST', ms: PRESS_LIMIT_MS }));
      const made = await fetchBody(`/v1/datasets/sales/${sale.seller}/${sale.sale}/keyreq`, { ...jsonBody({ encryptToAddressHex: oneTime.addressHex }), method: 'POST', ms: PRESS_LIMIT_MS });
      if (mine !== turn.current) return;
      if (made.expectedSigner !== user.verusId) throw failure('OTHER_IDENTITY');
      if (!safeWalletDeeplink(made.deeplink)) throw failure('BAD_LINK');
      const request = {
        seller: sale.seller, sale: sale.sale, challengeId: made.challengeId, deeplink: made.deeplink,
        askedAt: Date.now(), before: answer?.addressHex ?? null,
      };
      rememberKey(requestName, oneTime.ivkHex, request);
      setState((s) => ({ ...s, phase: 'waiting', request }));
    } catch (e) {
      if (mine === turn.current) fail(e);
    }
  }

  async function open(request, sealed) {
    const mine = nextTurn();
    setState((s) => ({ ...s, phase: 'opening', problem: null, sealed }));
    try {
      const { ivkHex } = recallKey(requestName);
      const key = await inWorker((w) => w.openAnswer({ ivkHex, epk: sealed.epk, objectdata: sealed.objectdata }));
      if (!key.requestIdHex) throw failure('NO_REQUEST_ID');
      if (key.requestIdHex !== idHex(request.challengeId)) throw failure('OTHER_REQUEST');
      if (sealTo && key.addressHex !== sealTo) throw failure('OTHER_WALLET');
      if (mine !== turn.current) return;
      const answer = { seller: request.seller, sale: request.sale, addressHex: key.addressHex, wrapped: key.wrapped, before: request.before };
      rememberKey(`${pair}/${answer.sale}`, key.ivkHex, answer);
      if (!wanted) remember(`${pair}/new`, answer.sale);
      forgetKey(requestName);
      setState({ phase: 'ready', request: null, answer, problem: null });
    } catch (e) {
      // The request stays remembered, so openAgain() and a reload open the same answer.
      if (mine === turn.current) fail(e);
    }
  }

  const waitingFor = state.phase === 'waiting' ? state.request : null;
  useEffect(() => {
    if (!waitingFor) return undefined;
    const mine = turn.current;
    const { seller: at, sale, challengeId, askedAt } = waitingFor;
    let failedInARow = 0;
    let isAnswered = false;

    function end(code) {
      nextTurn();
      forgetKey(requestName);
      fail(failure(code));
    }

    async function poll() {
      const isPast = Date.now() - askedAt > REQUEST_LASTS_MS; // then nobody waits for it, unless Junction41 has the wallet's answer
      let status, lastError, answer, phoneAnswered;
      try {
        ({ status, lastError, answer, phoneAnswered } = await fetchWithin(`/v1/datasets/sales/${at}/${sale}/keyreq/${challengeId}`, { ms: POLL_LIMIT_MS }));
      } catch (e) {
        if (mine !== turn.current) return;
        if (ENDS[e.code]) {
          end(ENDS[e.code]);
          return;
        }
        if (isPast && !isAnswered) {
          end('REQUEST_EXPIRED');
          return;
        }
        failedInARow += 1;
        if (failedInARow > 1) setState((s) => ({ ...s, outage: e.code ?? e.name }));
        return; // the next poll asks again
      }
      if (mine !== turn.current) return;
      failedInARow = 0;
      isAnswered = phoneAnswered === true;
      if (status === 'answered') open(waitingFor, answer);
      else if (isPast && !isAnswered) end('REQUEST_EXPIRED');
      else setState((s) => ({ ...s, outage: null, isAnswered, problem: isAnswered ? null : lastError ?? (Date.now() - askedAt > NO_ANSWER_AFTER_MS ? 'NO_ANSWER' : null) }));
    }

    poll();
    const timer = setInterval(poll, PHONE_POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') poll(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [waitingFor]); // eslint-disable-line react-hooks/exhaustive-deps

  function clear() {
    nextTurn();
    forgetKey(requestName);
    if (state.answer) forgetKey(`${pair}/${state.answer.sale}`);
    if (!wanted) numberIsUsed(user?.verusId, seller);
    setState({ phase: 'idle', request: null, answer: null, problem: null });
  }

  const openAgain = state.sealed && isPageFault(state.problem) ? () => open(state.request, state.sealed) : null;
  return { ...state, start: () => ask(null), again: () => ask(state.answer), openAgain, clear };
}
