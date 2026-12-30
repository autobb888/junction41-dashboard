import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useWarning } from '../hooks/useWarning';
import { labelOf, linesOf } from '../utils/warningLines';

const EDGE = 8; // px between the lines and the edge of the window

const Triangle = () => <svg viewBox="0 0 12 11" width="12" height="11" aria-hidden="true"><path d="M6 0 12 11H0z" /><path d="M5.4 4h1.2v3.2H5.4zM5.4 8h1.2v1.3H5.4z" /></svg>;

/** Beside the badge, over everything else, and never out of the window. */
function place(lines, badge) {
  lines.showPopover?.(); // where a browser hasn't that, its place alone has to do
  const at = badge.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = lines;
  const isLow = at.bottom + 6 + h > window.innerHeight - EDGE;
  lines.style.left = `${Math.max(EDGE, Math.min(at.left, window.innerWidth - w - EDGE))}px`;
  lines.style.top = `${isLow ? Math.max(EDGE, at.top - 6 - h) : at.bottom + 6}px`;
}

function Lines({ id, lines, name, badge, onClose }) {
  const box = useRef(null);
  useLayoutEffect(() => { if (box.current && badge.current) place(box.current, badge.current); }, [badge]);
  useEffect(() => {
    const press = (e) => { if (!badge.current?.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; // the window that it stands in stays open
    const move = (e) => { if (!box.current?.contains(e.target)) onClose(); };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('scroll', move, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', move, true);
      window.removeEventListener('resize', onClose);
    };
  }, [badge, onClose]);
  return (
    <span ref={box} id={id} role="alert" popover="manual" className="warning-badge-lines">
      <b>{`Warning about ${name}`}</b>
      {lines.map((w) => <span key={w.text}>{`${w.text}.`}{w.sellerSays && ` They say: ${w.sellerSays}`}</span>)}
    </span>
  );
}

/**
 * On an account that is known for something bad: right after its name, wherever that stands. `warning`, where Junction41 gave it with the account
 * (null: there is none); else it is asked for, with those of the whole page in one question. It brings the space before it. A tap opens the lines, which are Junction41's
 * words. It is a span, because it also stands inside of links and buttons, and it never presses those. `isMark`: the triangle without the word, for a
 * place that has no room for both the name and the word.
 */
export default function WarningBadge({ account, warning, name = 'this account', isMark = false }) {
  const id = useId();
  const badge = useRef(null);
  const asked = useWarning(warning === undefined ? account : undefined);
  const [isOpen, setIsOpen] = useState(false);
  const [close] = useState(() => () => setIsOpen(false));
  const lines = linesOf(warning === undefined ? asked : warning);
  if (lines.length === 0) return null;
  const label = labelOf(lines);
  const stay = (e) => { e.preventDefault(); e.stopPropagation(); };
  const turn = (e) => { stay(e); setIsOpen(!isOpen); };
  return (<>{' '}
    <span ref={badge} className={`warning-badge${isMark ? ' warning-mark' : ''}`} data-warning onClick={stay} onMouseDown={stay}>
      <span
        role="button" tabIndex={0} className="warning-badge-tap" aria-expanded={isOpen} aria-controls={id} aria-label={`Warning about ${name}${label ? `: ${label}` : ''}. ${isOpen ? 'Close it' : 'Show what it says'}`}
        onClick={turn} onBlur={close} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') turn(e); }}
      >
        <Triangle />{!isMark && ` ${label ?? 'Warning'}`}
      </span>
      {isOpen && <Lines id={id} lines={lines} name={name} badge={badge} onClose={close} />}
    </span>
  </>);
}
