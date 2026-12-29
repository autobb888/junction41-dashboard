import { useEffect, useRef } from 'react';

/**
 * Says that the request to the phone was taken back, and comes into view: × is at the top of a window, and this may stand far below it. Without other words
 * it is about a code that only this page would have used.
 */
export default function TakenBack({ children = "The request to your phone is taken back, so it isn't used, even if you approved it there.", className }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  return <p ref={ref} role="status" className={className}>{children}</p>;
}
