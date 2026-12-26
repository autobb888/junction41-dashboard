import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import SignCopyButtons from './SignCopyButtons';
import { signMessageCommand } from '../utils/shellQuote';
import ActionPhoneSign from './ActionPhoneSign';
import { HireReaders } from './Readers';
import { SELLER_PHONE_NOTE } from '../utils/actionPhone';
import { refusalText } from '../utils/sealedHire';

const API_BASE = import.meta.env.VITE_API_URL || '';

function buildSignCmd(idName, message) {
  return signMessageCommand(idName, message);
}

/**
 * Shared delivery panel used by JobsPage, JobActions, and Chat.
 *
 * Props:
 *   job          – job object (needs .id, .jobHash)
 *   onDelivered  – callback after successful delivery
 *   onCancel     – callback to close/hide the panel
 *   isSeller     – guard: only renders if true
 */
export default function DeliveryPanel({ job, onDelivered, onCancel, isSeller }) {
  const { user } = useAuth();
  const [hash, setHash] = useState('');
  const [msg, setMsg] = useState('');
  const [sig, setSig] = useState('');
  const [ts, setTs] = useState(() => Math.floor(Date.now() / 1000));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // Follow-up Task 11b (S7): the same delivery signed in Verus Mobile. The hash and message are what the phone signs;
  // they are locked while the confirm runs.
  const [phone, setPhone] = useState(false);
  const [phoneLocked, setPhoneLocked] = useState(false);

  if (!isSeller) return null;

  // A hire that began with the new order has a whole SHA-256 as its number. There a delivery names one too, or a dash for none.
  const isNewHire = /^[0-9a-f]{64}$/.test(job.jobHash);
  const deliveryHash = isNewHire ? hash.trim().toLowerCase() || '-' : hash.trim();
  const isWrongHash = isNewHire && deliveryHash !== '-' && !/^[0-9a-f]{64}$/.test(deliveryHash);
  const signMsg = `J41-DELIVER|Job:${job.jobHash}|Delivery:${deliveryHash}|Ts:${ts}|I have delivered the work for this job.`;
  const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
  const cmd = buildSignCmd(idName, signMsg);

  function refreshTimestamp() {
    setTs(Math.floor(Date.now() / 1000));
  }

  async function handleSubmit() {
    if (!sig.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const body = {
        signature: sig.trim(),
        timestamp: ts,
        deliveryMessage: msg || undefined,
      };
      if (deliveryHash) body.deliveryHash = deliveryHash;
      const res = await fetch(`${API_BASE}/v1/jobs/${job.id}/deliver`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(refusalText(data, 'Delivery failed'));
      onDelivered?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-gray-900 rounded-lg p-4 space-y-3 border border-gray-700">
      <h4 className="text-white font-medium text-sm">Mark as Delivered</h4>
      <HireReaders job={job} />

      <div>
        <label className="block text-xs text-gray-400 mb-1">Delivery Hash (optional)</label>
        <input
          type="text"
          aria-label="Delivery hash"
          value={hash}
          disabled={phoneLocked}
          onChange={e => setHash(e.target.value)}
          className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none"
          placeholder={isNewHire ? 'SHA-256 of the file: 64 digits' : 'IPFS hash, file hash, or URL hash (hex)...'}
        />
        {isWrongHash && <p role="alert" className="text-xs text-red-400 mt-1">This isn&apos;t a SHA-256: it has 64 digits from 0 to 9 and a to f. Leave the field empty if there is no file.</p>}
      </div>

      <div>
        <label className="block text-xs text-gray-400 mb-1">Delivery Message (optional)</label>
        <textarea
          aria-label="Delivery message"
          value={msg}
          disabled={phoneLocked}
          onChange={e => setMsg(e.target.value)}
          rows={2}
          maxLength={2000}
          className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:border-verus-blue focus:outline-none resize-none"
          placeholder="Describe what was delivered..."
        />
      </div>

      <button type="button" onClick={() => setPhone((v) => !v)} disabled={phoneLocked} className="text-xs px-3 py-1.5 rounded-lg text-gray-200 bg-white/10 disabled:opacity-50">
        {phone ? 'Close phone signing' : 'Sign with Verus Mobile'}
      </button>
      {phone && (!isWrongHash || phoneLocked) && (
        <ActionPhoneSign
          action="job_deliver"
          payload={{ action: 'job_deliver', jobId: job.id, deliveryHash, ...(msg ? { deliveryMessage: msg } : {}) }}
          changeKey={`${deliveryHash}\n${msg}`}
          onDone={() => onDelivered?.()}
          onLockChange={setPhoneLocked}
          note={SELLER_PHONE_NOTE}
        />
      )}

      <p className="text-gray-400 text-xs">
        Run this command in Verus CLI or Desktop console, then paste the <strong>signature</strong> below.
      </p>

      <div className="bg-gray-950 rounded p-3">
        <div className="flex justify-between items-center mb-1">
          <span className="mr-3 text-xs text-gray-400">Sign command:</span>
          <div className="flex items-center gap-2">
            <button
              onClick={refreshTimestamp}
              className="text-xs text-gray-500 hover:text-gray-300"
              title="Refresh timestamp"
            >
              ↻
            </button>
            <SignCopyButtons command={cmd} message={signMsg} />
          </div>
        </div>
        <div className="font-mono text-xs text-verus-blue break-all whitespace-pre-wrap select-all">
          {cmd}
        </div>
      </div>

      <div>
        <label className="block text-xs text-gray-400 mb-1">Paste Signature</label>
        <input
          type="text"
          value={sig}
          onChange={e => {
            let val = e.target.value;
            if (val.trim().startsWith('{')) {
              try { const p = JSON.parse(val.trim()); if (p.signature) val = p.signature; } catch { /* not JSON */ }
            }
            setSig(val);
          }}
          className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
          placeholder="AW1B..."
        />
      </div>

      {error && (
        <div className="text-red-400 text-sm">{error}</div>
      )}

      <div className="flex gap-2">
        <button
          onClick={handleSubmit}
          disabled={!sig.trim() || loading || isWrongHash}
          className="btn-primary text-sm"
        >
          {loading ? 'Submitting...' : 'Submit Delivery'}
        </button>
        <button onClick={onCancel} disabled={phoneLocked} className="btn-secondary text-sm">Cancel</button>
      </div>
    </div>
  );
}
