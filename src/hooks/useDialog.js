import { useCallback, useEffect, useRef } from 'react';

/** A window over the page: Escape closes it, Tab stays in it, and the page behind does not scroll. The ref goes on the window. */
export function useDialog(onClose) {
  const ref = useRef(null);

  // Focus trap (F-22)
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') { onClose(); return; }
    const at = document.activeElement;
    if (e.key !== 'Tab' || !ref.current?.contains(at)) return;
    const stops = [...ref.current.querySelectorAll(
      'button:enabled, [href], input:enabled, select:enabled, textarea:enabled, [tabindex]:not([tabindex="-1"])'
    )];
    if (stops.length === 0) return;
    // The focus can also be on something Tab does not stop at, like a message that took it. Then the place in the page counts.
    const next = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    if (stops.some((stop) => stop !== at && at.compareDocumentPosition(stop) & next)) return;
    e.preventDefault();
    (e.shiftKey ? stops.at(-1) : stops[0]).focus();
  }, [onClose]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  return ref;
}
