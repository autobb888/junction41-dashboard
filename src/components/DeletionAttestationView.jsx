import { useState, useEffect } from 'react';
import { formatDateTime } from '../utils/date';
import UncheckedClaim from './UncheckedClaim';

const API_BASE = import.meta.env.VITE_API_URL || '';

/** The seller's signed claim that it deleted the job's data, when there is one. */
export default function DeletionAttestationView({ jobId }) {
  const [attestation, setAttestation] = useState(null);

  useEffect(() => {
    fetch(`${API_BASE}/v1/jobs/${jobId}/deletion-attestation`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.data) setAttestation(d.data); })
      .catch(() => {});
  }, [jobId]);

  if (!attestation) return null;
  if (attestation.signatureVerified !== true) return <UncheckedClaim />;

  return (
    <div className="rounded-lg border p-3" style={{ borderColor: '#10b98133', backgroundColor: '#10b98110' }}>
      <p className="text-sm text-emerald-400">Seller signed a deletion claim</p>
      <p className="text-xs text-gray-400 mt-1">
        Signed: {formatDateTime(attestation.createdAt)} • Signature checks out (shows who signed, not that data was erased)
      </p>
      <p className="text-xs text-gray-400 mt-1 italic">
        This is a legal commitment, not a technical guarantee.
      </p>
    </div>
  );
}
