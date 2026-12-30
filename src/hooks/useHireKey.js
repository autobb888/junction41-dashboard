import { useCallback, useEffect, useRef, useState } from 'react';
import { useAlarm } from '../context/AlarmContext';
import { useAuth } from '../context/AuthContext';
import { askHires, hireProblem } from '../hires/hireWorker.js';
import { markKey } from '../hires/keyMark.js';
import { codeText, hireWords, isAboutWho, isAlarm } from '../hires/words.js';
import { PHONE_POLL_MS } from '../utils/actionPhone';

const NO_ANSWER_AFTER_MS = 60_000;

/**
 * The key that opens this person's hires in this browser (src/hires/key.js): that of this month, or with a `jobId` that of the month of this hire.
 * With `isTry` it is only tried and not kept (tryKey.js): then there are `marks` and `opens` too.
 *
 *   is        looking → none → making → asked → here; ended: nobody answered in time; failed, with `problem`, an error with a code
 *   number    of its month, once it is known; deeplink, note, outage, isOthers: while the wallet has to answer
 *   look()    looks again: a new month needs a new key
 *   ask(how)  asks the wallet. `{ isAnother: true }`: for the key of another wallet, beside the one that is here
 */
export default function useHireKey({ jobId, isTry = false } = {}) {
  const { user, refreshUser } = useAuth();
  const alarm = useAlarm();
  const [state, setState] = useState(() => {
    const lacks = hireProblem();
    return lacks ? { is: 'failed', problem: { code: lacks } } : { is: 'looking' };
  });
  const turn = useRef(0); // what an older turn still brings is dropped
  const isBusy = useRef(false); // a look waits for the one before it, however slow the connection is
  const person = user?.verusId;

  const run = useCallback(async (type, fields) => {
    const mine = ++turn.current;
    isBusy.current = true;
    let next;
    try {
      next = await askHires(type, { jobId, ...fields });
    } catch (problem) {
      next = { is: 'failed', problem };
    }
    if (mine !== turn.current) return;
    isBusy.current = false;
    if (next.is === 'here' && !isTry) markKey(true);
    const at = Date.now();
    setState((s) => (next.is === 'asked' && s.deeplink === next.deeplink
      ? { ...s, note: at - s.since > NO_ANSWER_AFTER_MS && !next.isAnswered ? 'NO_ANSWER' : null, outage: null, isAnswered: false, ...next }
      : { ...next, since: at }));
    if (!next.problem) return;
    if (isAlarm(next.problem)) alarm(hireWords(next.problem), codeText(next.problem));
    if (isAboutWho(next.problem)) refreshUser();
  }, [alarm, refreshUser, jobId, isTry]);

  const look = () => { if (!isBusy.current) run(isTry ? 'tryKey' : 'key'); };

  const isPossible = Boolean(person) && !hireProblem();
  useEffect(() => {
    if (!isPossible) return undefined;
    look(); // eslint-disable-line react-hooks/set-state-in-effect -- nothing is set before the worker has answered
    // Another tab may have the key by now, or the phone was in front and has answered.
    const onVisible = () => { if (document.visibilityState === 'visible') look(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      turn.current += 1;
      isBusy.current = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isPossible, person, jobId]); // eslint-disable-line react-hooks/exhaustive-deps

  const isAsked = state.is === 'asked';
  useEffect(() => {
    if (!isAsked) return undefined;
    const timer = setInterval(look, PHONE_POLL_MS);
    return () => clearInterval(timer);
  }, [isAsked]); // eslint-disable-line react-hooks/exhaustive-deps

  function ask(how) {
    setState((s) => ({ is: 'making', number: s.number, marks: s.marks, opens: s.opens }));
    run(isTry ? 'tryAsk' : 'askKey', how);
  }
  return { ...state, ask, look };
}
