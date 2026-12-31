import { useEffect, useRef, useState } from 'react';
import { askHires } from '../hires/hireWorker.js';
import { usePhonePoll } from './usePhonePoll';

/**
 * A sealed order from the moment that it is made until the hire is there (src/hires/order.js does the work).
 *
 *   order   null, or { is: 'making' }, { is: 'asked', deeplink, outage, … }, { is: 'ended', isSure }, { is: 'dropped' }, { is: 'refused' }, { is: 'placed', jobId }
 *   make(type, fields)   the message for the worker. Gives what isn't as the person has seen it, and then nothing was asked; else null
 *   takeBack()
 *
 * `find`: for which one an order may wait already, from before a reload or from another tab; null while nobody is signed in. `onFound` gets what the person had written then.
 */
export default function usePhoneOrder({ find, onFound, onPlaced, onFailed }) {
  const [order, setOrder] = useState(null);
  const turn = useRef(0); // what an older turn still brings is dropped
  const isBusy = useRef(false);

  function next(is) {
    if (is.is === 'refused') onFailed(is);
    if (is.is === 'placed') onPlaced(is.jobId);
    setOrder(is.is === 'none' ? null : is);
  }

  async function make(type, fields) {
    const mine = ++turn.current;
    setOrder({ is: 'making' });
    try {
      const made = await askHires(type, fields);
      if (turn.current !== mine) return null;
      if (made.is !== 'changed') { next(made); return null; }
      setOrder(null);
      return made;
    } catch (error) {
      if (turn.current !== mine) return null;
      setOrder(null);
      onFailed(error);
      return null;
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
      onFailed(error);
    } finally {
      isBusy.current = false;
    }
  }

  async function takeBack() {
    const mine = ++turn.current;
    setOrder(null);
    try {
      const at = await askHires('dropOrder', { ref: order.ref });
      if (turn.current === mine || at.is === 'placed') next(at); // placed: the phone was faster
    } catch (error) {
      onFailed(error);
    }
  }

  const which = JSON.stringify(find);
  useEffect(() => {
    if (!find) return undefined;
    const mine = ++turn.current;
    askHires('orderOf', find).then(({ draft, ...at }) => {
      if (turn.current !== mine) return;
      if (at.is === 'none') { setOrder(null); return; }
      onFound?.(draft);
      setOrder(at);
    }, () => {}); // the look at the seller says what is wrong
    return () => { turn.current += 1; };
  }, [which]); // eslint-disable-line react-hooks/exhaustive-deps

  usePhonePoll(order?.is === 'asked' ? order.ref : null, ask);

  return { order, make, takeBack };
}
