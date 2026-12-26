import { useState } from 'react';
import { reportCard, REASONS } from '../../utils/wanted';
import WantedWindow from './WantedWindow';

/** Tells Junction41 that a card is wrong, or one answer on it (`answer`: { seller, datasetId, title }). */
export default function ReportWanted({ cardId, answer, onClose }) {
  const [reason, setReason] = useState(null);
  const [{ sent, busy, problem }, setSent] = useState({});

  async function send() {
    if (!reason) { setSent({ problem: 'Choose a reason.' }); return; }
    setSent({ busy: true });
    const { error } = await reportCard(cardId, { reason, ...(answer && { seller: answer.seller, datasetId: answer.datasetId }) });
    setSent(error ? { problem: error.message } : { sent: true });
  }

  return (
    <WantedWindow title={answer ? 'Report this answer' : 'Report this card'} onClose={onClose}>
      {sent ? <div className="dataset-form"><p role="status">Thank you. Junction41 has your report.</p></div> : (
        <div className="dataset-form">
          <p>{`What is wrong with ${answer ? `“${answer.title}”` : 'it'}? The people who run Junction41 read this and decide. Nobody else learns that it was you.`}</p>
          <div className="wanted-reasons" role="radiogroup" aria-label="Reason">
            {REASONS.map(([value, label]) => (
              <div key={value}>
                <input id={`wanted-reason-${value}`} type="radio" name="wanted-reason" checked={reason === value} onChange={() => { setReason(value); setSent({}); }} />
                <label htmlFor={`wanted-reason-${value}`}>{label}</label>
              </div>
            ))}
          </div>
          {problem && <p role="alert" className="dataset-problem">{problem}</p>}
          <div className="dataset-check"><button type="button" className="btn-primary" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send the report'}</button></div>
        </div>
      )}
    </WantedWindow>
  );
}
