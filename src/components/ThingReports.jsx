import { useState } from 'react';
import { shown } from '../utils/visibleText';
import { hideThing, REASONS } from '../utils/wanted';
import WarningBadge from './WarningBadge';

const SAYS = Object.fromEntries(REASONS);
const KINDS = { listing: 'Listing', skill: 'Skill', brand: 'Brand' };

/** For the operator: what people reported about listings, skills and brands, never by whom, and the button that hides a listing or a skill. */
export default function ThingReports({ reports, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  async function press({ kind, id, hidden, reason }) {
    setBusy(true);
    const { error } = await hideThing({ kind, id, reason: hidden ? null : reason });
    setBusy(false);
    setProblem(error?.message ?? null);
    if (!error) onChanged();
  }
  if (reports.length === 0) return <p className="dataset-note">Nobody has reported a listing, a skill or a brand</p>;
  return (
    <>
      {problem && <p role="alert" className="dataset-problem">{problem}</p>}
      <ul className="wanted-reports">
        {reports.map((r) => (
          <li key={[r.kind, r.id, r.reason].join(' ')}>
            <p><b>{`${KINDS[r.kind] ?? r.kind}: ${shown(r.name ?? r.id)}`}</b></p>
            <p>{`${SAYS[r.reason] ?? r.reason}. ${r.reports} ${r.reports === 1 ? 'report' : 'reports'}, the last on ${r.lastOn}.`}</p>
            {r.seller && <p>{`From: ${r.seller}`}<WarningBadge account={r.seller} name={r.seller} /></p>}
            {r.kind !== 'brand' && <button type="button" className="btn-secondary" disabled={busy} onClick={() => press(r)}>{r.hidden ? 'Show it again' : 'Hide it'}</button>}
          </li>
        ))}
      </ul>
    </>
  );
}
