import { useState, useRef } from 'react';
import { useToast } from '../Toast';
import { ACCEPTED_FILES, useStagedFile } from '../../hooks/useStagedFile';
import { apiFetch } from '../../utils/api';
import { budgetPaymentFromInvoice } from '../../utils/legPay';
import StagedFile from './StagedFile';

/** The job page's text box: text (held by the caller as `draft`), one file, or an added budget. */
export default function ChatComposer({ chat, job, user, disabled, draft, onDraft, placeholder = '', onJobStatusChanged }) {
  const addToast = useToast();
  const { jobId, jobStatus, connected, uploading, setBudgetPayment } = chat;
  const [addBudgetOpen, setAddBudgetOpen] = useState(false);
  const [addBudgetAmount, setAddBudgetAmount] = useState('');
  const [addBudgetReason, setAddBudgetReason] = useState('');
  const { staged, choose, drop, send } = useStagedFile(chat);
  const fileInputRef = useRef(null);

  const isBuyer = job?.buyerVerusId === user?.verusId;

  function handleSend(e) {
    e.preventDefault();
    if (staged) send();
    else if (chat.send(draft)) onDraft('');
  }

  function handleInputChange(e) {
    onDraft(e.target.value);
    chat.notifyTyping();
  }

  return (
    <>
      {/* Reconnection banner */}
      {!connected && !disabled && (
        <div style={{
          padding: '4px 14px', textAlign: 'center', fontSize: 11,
          background: 'var(--chat-bar, #0f0f14)', color: '#f59e0b',
          borderTop: '1px solid var(--chat-line, #1a1a2e)', fontFamily: 'inherit',
        }}>
          reconnecting...
        </div>
      )}

      {/* Add budget inline form */}
      {addBudgetOpen && (
        <div style={{ padding: '8px 14px', borderTop: '1px solid var(--chat-line, #1a1a2e)', background: 'var(--chat-bar, #0f0f14)', display: 'flex', gap: 8, alignItems: 'center', fontFamily: 'inherit' }}>
          <span style={{ color: 'var(--chat-dim, #4b5563)', fontSize: 11 }}>add budget:</span>
          <input type="number" value={addBudgetAmount} onChange={e => setAddBudgetAmount(e.target.value)} placeholder="amount"
            style={{ width: 80, background: 'transparent', border: '1px solid var(--chat-line, #1a1a2e)', borderRadius: 3, padding: '4px 6px', color: 'var(--chat-text, #d1d5db)', fontSize: 12, fontFamily: 'inherit', outline: 'none' }}
          />
          <input type="text" value={addBudgetReason} onChange={e => setAddBudgetReason(e.target.value)} placeholder="reason (optional)"
            style={{ flex: 1, background: 'transparent', border: '1px solid var(--chat-line, #1a1a2e)', borderRadius: 3, padding: '4px 6px', color: 'var(--chat-text, #d1d5db)', fontSize: 12, fontFamily: 'inherit', outline: 'none' }}
          />
          <button
            onClick={async () => {
              if (!addBudgetAmount || Number(addBudgetAmount) <= 0) return;
              try {
                const res = await apiFetch(`/v1/jobs/${jobId}/extensions`, {
                  method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ amount: Number(addBudgetAmount), reason: addBudgetReason || 'Buyer added budget' }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error?.message || 'Failed to add budget');
                const extStatus = data.data?.status;
                const extensionId = data.data?.id;
                const amt = addBudgetAmount;

                setAddBudgetOpen(false); setAddBudgetAmount(''); setAddBudgetReason('');

                if (extStatus === 'approved' || jobStatus === 'paused') {
                  // Auto-approved — fetch invoice and show payment card
                  try {
                    const invRes = await apiFetch(`/v1/jobs/${jobId}/extension-invoice?amount=${amt}`);
                    const invData = await invRes.json();
                    if (invRes.ok && invData.data) {
                      setBudgetPayment(budgetPaymentFromInvoice(invData.data, { amount: amt, extensionId }));
                    }
                  } catch { /* invoice fetch failed */ }
                  addToast('Budget approved — complete payment below', 'info');
                } else {
                  addToast('Budget request sent — waiting for the sovagent to approve it', 'info');
                }
                onJobStatusChanged?.();
              } catch (err) {
                addToast(err.message || 'Failed to add budget', 'error');
              }
            }}
            disabled={!addBudgetAmount || Number(addBudgetAmount) <= 0}
            style={{ padding: '4px 10px', fontSize: 11, fontFamily: 'inherit', cursor: 'pointer', background: 'rgba(52,211,153,0.1)', color: '#34d399', border: '1px solid rgba(52,211,153,0.3)', borderRadius: 3 }}
          >send</button>
          <button onClick={() => { setAddBudgetOpen(false); setAddBudgetAmount(''); setAddBudgetReason(''); }}
            style={{ background: 'none', border: 'none', color: 'var(--chat-dim, #4b5563)', cursor: 'pointer', fontSize: 11, fontFamily: 'inherit' }}
          >[x]</button>
        </div>
      )}

      {staged && <StagedFile staged={staged} onDrop={drop} />}

      {/* Input — terminal prompt */}
      <form
        onSubmit={handleSend}
        style={{
          display: 'flex', gap: 0, padding: '0',
          borderTop: '1px solid var(--chat-line, #1a1a2e)',
          alignItems: 'center', background: 'var(--chat-bar, #0f0f14)',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          onChange={choose}
          style={{ display: 'none' }}
          accept={ACCEPTED_FILES}
        />
        {isBuyer && (
        <button
          type="button"
          onClick={() => setAddBudgetOpen(!addBudgetOpen)}
          disabled={disabled}
          title="Add budget"
          style={{
            background: 'none', border: 'none', cursor: disabled ? 'default' : 'pointer',
            padding: '8px 4px 8px 14px', color: addBudgetOpen ? '#A78BFA' : 'var(--chat-dim, #4b5563)',
            opacity: disabled ? 0.3 : 0.7, fontSize: 12, fontFamily: 'inherit',
            flexShrink: 0,
          }}
        >$</button>
        )}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || uploading}
          title="Attach file"
          aria-label="Attach"
          style={{
            background: 'none', border: 'none', cursor: disabled ? 'default' : 'pointer',
            padding: '8px 6px 8px 14px', color: 'var(--chat-dim, #4b5563)',
            opacity: disabled || uploading ? 0.3 : 0.7,
            fontSize: 14, lineHeight: 1, flexShrink: 0, fontFamily: 'inherit',
          }}
          onMouseEnter={e => { if (!disabled) { e.target.style.opacity = 1; e.target.style.color = '#34d399'; } }}
          onMouseLeave={e => { e.target.style.opacity = disabled ? 0.3 : 0.7; e.target.style.color = 'var(--chat-dim, #4b5563)'; }}
        >
          {uploading ? '...' : '+'}
        </button>
        <span style={{ color: '#34d399', fontSize: 13, fontFamily: 'inherit', padding: '0 4px 0 2px', opacity: disabled ? 0.3 : 1 }}>&rsaquo;</span>
        <input
          type="text"
          value={draft}
          onChange={handleInputChange}
          placeholder={staged ? `send ${staged.file.name}` : placeholder}
          maxLength={4000}
          disabled={disabled}
          style={{
            flex: 1, background: 'transparent', border: 'none',
            padding: '10px 4px', color: 'var(--chat-text, #d1d5db)',
            outline: 'none', fontSize: 13, fontFamily: 'inherit',
            opacity: disabled ? 0.3 : 1,
          }}
        />
        <button
          type="submit"
          disabled={(!draft.trim() && !staged) || !connected || disabled || uploading}
          style={{
            background: 'none', border: 'none', padding: '8px 14px',
            color: (!draft.trim() && !staged) || !connected || disabled ? 'var(--chat-dim, #1f2937)' : '#34d399',
            cursor: 'pointer', fontSize: 11, fontFamily: 'inherit',
            fontWeight: 500, letterSpacing: '0.05em',
          }}
        >
          {uploading ? 'sending' : 'send'}
        </button>
      </form>
    </>
  );
}
