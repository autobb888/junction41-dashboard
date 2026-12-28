import { useCallback, useEffect, useRef, useState } from 'react';
import { useAlarm } from '../context/AlarmContext';
import { useAuth } from '../context/AuthContext';
import { askHires } from '../hires/hireWorker.js';
import { codeText, hireWords, isAboutWho, isAlarm } from '../hires/words.js';
import { PHONE_POLL_MS } from '../utils/actionPhone';
import { whatChanged } from '../utils/newOrder';
import { differences } from './useNewOrder';

/** What is different between two looks at the seller. The listing doesn't say whom the money goes to. */
function rowsBetween(was, is) {
  const rows = whatChanged(was.facts, is.facts);
  return was.payTo === is.payTo ? rows : [...rows, { what: 'Paid to', was: was.payTo, is: is.payTo }];
}

/**
 * The sealed order of one listing, from the first look at the seller until the hire is there (src/hires/order.js does the work).
 *
 *   offer     what the listing is now, once the worker has held the seller's key and address against what they signed; null before
 *   rows      it isn't what the person has seen: what is different. goOn() is their yes to it, and before that nothing can be ordered
 *   problem   why it can't be ordered, or why the last step didn't go: an error with a code. lookAgain() starts anew
 *   order     null, or { is: 'making' }, { is: 'asked', deeplink, outage, … }, { is: 'ended' }, { is: 'refused' }, { is: 'placed', jobId }
 *   place({ draft, deadline }), takeBack()
 *
 * `onFound` gets what the person had written, where an order of this listing waits already: from before a reload, or from another tab.
 */
export default function useSealedOrder({ service, seller, price, coin, onFound, onPlaced }) {
  const { refreshUser } = useAuth();
  const alarm = useAlarm();
  const [offer, setOffer] = useState(null);
  const [rows, setRows] = useState(null);
  const [problem, setProblem] = useState(null);
  const [order, setOrder] = useState(null);
  const turn = useRef(0); // what an older turn still brings is dropped
  const isBusy = useRef(false);
  const which = { serviceId: service.id, seller };

  const failed = useCallback((error) => {
    setProblem(error);
    if (isAlarm(error)) alarm(hireWords(error), codeText(error));
    if (isAboutWho(error)) refreshUser();
  }, [alarm, refreshUser]);

  const look = useCallback(async () => {
    setProblem(null);
    try {
      const now = await askHires('seller', { serviceId: service.id, seller });
      setOffer(now);
      setRows(differences({ page: service, price, coin, shown: null }, now.facts));
    } catch (error) {
      setOffer(null);
      failed(error);
    }
  }, [service, seller, price, coin, failed]);

  function next(is) {
    if (is.is === 'refused') failed(is);
    if (is.is === 'placed') onPlaced(is.jobId);
    setOrder(is.is === 'none' ? null : is);
  }

  async function place({ draft, deadline }) {
    const mine = ++turn.current;
    setProblem(null);
    setOrder({ is: 'making' });
    try {
      const made = await askHires('order', { ...which, draft, deadline, seen: offer });
      if (turn.current !== mine) return;
      if (made.is !== 'changed') { next(made); return; }
      setOrder(null);
      setRows(rowsBetween(offer, made));
      setOffer(made);
    } catch (error) {
      if (turn.current !== mine) return;
      setOrder(null);
      failed(error);
    }
  }

  async function ask() {
    if (isBusy.current) return;
    const mine = turn.current;
    isBusy.current = true;
    try {
      const at = await askHires('orderAt', { ref: order.ref });
      if (turn.current === mine) next(at);
    } catch (error) {
      if (turn.current !== mine) return;
      setOrder(null);
      failed(error);
    } finally {
      isBusy.current = false;
    }
  }

  async function takeBack() {
    turn.current += 1;
    setOrder(null);
    try {
      const at = await askHires('dropOrder', { ref: order.ref });
      if (at.is === 'placed') next(at); // the phone was faster
    } catch (error) {
      failed(error);
    }
  }

  useEffect(() => {
    look();
    const mine = ++turn.current;
    askHires('orderOf', { serviceId: service.id }).then(({ draft, ...at }) => {
      if (turn.current !== mine || at.is === 'none') return;
      onFound(draft);
      setOrder(at);
    }, () => {}); // the look says what is wrong
    return () => { turn.current += 1; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const waitsFor = order?.is === 'asked' ? order.ref : null;
  useEffect(() => {
    if (!waitsFor) return undefined;
    const onVisible = () => { if (document.visibilityState === 'visible') ask(); };
    const timer = setInterval(ask, PHONE_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [waitsFor]); // eslint-disable-line react-hooks/exhaustive-deps

  return { offer, rows, problem, order, place, takeBack, lookAgain: look, goOn: () => setRows(null) };
}
