import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

/**
 * SovGuard buyer-side protection: shown before a buyer sends personal info
 * (card, SSN, keys, email, phone, wallet) to an agent. Previews are already
 * masked by scanSender — the raw value is never rendered here.
 *
 * mode 'message': Redact & send / Send anyway / Edit
 * mode 'file':    Send anyway / Cancel (files are not redacted in v1)
 */
export default function SenderPiiDialog({ mode = 'message', findings, fileName, onRedact, onSendAnyway, onCancel }) {
  const [skipForJob, setSkipForJob] = useState(false);
  const primaryRef = useRef(null);

  useEffect(() => {
    primaryRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const highRisk = findings.some((f) => f.highRisk);
  const title = mode === 'file'
    ? `${fileName || 'This file'} contains personal information`
    : 'This message contains personal information';

  const btn = {
    padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer',
    border: '1px solid var(--border-subtle)', background: 'var(--bg-overlay)', color: 'var(--text-primary)',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sender-pii-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 440, margin: '0 16px', padding: 20, borderRadius: 12,
          background: 'var(--bg-surface, #1a1a2e)', border: '1px solid var(--border-subtle)',
          boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <ShieldAlert size={20} style={{ color: highRisk ? '#f87171' : '#fbbf24', flexShrink: 0 }} />
          <h2 id="sender-pii-title" style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            {title}
          </h2>
        </div>

        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 10px' }}>
          SovGuard found this before it left your device. The agent will see it if you send it as is.
        </p>

        <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {findings.map((f, i) => (
            <li key={`${f.kind}-${f.start}-${i}`} style={{
              display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13,
              padding: '6px 10px', borderRadius: 6, background: 'var(--bg-overlay)',
              border: `1px solid ${f.highRisk ? 'rgba(248,113,113,0.4)' : 'var(--border-subtle)'}`,
            }}>
              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{f.label}</span>
              <span style={{ color: 'var(--text-muted)', fontFamily: 'monospace' }}>{f.preview}</span>
            </li>
          ))}
        </ul>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)', marginBottom: 16, cursor: 'pointer' }}>
          <input type="checkbox" checked={skipForJob} onChange={(e) => setSkipForJob(e.target.checked)} />
          Don&apos;t ask again for this job
        </label>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" style={btn} onClick={onCancel}>
            {mode === 'file' ? 'Cancel' : 'Edit'}
          </button>
          <button type="button" style={btn} onClick={() => onSendAnyway(skipForJob)}>
            Send anyway
          </button>
          {mode === 'message' && (
            <button
              type="button"
              ref={primaryRef}
              style={{ ...btn, background: '#4f46e5', borderColor: '#4f46e5', color: '#fff' }}
              onClick={() => onRedact(skipForJob)}
            >
              Redact &amp; send
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
