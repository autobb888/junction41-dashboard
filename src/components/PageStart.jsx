import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { READ_LIMIT_MS } from '../utils/said';

function placeOf(hash) {
  try { return document.getElementById(decodeURIComponent(hash.slice(1))); } catch { return null; }
}
const entry = () => window.history.state?.key ?? 'default'; // the router's name for a step in the browser's history
const BY_HAND = ['wheel', 'touchstart', 'pointerdown', 'keydown'];

/** Goes to `y` as soon as the page is long enough, unless the person moves it themselves (`onEnd`: either way). Returns what stops it. */
function goBackTo(y, onEnd) {
  const from = Date.now();
  const stop = () => {
    clearInterval(timer);
    BY_HAND.forEach((what) => window.removeEventListener(what, end));
  };
  const end = () => { stop(); onEnd(); };
  const timer = setInterval(() => {
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) < 2 || Date.now() - from >= READ_LIMIT_MS) end();
  }, 50);
  BY_HAND.forEach((what) => window.addEventListener(what, end, { passive: true }));
  return stop;
}

/**
 * A page that you open by a link starts at its top, or at the anchor the link names. Back and forward (POP) go to the place you
 * left: the browser does that by itself only while the page is as long as it was, and a list that is read again isn't.
 * A change of the filters or the anchor alone moves nothing.
 */
export default function PageStart() {
  const { pathname, hash, key } = useLocation();
  const how = useNavigationType();
  const last = useRef(pathname);
  const places = useRef(new Map()); // step in the history → how far down it was
  const goal = useRef(null);

  // Before the router's own listener, which is set after this one: there the page of before is still the one on the screen.
  useLayoutEffect(() => {
    const note = () => { if (goal.current === null) places.current.set(entry(), window.scrollY); };
    const leave = () => { goal.current = places.current.get(entry()) || null; };
    window.addEventListener('scroll', note, { passive: true });
    window.addEventListener('popstate', leave);
    return () => { window.removeEventListener('scroll', note); window.removeEventListener('popstate', leave); };
  }, []);

  useLayoutEffect(() => {
    const isOther = last.current !== pathname;
    last.current = pathname;
    if (isOther && how === 'POP' && goal.current !== null) return goBackTo(goal.current, () => { goal.current = null; });
    goal.current = null;
    if (!isOther || how === 'POP') return undefined;
    const place = hash && placeOf(hash);
    if (place) place.scrollIntoView();
    else window.scrollTo(0, 0);
    return undefined;
  }, [pathname, hash, how, key]);
  return null;
}
