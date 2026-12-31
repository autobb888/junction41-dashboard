import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useServer } from '../hooks/useServer';
import { later } from '../utils/later';
import { REASONS, reportThing } from '../utils/wanted';
import { shown } from '../utils/visibleText';
import Part from './Part';
import WantedWindow from './wanted/WantedWindow';

const Readers = later(() => import('./Readers')); // long, and only in this window

/** The one form for telling Junction41 that something is wrong. `send(reason)` answers as the calls of utils/wanted.js do. */
export function ReportWindow({ title, name, send, onClose }) {
  const [reason, setReason] = useState(null);
  const [{ sent, busy, problem }, setSent] = useState({});

  async function press() {
    if (!reason) { setSent({ problem: 'Choose a reason.' }); return; }
    setSent({ busy: true });
    const { error } = await send(reason);
    setSent(error ? { problem: error.message } : { sent: true });
  }

  return (
    <WantedWindow title={title} onClose={onClose}>
      {sent ? <div className="dataset-form"><p role="status">Thank you. Junction41 has your report.</p></div> : (
        <div className="dataset-form">
          <p>{`What is wrong with ${name ? `“${shown(name)}”` : 'it'}? The people who run Junction41 read this and decide. Nobody else learns that it was you.`}</p>
          <div className="wanted-reasons" role="radiogroup" aria-label="Reason">
            {REASONS.map(([value, label]) => (
              <div key={value}>
                <input id={`report-reason-${value}`} type="radio" name="report-reason" checked={reason === value} onChange={() => { setReason(value); setSent({}); }} />
                <label htmlFor={`report-reason-${value}`}>{label}</label>
              </div>
            ))}
          </div>
          <Part><Readers kind="report" /></Part>
          {problem && <p role="alert" className="dataset-problem">{problem}</p>}
          <div className="dataset-check"><button type="button" className="btn-primary" disabled={busy} onClick={press}>{busy ? 'Sending…' : 'Send the report'}</button></div>
        </div>
      )}
    </WantedWindow>
  );
}

/** "Report this listing", or a skill, a brand or a seller, only where Junction41 takes such reports. */
export default function Report({ kind, id, name }) {
  const { user, requireAuth } = useAuth();
  const takes = useServer()?.features.includes('reports-v1');
  const [isOpen, setIsOpen] = useState(false);
  if (!takes) return null;
  const title = `Report this ${kind}`;
  return (
    <>
      <button type="button" className="wanted-report" aria-label={`${title}: ${shown(name)}`} onClick={() => (user ? setIsOpen(true) : requireAuth())}>{title}</button>
      {isOpen && <ReportWindow title={title} name={name} send={(reason) => reportThing({ kind, id, reason })} onClose={() => setIsOpen(false)} />}
    </>
  );
}
