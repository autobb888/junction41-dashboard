import { useEffect, useState } from 'react';
import { sessionLineText } from '../utils/sessionLength';

// Re-render this often so "Session ends at" turns into "wrapping up" without a reload.
const SESSION_LINE_TICK_MS = 30_000;

/**
 * Hire duration (J41 2026-12-06): when an agent or data hire ends, on the job page header. Shown
 * only while the job is in_progress and has a session (formatJob `session`).
 */
export default function JobSessionLine({ job }) {
  const [now, setNow] = useState(() => Date.now());
  const ticking = job?.status === 'in_progress' && Boolean(job?.session);
  useEffect(() => {
    if (!ticking) return undefined;
    const id = setInterval(() => setNow(Date.now()), SESSION_LINE_TICK_MS);
    return () => clearInterval(id);
  }, [ticking]);

  const text = sessionLineText(job, now);
  if (!text) return null;
  return (
    <span className="text-sm" role="status" style={{ color: 'var(--text-secondary)' }}>
      {text}
    </span>
  );
}
