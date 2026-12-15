import { createContext, useContext, useEffect, useRef } from 'react';

/** True around a part of the screen nobody is looking at. A payment or signature in it stays, but asks for nothing. */
export const PausedContext = createContext(false);

/** The newest value, for a timer that was started earlier: `if (paused.current) return;`. */
export function usePausedRef() {
  const paused = useContext(PausedContext);
  const ref = useRef(paused);
  useEffect(() => { ref.current = paused; });
  return ref;
}
