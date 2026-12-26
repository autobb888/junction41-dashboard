import { useState } from 'react';
import { usePromises } from '../hooks/usePromises';
import { NOTHING_BACK } from '../utils/promises';

/** The lines, as usePromises has them. A seller who gives nothing back says so in the first one, and it stands out. */
export function PromiseLines({ state, promises, look }) {
  if (state === 'reading') return <p role="status">Reading what the seller promises…</p>;
  if (state === 'failed') return <p role="alert">What the seller promises can&apos;t be shown right now. <button type="button" onClick={look}>Try again</button></p>;
  if (!promises) return <p role="alert">This page can&apos;t read what the seller promises here. Ask the seller before you pay.</p>;
  return (
    <ul>
      {promises.lines.map((line) => <li key={line} data-nothing={(promises.nothingBack && line === NOTHING_BACK) || undefined}>{line}</li>)}
    </ul>
  );
}

const TITLE = 'What the seller promises';

/** Above a place to sign: always open. */
export default function SellerPromises({ of }) {
  return (
    <section className="seller-promises" aria-label={TITLE}>
      <h4>{TITLE}</h4>
      <PromiseLines {...of} />
    </section>
  );
}

/** On a page with several listings: `isOpen` at first, or read when somebody opens it. What gives nothing back is said without a press. */
export function ListingPromises({ listing, isOpen = false }) {
  const [open, setOpen] = useState(isOpen);
  const of = usePromises(listing, { off: !open });
  return (
    <details className="seller-promises" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{TITLE}{!open && listing.givesNothingBack && <span data-nothing="true">: {NOTHING_BACK}</span>}</summary>
      {open && <PromiseLines {...of} />}
    </details>
  );
}
