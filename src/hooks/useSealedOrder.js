import { useEffect, useState } from 'react';
import { useAlarm } from '../context/AlarmContext';
import { useAuth } from '../context/AuthContext';
import { askHires } from '../hires/hireWorker.js';
import { codeText, hireWords, isAboutWho, isAlarm, isOfAccount } from '../hires/words.js';
import { asksForIt } from '../utils/accounts';
import { failure } from '../utils/fetchWithin';
import { differences, rowsBetween } from '../utils/orderChanged';
import useHireKey from './useHireKey';
import usePhoneOrder from './usePhoneOrder';

/**
 * The sealed order of one listing, from the first look at the seller until the hire is there (src/hires/order.js does the work).
 *
 *   offer     what the listing is now, once the worker has held the seller's key and address against what they signed; null before
 *   rows      it isn't what the person has seen: what is different. goOn() is their yes to it, and before that nothing can be ordered
 *   problem   why it can't be ordered, or why the last step didn't go: an error with a code. lookAgain() starts anew
 *   order     how it stands (usePhoneOrder)
 *   place({ draft, deadline }), takeBack()
 *   hireKey   the key of this month (useHireKey): without it nothing can be ordered
 *
 * `onFound` gets what the person had written, where an order of this listing waits already: from before a reload, or from another tab.
 * `award`, in place of the listing and `onFound`: { bountyId, applicantId }. What they are hired for and paid is in the bounty, so there is no draft.
 */
export default function useSealedOrder({ service, seller, price, coin, onFound, onPlaced, award }) {
  const { user, refreshUser } = useAuth();
  const alarm = useAlarm();
  const hireKey = useHireKey();
  const [offer, setOffer] = useState(null);
  const [rows, setRows] = useState(null);
  const [problem, setProblem] = useState(null);
  const which = award ?? { serviceId: service.id, seller };

  // The last moment of a month: the key that was here is that of the month before.
  const lacksKey = ['NO_KEY', 'KEY_NUMBER_OTHER'].includes(problem?.code);
  useEffect(() => { if (lacksKey) hireKey.look(); }, [lacksKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function failed(error) {
    setProblem(error);
    if (isOfAccount(error)) setOffer(null); // it isn't about this seller, and holds for every one
    if (isAlarm(error)) alarm(hireWords(error), codeText(error));
    if (isAboutWho(error)) refreshUser();
  }

  async function look() {
    setProblem(null);
    try {
      if (await asksForIt(user?.verusId)) throw failure('ACCOUNT_ASKS_FOR_SOVGUARD');
      const now = await askHires(award ? 'winner' : 'seller', which);
      setOffer(now);
      setRows(award ? null : differences({ page: service, price, coin, shown: null }, now.facts));
    } catch (error) {
      setOffer(null);
      failed(error);
    }
  }

  const { order, make, takeBack } = usePhoneOrder({ find: award ?? { serviceId: service.id }, onFound: award ? null : onFound, onPlaced, onFailed: failed });

  async function place({ draft, deadline }) {
    setProblem(null);
    const now = await make(award ? 'award' : 'order', { ...which, draft, deadline, seen: offer });
    if (!now) return;
    setRows(rowsBetween(offer, now));
    setOffer(now);
  }

  useEffect(() => { look(); }, []); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect -- the first look

  return { hireKey, offer, rows, problem, order, place, takeBack, lookAgain: look, goOn: () => setRows(null) };
}
