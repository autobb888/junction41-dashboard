// Final fix wave (lane D I-3): "Accept with Verus Mobile" for a job request, one panel for every screen that offers the
// acceptance (the Jobs list, the job page, the inbox). It is the shared seller-action phone component
// (ActionPhoneSign, action "job_accept") with its Cancel button, which locks while the browser confirms.
import { useState } from 'react';
import ActionPhoneSign from './ActionPhoneSign';
import { SELLER_PHONE_NOTE } from '../utils/actionPhone';

export default function AcceptPhonePanel({ job, onDone, onCancel }) {
  const [locked, setLocked] = useState(false);
  return (
    <div className="mt-4">
      <ActionPhoneSign
        action="job_accept"
        payload={{ action: 'job_accept', jobId: job.id }}
        changeKey={job.id}
        onDone={onDone}
        onLockChange={setLocked}
        note={SELLER_PHONE_NOTE}
      />
      <button onClick={onCancel} disabled={locked} className="btn-secondary text-sm mt-2 disabled:opacity-50">
        Cancel
      </button>
    </div>
  );
}
