import { useEffect, useState } from 'react';
import { whyNoOrders } from '../utils/accounts';

/**
 * What the account `id` says about SovGuard, asked before anybody writes, scans or chooses something for an order (utils/accounts.js, whyNoOrders).
 *
 *   isReading   nothing to fill in is shown before this is over; over at once without an `id`
 *   problem     an error with a code, for AccountBars, or null
 *   again()     reads it again
 */
export default function useNoOrders(id) {
  const [said, setSaid] = useState(null); // { id, turn, problem }
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!id) return undefined;
    let left = false;
    whyNoOrders(id).then((code) => { if (!left) setSaid({ id, turn, problem: code && { code } }); });
    return () => { left = true; };
  }, [id, turn]);
  const isRead = !id || (said?.id === id && said.turn === turn);
  return { isReading: !isRead, problem: id && isRead ? said.problem : null, again: () => setTurn((n) => n + 1) };
}
