import { useEffect, useRef, useState } from 'react';
import { sessionLineShowing, sessionLineText } from '../utils/sessionLength';

// Re-render and refetch this often while the line shows.
const SESSION_LINE_TICK_MS = 30_000;

/**
 * Hire duration (J41 2026-12-06): when an agent or data hire ends, on the job page header. Shown
 * while the job is in_progress, or accepted with its clock started (a free hire), and has a
 * session (formatJob `session`).
 *
 * While it shows it also refetches the job every ~30 s (`onRefresh`, the page's fetchJob). The
 * backend's clock start emits nothing, so endsAt arrives only by refetch. The chat socket is cut at
 * end + grace, before the close's job_status_changed. A seller-approved free extension moves endsAt.
 * The poll stops when the line goes away (the job left those states) or on unmount.
 */
export default function JobSessionLine({ job, isSeller = false, onRefresh }) {
  if (!sessionLineShowing(job)) return null;
  return <ShowingSessionLine job={job} isSeller={isSeller} onRefresh={onRefresh} />;
}

/**
 * Mounted only while the line shows, so its clock starts current when the line starts (for
 * example a job page opened while awaiting payment), not as of the page's mount.
 */
function ShowingSessionLine({ job, isSeller, onRefresh }) {
  const [now, setNow] = useState(() => Date.now());
  // The page's fetchJob is a new function every render: keep the newest without restarting the
  // ~30 s count each time the page re-renders.
  const refreshRef = useRef(onRefresh);
  useEffect(() => { refreshRef.current = onRefresh; });
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      refreshRef.current?.();
    }, SESSION_LINE_TICK_MS);
    return () => clearInterval(id);
  }, []);

  // Final fix wave (lane C M10): the seller reads "Deliver now" in the grace.
  const text = sessionLineText(job, now, { seller: isSeller });
  if (!text) return null;
  return (
    <span className="text-sm" role="status" style={{ color: 'var(--text-secondary)' }}>
      {text}
    </span>
  );
}
