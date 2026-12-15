import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A window over the swarm manager. `small` is a pop-up (a sheet from the bottom on a phone), `large` fills the screen on
 * a phone. The swarm manager stays as it was behind it. A new `bodyKey` starts the contents at the top.
 */
export default function Panel({ title, size = 'small', bodyKey, onClose, children }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  // Focus moves in, and back to what opened it.
  useEffect(() => {
    const before = document.activeElement;
    ref.current?.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    function onKey(e) {
      // A window opened over this one (sign-in, hiring) handles its own keys.
      const on = [...document.querySelectorAll('[role="dialog"]')].at(-1);
      if (on && on !== ref.current) return;
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const stops = [...ref.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      const first = stops[0] ?? ref.current;
      const last = stops.at(-1) ?? ref.current;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === ref.current || !ref.current.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !ref.current.contains(at))) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="swarm-backdrop" data-size={size} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="swarm-panel" data-size={size}>
        <div className="swarm-panel-head">
          <h2>{title}</h2>
          <button type="button" className="icon-hover p-2 rounded-lg" aria-label={`Close ${title}`} onClick={onClose}><X size={18} /></button>
        </div>
        <div className="swarm-panel-body" key={bodyKey}>{children}</div>
      </div>
    </div>
  );
}
