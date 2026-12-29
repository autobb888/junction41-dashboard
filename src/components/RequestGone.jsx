import { useEffect, useRef } from 'react';

/**
 * Says why a request to the phone isn't there any more, and comes into view: it may stand far from where somebody looks. Without other words it is about one
 * that was taken back, for a code that only this page would have used.
 */
export default function RequestGone({ children = "The request to your phone is taken back, so it isn't used, even if you approved it there.", role = 'status', className }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  return <p ref={ref} role={role} className={className}>{children}</p>;
}
