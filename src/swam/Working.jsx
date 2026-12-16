import { useEffect, useState } from 'react';
import { elapsedText } from './waiting';

const HOUR_MS = 3_600_000;

function Elapsed({ since }) {
  const [now, setNow] = useState(() => Date.now());
  const every = now - since < HOUR_MS ? 1000 : 60_000;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return <span aria-hidden="true">{elapsedText(now - since)}</span>;
}

/** What the sovagent is known to be doing, above the text box. Nothing when it is your turn. */
export default function Working({ name, connected, writing, waiting }) {
  const says = !connected ? 'Connecting…' : writing ? `${name} is writing` : waiting && (waiting.seen ? `${name} has read it` : `Waiting for ${name}`);
  if (!says) return null;
  return (
    <p className="swam-working">
      <span className="swam-spin" aria-hidden="true" />
      <b role="status">{says}</b>
      {connected && !writing && <Elapsed since={waiting.since} />}
    </p>
  );
}
