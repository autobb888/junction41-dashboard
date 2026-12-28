import { useCallback, useEffect, useRef, useState } from 'react';
import { readCards, readMyCards } from '../utils/wanted';

const NOTHING = { rows: [], next: null, state: 'reading' }; // state: 'reading' | 'ready' | 'failed' | 'absent' (an older server)

/**
 * Cards of wanted data, a page at a time. `question` is what stands behind the ? of the address, with "mine&" before it for
 * your own cards. `more` reads on, or the failed page again.
 */
export function useWantedCards(question) {
  const [read, setRead] = useState({ ...NOTHING, question }); // what was read, for which question
  const asked = useRef(0); // an answer to an older question is dropped
  const list = read.question === question ? read : NOTHING;

  const readNext = useCallback(({ rows, next }) => {
    const mine = ++asked.current;
    const params = new URLSearchParams(question.replace(/^mine&/, ''));
    if (next) params.set('cursor', next);
    (question.startsWith('mine&') ? readMyCards : readCards)(params).then(({ data, nextCursor, error }) => {
      if (asked.current !== mine) return;
      if (error) { setRead({ rows, next, error, question, state: error.status === 404 ? 'absent' : 'failed' }); return; }
      const known = new Set(rows.map((card) => card.id));
      setRead({ rows: [...rows, ...data.filter((card) => !known.has(card.id))], next: nextCursor, question, state: 'ready' });
    });
  }, [question]);
  useEffect(() => {
    readNext(NOTHING);
    return () => { asked.current += 1; };
  }, [readNext]);

  const more = () => { setRead({ ...list, question, state: 'reading' }); readNext(list); };
  return { ...list, more };
}
