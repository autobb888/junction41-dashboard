import { useCallback, useRef } from 'react';
import { useAlarm } from '../context/AlarmContext';
import { useAuth } from '../context/AuthContext';
import { codeText, hireWords, isAboutWho, isAlarm } from '../hires/words.js';

/**
 * `failed(problem, of)`: what an error of the worker does besides its sentence on the page. An alarm stands over every page until the person closes it, and
 * comes once for `of`, however often the page looks again.
 */
export function useHireFailed() {
  const { refreshUser } = useAuth();
  const alarm = useAlarm();
  const said = useRef(new Set());
  return useCallback((problem, of) => {
    const code = codeText(problem);
    if (isAlarm(problem) && !said.current.has(`${of} ${code}`)) {
      said.current.add(`${of} ${code}`);
      alarm(hireWords(problem), code);
    }
    if (isAboutWho(problem)) refreshUser();
  }, [alarm, refreshUser]);
}
