import { useEffect, useState } from 'react';
import { usePausedRef } from '../context/PausedContext';
import { parseDate } from '../utils/date';
import { fetchWithin, jsonBody, PRESS_LIMIT_MS } from '../utils/fetchWithin';
import { keepAsking } from '../utils/keepAsking';
import { toSats } from '../utils/payCode';
import { wordsFor } from '../utils/stepRefusals';

const MOST = 9_999;

/** The amount with its number, if the answer is for this payment. This page adds the number itself: more than that is never asked for. */
function numbered(answer, { address, amountSats, currency }) {
  const { number, payUntil, lastBlock } = answer ?? {};
  const isRight = Number.isInteger(number) && number >= 1 && number <= MOST && toSats(answer.amount) === amountSats + number
    && answer.address === address && answer.currency === currency && Number.isInteger(lastBlock) && lastBlock > 0 && parseDate(payUntil) !== null;
  return isRight ? { amountSats: amountSats + number, payUntil, lastBlock } : null;
}

/**
 * Junction41's part of a hire, or of its extension, rework or restart (`leg`: { kind, id }), with a number of 1 to 9,999 added (backend:
 * payments/pay-numbers.ts). By that amount Junction41 knows whose it is, so any wallet can pay it. The number is this part's own for longer than its
 * code can be used. `order`: { address, amountSats, currency } as the hire says it, or null where no number is wanted.
 *
 * undefined: the answer is on its way. null: there is none, and the plain amount counts from the buyer's VerusID. { refused }: this part takes no payment, in
 * Junction41's words. Otherwise { amountSats, payUntil, lastBlock }.
 */
export function usePayNumber(jobId, leg, order) {
  const [answer, setAnswer] = useState(null);
  const paused = usePausedRef();
  const { address, amountSats, currency } = order ?? {};
  const isWanted = Boolean(address) && amountSats > 0;
  const { kind, id } = leg?.kind && leg.kind !== 'hire' ? leg : {};
  const of = [jobId, kind, id, address, amountSats, currency].join(' ');
  useEffect(() => {
    if (!isWanted) return undefined;
    const ask = () => fetchWithin(`/v1/jobs/${jobId}/pay-number`, { ...jsonBody(kind ? { leg: kind, legId: id } : {}), ms: PRESS_LIMIT_MS, method: 'POST' })
      .then((data) => ({ data }), ({ code, status, says }) => ({ status, says: wordsFor({ error: { code } }) ?? says }));
    const take = ({ data, status, says }) => {
      if (data) {
        const given = numbered(data, { address, amountSats, currency });
        setAnswer({ of, given });
        return given && 'later';
      }
      const isAway = !(status < 500) || status === 429;
      // A server of before has no such route.
      if (isAway || status === 404) setAnswer((was) => (was?.of === of && was.given?.amountSats ? was : { of, given: null }));
      else setAnswer({ of, given: { refused: says ?? "This part can't be paid at the moment." } });
      return isAway && 'soon';
    };
    return keepAsking(ask, take, paused);
  }, [isWanted, jobId, kind, id, address, amountSats, currency, of, paused]);
  if (!isWanted) return null;
  return answer?.of === of ? answer.given : undefined;
}
