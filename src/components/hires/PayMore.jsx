import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';
import { jsonBody } from '../../utils/fetchWithin';
import { extensionLegState } from '../../utils/legPay';
import { payTo } from '../../utils/payCode';
import { payeeText } from '../../utils/payee';
import { apiErrorMessage } from '../../utils/paymentState';
import ExtensionPayGate from '../ExtensionPayGate';
import LegPayPanel from '../LegPay';
import PaidDirectly from '../PaidDirectly';

/**
 * Pays what both agreed on top of a sealed hire. `more`: one of the worker's `toPay` (src/hires/steps.js), whose address and amount are the only ones that
 * are shown here. Junction41 is told of a transaction, and says which part it has seen.
 */
export default function PayMore({ job, more: { id, what, amount, fee, currency, payTo: address, paid }, onDone, onClose }) {
  const { user } = useAuth();
  const [error, setError] = useState(null);
  const [isSending, setIsSending] = useState(false);

  async function submit(body) {
    setError(null);
    setIsSending(true);
    try {
      const res = await apiFetch(`/v1/jobs/${job.id}/extensions/${id}/payment`, { method: 'POST', ...jsonBody(body) });
      if (!res.ok) setError(apiErrorMessage(await res.json().catch(() => null), "Junction41 didn't take this number. Try again."));
      return res.ok;
    } catch {
      setError("Your number didn't arrive. Try again.");
      return false;
    } finally {
      setIsSending(false);
    }
  }

  return (
    <ExtensionPayGate job={job} rework={what === 'rework'} onCancel={onClose}>
      <div className="step-form">
        {!paid.agent && <PaidDirectly seller={job.sellerVerusId} runBy={job.runBy} />}
        <LegPayPanel
          jobId={job.id} leg={{ kind: what === 'rework' ? 'rework' : 'extension', id }} payTo={{ agent: address, fee: payTo(job).fee }} payee={payeeText(job.runBy)} amount={Number(amount)} fee={Number(fee)}
          currency={currency} buyer={user} open={{ agent: !paid.agent, fee: !paid.fee }} closeWhenRecorded submitting={isSending}
          readState={async () => {
            const res = await apiFetch(`/v1/jobs/${job.id}/extensions`);
            return res.ok ? extensionLegState((await res.json()).data?.find((row) => row.id === id)) : null;
          }}
          onSubmit={submit} onDone={onDone}
        />
        {error && <p role="alert" className="dataset-problem">{error}</p>}
        <button type="button" className="btn-secondary text-sm" onClick={onClose}>Close</button>
      </div>
    </ExtensionPayGate>
  );
}
