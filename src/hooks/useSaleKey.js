// The key a buyer's wallet makes for one sale: ask Junction41 for a sale number, show the wallet a request, wait, and
// open what comes back. The wallet makes the key from the buyer's identity, the seller and the sale number, so asking
// again for the same sale should give the same key.
//
// The answer is closed to a one-time address this page makes for the request. That the answer is the buyer's is
// Junction41's word: its server checked the wallet's signature, and this page can't.
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { startSaleWorker } from '../sovdata/saleWorker.js';
import { PHONE_POLL_MS } from '../utils/actionPhone';
import { apiFetch } from '../utils/api';
import { forgetKey, idHex, isPageFault, recallKey, rememberKey } from '../utils/saleKey';
import { safeWalletDeeplink } from '../utils/walletDeeplink';

const NO_ANSWER_AFTER_MS = 60_000;
const POLL_LIMIT_MS = 15_000;

/** What the server may say of a request that no answer can reach any more, or not for this page. */
const ENDS = { REQUEST_EXPIRED: 'REQUEST_EXPIRED', NOT_FOUND: 'REQUEST_EXPIRED', FORBIDDEN: 'OTHER_IDENTITY' };

const failure = (code) => Object.assign(new Error(code), { code });

/** The body of Junction41's answer. A refusal is an error with its code. */
async function bodyOf(asked) {
  const res = await asked.catch(() => { throw failure('UNREACHABLE'); });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw failure(body?.error?.code ?? `HTTP_${res.status}`);
  return body;
}

const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), retry429: false });

/**
 * `seller`: an i-address, a name, or "wallet-check" for Junction41's own identity. Another seller, or another identity
 * signed in, starts anew by itself.
 *
 *   phase    idle → making → waiting → opening → ready; or failed
 *   request  {seller, sale, challengeId, deeplink, …} while there is one
 *   answer   {seller, sale, addressHex, wrapped, before}: the last key. `before`: the address it had at the scan before
 *   sealed   the wallet's answer, from when it came until it is opened
 *   problem  a code for refusalText. While waiting it is a note: anybody can cause one, and the right answer still counts
 *   outage   while waiting: a code for outageText, when Junction41 doesn't say how the request stands. `problem` is old then
 *   start()  a new sale number and a request for its key; clear() first when there is an answer
 *   again()  one more request, for the same sale when that has an answer
 *   openAgain()  the same answer once more; null unless the page was at fault that it did not open
 *   clear()  forget it all
 *
 * The keys themselves are only in the worker and in sessionStorage (utils/saleKey.js), so this goes on after a reload.
 */
export default function useSaleKey({ seller }) {
  const { user, refreshUser } = useAuth();
  const pair = `${user?.verusId}/${seller}`;
  const requestName = `${pair}/request`;
  const saleName = `${pair}/sale`;

  function recalled() {
    const request = recallKey(requestName)?.about ?? null;
    const answer = recallKey(saleName)?.about ?? null;
    return { phase: request ? 'waiting' : answer ? 'ready' : 'idle', request, answer, problem: null };
  }
  const [state, setState] = useState(recalled);
  const [stateOf, setStateOf] = useState(pair);
  if (stateOf !== pair) { // React draws again at once, so nothing of the one before shows under the other's name
    setStateOf(pair);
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
  useEffect(() => () => { nextTurn(); }, [pair]);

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
      const sale = answer ?? (await bodyOf(apiFetch('/v1/datasets/sales', post({ seller })))).data;
      const made = await bodyOf(apiFetch(`/v1/datasets/sales/${sale.seller}/${sale.sale}/keyreq`, post({ encryptToAddressHex: oneTime.addressHex })));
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
      const answer = { seller: request.seller, sale: request.sale, addressHex: key.addressHex, wrapped: key.wrapped, before: request.before };
      rememberKey(saleName, key.ivkHex, answer);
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

    async function poll() {
      let now;
      try {
        // Each poll is a request of its own, also for the browser's cache: a GET waits there for the same one under way.
        now = (await bodyOf(apiFetch(`/v1/datasets/sales/${at}/${sale}/keyreq/${challengeId}`, {
          retry429: false, cache: 'no-store', signal: AbortSignal.timeout(POLL_LIMIT_MS),
        }))).data;
      } catch (e) {
        if (mine !== turn.current) return;
        if (ENDS[e.code]) {
          nextTurn();
          forgetKey(requestName);
          fail(failure(ENDS[e.code]));
          return;
        }
        failedInARow += 1;
        if (failedInARow > 1) setState((s) => ({ ...s, outage: e.code }));
        return; // the next poll asks again
      }
      if (mine !== turn.current) return;
      failedInARow = 0;
      if (now.status === 'answered') open(waitingFor, now.answer);
      else setState((s) => ({ ...s, outage: null, problem: now.lastError ?? (Date.now() - askedAt > NO_ANSWER_AFTER_MS ? 'NO_ANSWER' : null) }));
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
    forgetKey(saleName);
    setState({ phase: 'idle', request: null, answer: null, problem: null });
  }

  const openAgain = state.sealed && isPageFault(state.problem) ? () => open(state.request, state.sealed) : null;
  return { ...state, start: () => ask(null), again: () => ask(state.answer), openAgain, clear };
}
