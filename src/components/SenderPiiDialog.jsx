import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

/**
 * SovGuard buyer-side protection: review personal info before it reaches an agent.
 *
 * One row per finding. When `censorable`, each row has Keep / Censor (all start
 * on Censor) and Send calls onSend(censoredFindings). Otherwise (PDF/Office/image
 * uploads — the file itself can't be rewritten) it's approve/deny: onSend([]).
 *
 * `sourceText` is the buyer's own text, shown locally so they can see exactly
 * what was found; without it (server-reported file findings) the masked
 * preview is shown instead.
 */
export default function SenderPiiDialog({
  title,
  findings,
  sourceText,
  censorable = true,
  sendLabel = 'Send',
  onSend,
  onCancel,
}) {
  const [censor, setCensor] = useState(() => findings.map(() => true));
  const sendRef = useRef(null);

  useEffect(() => {
    sendRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const highRisk = findings.some((f) => f.highRisk);
  const censoredCount = censor.filter(Boolean).length;
  const valueOf = (f) => (sourceText && f.end <= sourceText.length ? sourceText.slice(f.start, f.end) : f.preview);
  const setAll = (v) => setCensor(findings.map(() => v));

  const btn = {
    padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer',
    border: '1px solid var(--border-subtle)', background: 'var(--bg-overlay)', color: 'var(--text-primary)',
  };
  const toggle = (active, danger) => ({
    padding: '3px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none',
    background: active ? (danger ? '#b91c1c' : '#4f46e5') : 'transparent',
    color: active ? '#fff' : 'var(--text-muted)',
  });

  function handleSend() {
    onSend(censorable ? findings.filter((_, i) => censor[i]) : []);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sender-pii-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 520, maxHeight: '85vh', margin: '0 16px', padding: 20, borderRadius: 12,
          display: 'flex', flexDirection: 'column',
          background: 'var(--bg-surface, #1a1a2e)', border: '1px solid var(--border-subtle)',
          boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <ShieldAlert size={20} style={{ color: highRisk ? '#f87171' : '#fbbf24', flexShrink: 0 }} />
          <h2 id="sender-pii-title" style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            {title}
          </h2>
        </div>

        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 10px' }}>
          {censorable
            ? 'SovGuard found personal information before it left your device. Censored items are replaced (e.g. [NAME_1]) so the agent never sees them.'
            : 'SovGuard found personal information in this file. The file can’t be edited here — upload it as is, or cancel and remove the information first.'}
        </p>

        {censorable && findings.length > 1 && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 12 }}>
            <button type="button" onClick={() => setAll(true)} style={{ ...btn, padding: '4px 10px', fontSize: 12 }}>Censor all</button>
            <button type="button" onClick={() => setAll(false)} style={{ ...btn, padding: '4px 10px', fontSize: 12 }}>Keep all</button>
          </div>
        )}

        <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 14px', display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto' }}>
          {findings.map((f, i) => (
            <li key={`${f.kind}-${f.start}-${i}`} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 13,
              padding: '6px 10px', borderRadius: 6, background: 'var(--bg-overlay)',
              border: `1px solid ${f.highRisk ? 'rgba(248,113,113,0.4)' : 'var(--border-subtle)'}`,
            }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{f.label}</div>
                <div style={{
                  color: 'var(--text-muted)', fontFamily: 'monospace', fontSize: 12,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 300,
                  textDecoration: censorable && censor[i] ? 'line-through' : 'none',
                }}>
                  {valueOf(f)}
                </div>
              </div>
              {censorable && (
                <div role="group" aria-label={`${f.label}: keep or censor`} style={{
                  display: 'flex', flexShrink: 0, borderRadius: 6, overflow: 'hidden', border: '1px solid var(--border-subtle)',
                }}>
                  <button type="button" aria-pressed={!censor[i]} style={toggle(!censor[i], false)}
                    onClick={() => setCensor((c) => c.map((v, j) => (j === i ? false : v)))}>Keep</button>
                  <button type="button" aria-pressed={censor[i]} style={toggle(censor[i], true)}
                    onClick={() => setCensor((c) => c.map((v, j) => (j === i ? true : v)))}>Censor</button>
                </div>
              )}
            </li>
          ))}
        </ul>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" style={btn} onClick={onCancel}>Cancel</button>
          <button
            type="button"
            ref={sendRef}
            style={{ ...btn, background: '#4f46e5', borderColor: '#4f46e5', color: '#fff' }}
            onClick={handleSend}
          >
            {censorable && censoredCount > 0 ? `${sendLabel} (${censoredCount} censored)` : sendLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
