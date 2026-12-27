import { useState } from 'react';
import { shown } from '../../utils/visibleText';
import { hideCard, REASONS, showCard } from '../../utils/wanted';
import WarningBadge from '../WarningBadge';

const SAYS = Object.fromEntries(REASONS);

/** For the operator: what people reported about cards of wanted data, and the button that hides a card. Nobody is told who reported. */
export default function WantedReports({ reports, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  async function press({ cardId, hidden }) {
    setBusy(true);
    const { error } = await (hidden ? showCard(cardId) : hideCard(cardId));
    setBusy(false);
    setProblem(error?.message ?? null);
    if (!error) onChanged();
  }
  if (reports.length === 0) return <p className="dataset-note">Nobody has reported a card</p>;
  return (
    <>
      {problem && <p role="alert" className="dataset-problem">{problem}</p>}
      <ul className="wanted-reports">
        {reports.map((r) => (
          <li key={[r.cardId, r.reason, r.seller, r.datasetId].join(' ')}>
            <p><b>{shown(r.topic)}</b></p>
            <p>{`${SAYS[r.reason] ?? r.reason}. ${r.reports} ${r.reports === 1 ? 'report' : 'reports'}, the last on ${r.lastOn}.`}</p>
            {r.seller && <p>{`About an answer. Seller: ${r.seller}`}<WarningBadge account={r.seller} name={r.seller} />{`, dataset: ${shown(r.datasetId)}`}</p>}
            {r.place && <p>{`Place: ${shown(r.place)}`}</p>}
            <p>{`Columns: ${r.columns.map(shown).join(', ')}`}</p>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => press(r)}>{r.hidden ? 'Show it again' : 'Hide the card'}</button>
          </li>
        ))}
      </ul>
    </>
  );
}
