import { useEffect, useState } from 'react';
import { keepsAccountSovguard } from '../account/form.ts';
import { readAccount, stricterWord } from '../utils/accounts';
import { useServer } from './useServer';

/**
 * What the buyer's own VerusID says about SovGuard, read before an order of data, of a computer or of a model: one that asks for it gets it, and nobody can leave it out here.
 * A Junction41 that knows no such word isn't asked: no account can say anything there. `me`: the buyer; `says`: what the listing says beside its price.
 *
 *   hasIt     the order names Junction41's SovGuard for what comes in: the account asks for it, or its word can't be read
 *   canOrder  false while that isn't known, and where the seller takes no such buyer
 *   is        'asking', 'free' (each order says it for itself), 'asks', 'unreadable', 'refused' (by the seller) or 'failed': again() asks once more
 */
export function useAccountSovguard(me, says) {
  const server = useServer();
  // One that couldn't say what it can do (no edition of the rules) is asked: nobody guesses what an account says.
  const [isKnown, hasWords] = [Boolean(server), Boolean(server) && (server.rules === null || server.features.includes('account-sovguard.v1'))];
  const [turn, setTurn] = useState(0);
  const [read, setRead] = useState({ of: null }); // { of, word } or { of, isFailed }
  useEffect(() => {
    if (!me || !hasWords) return undefined;
    let left = false;
    readAccount(me).then(({ data, error }) => { if (!left) setRead(error ? { of: me, isFailed: true } : { of: me, word: stricterWord(me, data?.sovguard ?? null) }); });
    return () => { left = true; };
  }, [me, turn, hasWords]);
  const again = () => { setRead({ of: null }); setTurn((n) => n + 1); };
  const mine = !me || !isKnown ? null : !hasWords ? { word: null } : read.of === me ? read : null;
  if (!mine || mine.isFailed) return { is: mine ? 'failed' : 'asking', hasIt: false, canOrder: false, again };
  const hasIt = !keepsAccountSovguard(mine.word, 'none');
  if (hasIt && says?.buyerSovguard === 'not-junction41') return { is: 'refused', hasIt, canOrder: false, again };
  return { is: !hasIt ? 'free' : mine.word === 'unreadable' ? 'unreadable' : 'asks', hasIt, canOrder: true, again };
}
