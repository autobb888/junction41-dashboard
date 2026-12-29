import { createContext, useCallback, useContext, useEffect, useRef } from 'react';

/** The window around a part of a page, for useHold. Null on a page in no window. */
export const HeldWindow = createContext(null);

/**
 * For whatever shows a request for the phone: while it does, the window around it isn't closed by accident. `takeBack` takes the request back and says so
 * there; it gives false when that is too late. Null: there is no request.
 */
export function useHold(takeBack) {
  const hold = useContext(HeldWindow);
  const latest = useRef(takeBack);
  useEffect(() => { latest.current = takeBack; });
  const isAsked = Boolean(takeBack);
  useEffect(() => (hold && isAsked ? hold(() => latest.current()) : undefined), [hold, isAsked]);
}

/**
 * How a window closes in which the phone may have a request, for only the page that asked can finish it: `aside`, for a press beside the window and for
 * Escape, does nothing then. `cross`, for × and "Cancel", takes the request back and leaves the window open, so that one sees it; the next one closes it.
 * `hold` is for the parts in it (HeldWindow); `takeBack` as in useHold, for a request that the window itself has.
 */
export function useHeldWindow(onClose, takeBack = null) {
  const parts = useRef(new Set());
  const hold = useCallback((part) => {
    parts.current.add(part);
    return () => { parts.current.delete(part); };
  }, []);
  const asked = () => [...parts.current, ...(takeBack ? [takeBack] : [])];
  return {
    hold,
    aside: () => { if (!asked().length) onClose(); },
    cross: () => { if (!asked().filter((back) => back() !== false).length) onClose(); },
  };
}
