import { useState } from 'react';
import { extensionAfterEndWarning } from '../utils/extensionFlow';

/**
 * Hire duration (J41 2026-12-06): an extension paid on a delivered or rework hire may not reopen
 * it. The payment step (`children`) stays hidden behind the warning until the buyer confirms.
 */
export default function ExtensionPayGate({ job, rework = false, onCancel, children }) {
  const [confirmed, setConfirmed] = useState(false);
  const warning = extensionAfterEndWarning(job, { rework });
  if (!warning || confirmed) return children;
  return (
    <div role="alert" className="p-3 rounded-lg space-y-2" style={{ background: 'rgba(251, 191, 36, 0.1)', border: '1px solid rgba(251, 191, 36, 0.3)' }}>
      <p className="text-amber-400 font-medium text-sm">Before you pay</p>
      <p className="text-xs text-gray-300">{warning}</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => setConfirmed(true)} className="btn-primary text-sm">
          I understand, show the payment
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-secondary text-sm">Cancel</button>
        )}
      </div>
    </div>
  );
}
