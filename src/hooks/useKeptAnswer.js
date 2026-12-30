import { useCallback, useState } from 'react';

const NONE = { of: null, isAnswered: false, answerRefused: null };

/**
 * What became of an answer from the phone that Junction41 had to keep, for the request `id` on the screen:
 *   isAnswered      it is there, and Junction41 still checks it
 *   answerRefused   it didn't count, and this code says why; the request stands
 * `hear(id, status)` takes what each look at a request gives.
 */
export default function useKeptAnswer(id) {
  const [kept, setKept] = useState(NONE);
  const hear = useCallback((of, { phoneAnswered = false, answerRefused = null } = {}) => {
    setKept((was) => (was.of === of && was.isAnswered === phoneAnswered && was.answerRefused === answerRefused ? was : { of, isAnswered: phoneAnswered, answerRefused }));
  }, []);
  const { isAnswered, answerRefused } = id && kept.of === id ? kept : NONE;
  return { isAnswered, answerRefused, hear };
}
