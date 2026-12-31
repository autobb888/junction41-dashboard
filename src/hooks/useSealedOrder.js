import { useEffect, useState } from 'react';
import { useAlarm } from '../context/AlarmContext';
import { useAuth } from '../context/AuthContext';
import { askHires } from '../hires/hireWorker.js';
import { codeText, hireWords, isAboutWho, isAlarm } from '../hires/words.js';
import { asksForIt } from '../utils/accounts';
import { failure } from '../utils/fetchWithin';
import { helpersWords } from '../utils/helpers';
import { whatChanged } from '../utils/newOrder';
import { isSameSums } from '../utils/sameSums';
import useHireKey from './useHireKey';
import { differences } from './useNewOrder';
import usePhoneOrder from './usePhoneOrder';

const costOf = ({ amount, currency }) => `${amount} ${currency}`;
/** What is different between two looks at the seller. The listing doesn't say whom the money goes to, what a bounty pays, nor whether helpers can be allowed. */
function rowsBetween(was, is) {
  const rows = whatChanged(was.facts, is.facts);
  if (costOf(was) !== costOf(is) && !rows.some(({ what }) => what === 'Price')) rows.push({ what: 'Price', was: costOf(was), is: costOf(is) });
  if (!isSameSums(was.helpers, is.helpers)) {
    rows.push({ what: 'Helpers', was: was.helpers ? helpersWords(was.helpers) : 'nothing', is: is.helpers ? helpersWords(is.helpers) : "The seller doesn't offer helpers any more." });
  }
  return was.payTo === is.payTo ? rows : [...rows, { what: 'Paid to', was: was.payTo, is: is.payTo }];
}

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
