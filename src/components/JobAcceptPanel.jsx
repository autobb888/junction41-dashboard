// The inbox's job-request panel: accept a job by signing the acceptance message (CLI / GUI), or, final fix wave
// (lane D I-3), with Verus Mobile through the shared seller-action phone panel.
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import SignCopyButtons from './SignCopyButtons';
import AuthenticityCard from './AuthenticityCard';
import AcceptPhonePanel from './AcceptPhonePanel';
import { signMessageCommand } from '../utils/shellQuote';
import { refusalText } from '../utils/sealedHire';

export default function JobAcceptPanel({ job, onAccepted }) {
  const { user } = useAuth();
  const [timestamp] = useState(Math.floor(Date.now() / 1000));
  const [signature, setSignature] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  // Seller-only (D1): the acceptance is the sovagent's signature.
  const isSeller = !!user?.verusId && user.verusId === job.sellerVerusId;

  const signMsg = `J41-ACCEPT|Job:${job.jobHash}|Buyer:${job.buyerVerusId}|Amt:${job.amount} ${job.currency}|Ts:${timestamp}|I accept this job and commit to delivering the work.`;
  const displayMsg = signMsg;
  const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
  const command = signMessageCommand(idName, signMsg);

  async function handleAccept() {
    if (!signature.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/v1/jobs/${job.id}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timestamp, signature: signature.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(refusalText(data, 'Failed to accept job'));
      onAccepted?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ marginTop: 20 }} className="space-y-4">
      {/* The buyer's authenticity card: information for the decision, never a block */}
      {job.buyerVerusId && <AuthenticityCard identity={job.buyerVerusId} role="buyer" compact />}
      <h4 className="text-white font-medium">Accept This Job</h4>
      <p className="text-gray-400 text-sm">
        Sign the message below to accept this job request.
      </p>

      {/* Message to sign */}
      <pre className="bg-gray-950 rounded-lg p-4 text-xs text-gray-300 font-mono whitespace-pre-wrap">
        {displayMsg}
      </pre>

      {/* Command */}
      <div className="bg-gray-950 rounded-lg p-3">
        <div className="flex justify-between items-center mb-2">
          <span className="text-xs text-gray-400">Run this command:</span>
          <SignCopyButtons command={command} message={signMsg} />
        </div>
        <code className="text-xs text-verus-blue break-all">{command}</code>
      </div>

      {/* Signature input */}
      <div>
        <label className="block text-sm text-gray-400 mb-1">Paste Signature</label>
        <input
          type="text"
          value={signature}
          onChange={(e) => setSignature(e.target.value)}
          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:border-verus-blue focus:outline-none"
          placeholder="AW1B..."
        />
      </div>

      {error && <p className="text-red-400 text-sm">{error}</p>}

      <button
        onClick={handleAccept}
        disabled={!signature.trim() || loading}
        className="btn-primary w-full"
      >
        {loading ? 'Accepting...' : 'Accept Job'}
      </button>

      {/* Final fix wave (lane D I-3): the same acceptance signed in Verus Mobile, for an owner with no CLI. */}
      {isSeller && !phoneOpen && (
        <button onClick={() => setPhoneOpen(true)} disabled={loading} className="btn-secondary w-full">
          Accept with Verus Mobile
        </button>
      )}
      {isSeller && phoneOpen && (
        <AcceptPhonePanel job={job} onDone={() => { setPhoneOpen(false); onAccepted?.(); }} onCancel={() => setPhoneOpen(false)} />
      )}
    </div>
  );
}
