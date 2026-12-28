import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { isActive } from './siteNav';

const EDGE = 12; // px that stay free beside the menu

/**
 * A button that opens a small menu under itself. It closes on a press outside, on Escape and when the page changes.
 * `children` is what the menu holds: nodes, or a function given `close`. `label` may be a function given whether it is open.
 */
export default function MenuButton({ label, ariaLabel, className = '', style, align = 'right', width = 224, onOpen, children }) {
  // The page it was opened on: on any other page it is closed.
  const [openOn, setOpenOn] = useState(null);
  const ref = useRef(null);
  const button = useRef(null);
  const menu = useRef(null);
  const { pathname } = useLocation();
  const open = openOn === pathname;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpenOn(null); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setOpenOn(null);
      button.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // On a phone a wide menu under a button that isn't the last one would begin outside the page.
  useLayoutEffect(() => {
    const left = menu.current?.getBoundingClientRect?.().left;
    if (left < EDGE) menu.current.style.transform = `translateX(${EDGE - left}px)`;
  }, [open]);

  function toggle() {
    if (!open) onOpen?.();
    setOpenOn(open ? null : pathname);
  }

  return (
    <div className="relative" ref={ref}>
      <button ref={button} type="button" onClick={toggle} aria-label={ariaLabel} aria-expanded={open} aria-haspopup="true" className={className} style={style}>
        {typeof label === 'function' ? label(open) : label}
      </button>
      {open && (
        <div
          ref={menu}
          className={`nav-menu absolute top-full mt-1 rounded-lg border shadow-xl max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain z-50 ${align === 'left' ? 'left-0' : 'right-0'}`}
          style={{ width, backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          {typeof children === 'function' ? children(() => setOpenOn(null)) : children}
        </div>
      )}
    </div>
  );
}

/** A menu's links, with the current page marked. */
export function MenuLinks({ items }) {
  const { pathname } = useLocation();
  return (
    <div className="py-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item, pathname);
        return (
          <Link
            key={item.path}
            to={item.path}
            aria-current={active ? 'page' : undefined}
            className="hover-bg-subtle flex items-center gap-3 px-4 py-2.5 text-sm transition-colors"
            style={{
              color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
              backgroundColor: active ? 'rgba(255, 255, 255, 0.05)' : 'transparent',
            }}
          >
            {Icon && <Icon size={16} />}
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
