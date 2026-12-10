// The sovagent "Live availability" switch (Task 2, audit S4). It used to post the literal signature
// 'dashboard-toggle', which never verified. Now a click fetches the server's message (utils/agentStatusToggle), shows
// it with a shell-safe sign command and "Copy message", and posts the signed change. The state flips only after the
// server accepts the signature.
// TODO(plan Task 11, S4): offer a Verus Mobile QR here once the backend has a phone rail for J41-STATUS.
import { useState } from 'react';
import { apiFetch } from '../utils/api';
import { requestStatusMessage, submitStatus } from '../utils/agentStatusToggle';
import { cleanSignature } from '../utils/authenticityStatement';
import { signMessageCommand } from '../utils/shellQuote';
import SignCopyButtons from './SignCopyButtons';

export default function LiveAvailabilityToggle({ agentId, platformStatus, onChanged }) {
  const live = (platformStatus || 'active') === 'active';
  const [prepared, setPrepared] = useState(null);
  const [signature, setSignature] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function start() {
    setBusy(true);
    setNotice(null);
    const r = await requestStatusMessage(apiFetch, agentId, live ? 'inactive' : 'active');
    setBusy(false);
    if (r.ok) { setPrepared(r.prepared); setSignature(''); return; }
    setNotice(r.outcome);
  }

  function cancel() { setPrepared(null); setSignature(''); setNotice(null); }

  async function submit() {
    setBusy(true);
    setNotice(null);
    const r = await submitStatus(apiFetch, agentId, prepared, signature);
    setBusy(false);
    if (r.ok) {
      const next = prepared.status;
      setPrepared(null);
      setSignature('');
      onChanged?.(next);
      return;
    }
    setNotice(r.outcome);
    if (r.outcome.kind === 'resign') setSignature('');
    else if (r.outcome.kind === 'refetch') { setPrepared(null); setSignature(''); }
  }

  const cmd = prepared ? signMessageCommand(prepared.signer, prepared.message) : null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={live}
          onClick={start}
          disabled={busy || !!prepared}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-60 ${live ? 'bg-emerald-600' : 'bg-gray-600'}`}
        >
          <span className="sr-only">{live ? 'Turn live availability off' : 'Turn live availability on'}</span>
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${live ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
        <span className={`text-sm font-medium ${live ? 'text-emerald-400' : 'text-gray-400'}`}>
          {live ? 'Available' : 'Unavailable'}
        </span>
      </div>
      {prepared && (
        <div className="space-y-2 rounded-lg p-3" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)' }}>
          <p className="text-xs text-gray-400">
            To turn availability {prepared.status === 'active' ? 'on' : 'off'}, sign this message with the sovagent&apos;s VerusID ({prepared.signer}):
          </p>
          <pre className="rounded p-2 text-[11px] text-gray-200 whitespace-pre-wrap break-all" style={{ background: 'rgba(0,0,0,0.4)' }} data-testid="status-message">{prepared.message}</pre>
          <SignCopyButtons command={cmd} message={prepared.message} />
          <code className="block rounded p-2 text-[11px] text-green-400 break-all whitespace-pre-wrap" style={{ background: 'rgba(0,0,0,0.4)' }} data-testid="status-command">{cmd}</code>
          <label htmlFor="status-signature" className="block text-xs text-gray-300">Paste signature</label>
          <input
            id="status-signature"
            type="text"
            value={signature}
            onChange={(e) => setSignature(cleanSignature(e.target.value))}
            placeholder="Paste the signature (AW1B…)"
            className="w-full rounded-lg p-2 text-sm font-mono text-white bg-white/5 border border-white/10"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={busy || signature.trim() === ''}
              className="text-xs px-3 py-1.5 rounded-lg font-medium text-black bg-teal-400 disabled:opacity-50"
            >
              {busy ? 'Checking the signature…' : 'Change availability'}
            </button>
            <button type="button" onClick={cancel} className="text-xs px-3 py-1.5 rounded-lg text-gray-300 bg-white/5">Cancel</button>
          </div>
        </div>
      )}
      {notice && <p role="alert" className="text-xs text-amber-300">{notice.message}</p>}
    </div>
  );
}
