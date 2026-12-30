import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/** In a fold-out that is closed: Tab does not stop there. */
function isFolded(el) {
  const fold = el.closest('details:not([open])');
  return Boolean(fold) && el !== fold.querySelector('summary');
}

/** What Tab stops at in this window, in order. */
export const stopsIn = (el) => [...el.querySelectorAll(
  'button:enabled, [href], input:enabled, select:enabled, textarea:enabled, summary, [tabindex]:not([tabindex="-1"])'
)].filter((stop) => !isFolded(stop));

const windows = []; // those that are open, the last one on top

/**
 * A window over the page: it takes the focus and gives it back when it goes, Escape closes it (only the one on top), Tab stays in it, and the page
 * behind does not scroll. The ref goes on the window, which needs tabIndex={-1}. `shown`: one that stays mounted may be hidden.
 */
export function useDialog(onClose, shown = true) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    if (!shown) return undefined;
    const before = document.activeElement;
    ref.current?.focus();
    return () => before?.focus?.();
  }, [shown]);

  // Focus trap (F-22)
  const handleKeyDown = useCallback((e) => {
    if (windows.at(-1) !== ref) return;
    if (e.key === 'Escape') { onClose(); return; }
    const at = document.activeElement;
    if (e.key !== 'Tab' || !ref.current?.contains(at)) return;
    const stops = stopsIn(ref.current);
    if (stops.length === 0) return;
    // The focus can also be on something Tab does not stop at, like a message that took it. Then the place in the page counts.
    const next = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    if (stops.some((stop) => stop !== at && at.compareDocumentPosition(stop) & next)) return;
    e.preventDefault();
    (e.shiftKey ? stops.at(-1) : stops[0]).focus();
  }, [onClose]);

  useEffect(() => {
    if (!shown) return undefined;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown, shown]);

  useEffect(() => {
    if (!shown) return undefined;
    windows.push(ref);
    document.body.style.overflow = 'hidden';
    return () => {
      windows.splice(windows.indexOf(ref), 1);
      if (windows.length === 0) document.body.style.overflow = '';
    };
  }, [shown]);

  return ref;
}
