import { useEffect, useMemo, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { groupFindings } from '../utils/pii-groups';

/**
 * SovGuard buyer-side protection: review personal info before it reaches an agent.
 *
 * One row per distinct item: every mention of the same name (or the same value
 * repeated) shares a row, so one Keep / Censor decision covers all of them.
 * When `censorable`, rows start on Censor and Send calls onSend(censoredFindings).
 * Otherwise (PDF/Office/image uploads — the file itself can't be rewritten) it's
 * approve/deny: onSend([]).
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
  const rows = useMemo(() => groupFindings(findings, sourceText), [findings, sourceText]);
  const [censor, setCensor] = useState(() => rows.map(() => true));
  const sendRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  useEffect(() => { onCancelRef.current = onCancel; }, [onCancel]);

  // Mount only: focus Send once (re-focusing on every parent render would move
  // focus mid-review when a chat message or typing indicator arrives).
  useEffect(() => {
    sendRef.current?.focus();
    // Capture phase + stopPropagation: Escape cancels this review only, not the
    // form modal underneath (hire, review, dispute…) that also listens for Escape.
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onCancelRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const highRisk = findings.some((f) => f.highRisk);
  const censoredCount = censor.filter(Boolean).length;
  const setAll = (v) => setCensor(rows.map(() => v));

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
    onSend(censorable ? rows.flatMap((r, i) => (censor[i] ? r.indices.map((j) => findings[j]) : [])) : []);
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm" style={{ zIndex: 1000 }} onClick={onCancel}>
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

        {censorable && rows.length > 1 && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 12 }}>
            <button type="button" onClick={() => setAll(true)} style={{ ...btn, padding: '4px 10px', fontSize: 12 }}>Censor all</button>
            <button type="button" onClick={() => setAll(false)} style={{ ...btn, padding: '4px 10px', fontSize: 12 }}>Keep all</button>
          </div>
        )}

        <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 14px', display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto' }}>
          {rows.map((f, i) => (
            <li key={f.key} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 13,
              padding: '6px 10px', borderRadius: 6, background: 'var(--bg-overlay)',
              border: `1px solid ${f.highRisk ? 'rgba(248,113,113,0.4)' : 'var(--border-subtle)'}`,
            }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                  {f.label}
                  {f.indices.length > 1 && (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{` \u00b7 ${f.indices.length} mentions`}</span>
                  )}
                </div>
                <div style={{
                  color: 'var(--text-muted)', fontFamily: 'monospace', fontSize: 12,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 300,
                  textDecoration: censorable && censor[i] ? 'line-through' : 'none',
                }}>
                  {f.display}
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
