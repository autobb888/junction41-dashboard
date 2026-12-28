import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

function placeOf(hash) {
  try { return document.getElementById(decodeURIComponent(hash.slice(1))); } catch { return null; }
}

/**
 * A page that you open by a link starts at its top, or at the anchor the link names. After back and forward (POP) the browser
 * goes to the place you left, and a change of the filters or the anchor alone moves nothing.
 */
export default function PageStart() {
  const { pathname, hash } = useLocation();
  const how = useNavigationType();
  const last = useRef(pathname);
  useLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    if (how === 'POP') return;
    const place = hash && placeOf(hash);
    if (place) place.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash, how]);
  return null;
}
