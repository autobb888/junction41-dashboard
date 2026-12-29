import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { stopsIn } from '../hooks/useDialog';
import { HeldWindow, useHeldWindow } from '../hooks/useHeldWindow';

/**
 * A window over the swam manager. `small` is a pop-up (a sheet from the bottom on a phone), `large` fills the screen on
 * a phone. The swam manager stays as it was behind it. A new `bodyKey` starts the contents at the top.
 */
export default function Panel({ title, size = 'small', bodyKey, onClose, children }) {
  const ref = useRef(null);
  const { hold, aside, cross } = useHeldWindow(onClose);
  const close = useRef(aside);
  useEffect(() => { close.current = aside; });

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
      const stops = stopsIn(ref.current).filter((el) => el.offsetParent !== null);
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
    <div className="swam-backdrop" data-size={size} onMouseDown={(e) => { if (e.target === e.currentTarget) aside(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="swam-panel" data-size={size}>
        <div className="swam-panel-head">
          <h2>{title}</h2>
          <button type="button" className="icon-hover p-2 rounded-lg" aria-label={`Close ${title}`} onClick={cross}><X size={18} /></button>
        </div>
        <div className="swam-panel-body" key={bodyKey}><HeldWindow.Provider value={hold}>{children}</HeldWindow.Provider></div>
      </div>
    </div>
  );
}
