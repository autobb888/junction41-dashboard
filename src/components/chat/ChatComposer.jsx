import { useContext, useEffect, useState, useRef } from 'react';
import { useToast } from '../Toast';
import { useAttach } from '../../context/AttachContext';
import { PausedContext } from '../../context/PausedContext';
import { apiFetch } from '../../utils/api';
import { budgetPaymentFromInvoice } from '../../utils/legPay';
import { listingMessage } from '../../utils/listing';
import AttachedListing from './AttachedListing';

const NONE = [];

/**
 * Where you type: text (held by the caller as `draft`), one file, or an added budget. In the swam manager a message can
 * also carry listings (AttachContext); they need your words, because they say what the listing is for.
 */
export default function ChatComposer({ chat, job, user, disabled, draft, onDraft, placeholder = '', onJobStatusChanged }) {
  const addToast = useToast();
  const { jobId, jobStatus, connected, uploading, setBudgetPayment } = chat;
  const [addBudgetOpen, setAddBudgetOpen] = useState(false);
  const [addBudgetAmount, setAddBudgetAmount] = useState('');
  const [addBudgetReason, setAddBudgetReason] = useState('');
  const [pendingFile, setPendingFile] = useState(null); // { file, preview }
  const fileInputRef = useRef(null);
  const textRef = useRef(null);
  const attach = useAttach();
  const [attachOpen, setAttachOpen] = useState(false);
  const listings = attach?.listings(jobId) ?? NONE;

  // Back from Browse with something picked: the next thing to do is type.
  const covered = useContext(PausedContext);
  const toDescribe = covered ? 0 : listings.length;
  useEffect(() => { if (toDescribe > 0) textRef.current?.focus(); }, [toDescribe]);

  const isBuyer = job?.buyerVerusId === user?.verusId;

  async function handleSend(e) {
    e.preventDefault();
    // If there's a pending file, send it
    if (pendingFile) {
      if (await chat.sendFile(pendingFile.file)) clearPendingFile();
      return;
    }
    if (!draft.trim() || !chat.send(listingMessage(draft, listings))) return;
    onDraft('');
    if (listings.length > 0) attach.clear(jobId);
  }

  function handleInputChange(e) {
    onDraft(e.target.value);
    chat.notifyTyping();
  }

  // File selection — stages the file, doesn't upload yet
  function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    setPendingFile({ file, preview });
  }

  function clearPendingFile() {
    if (pendingFile?.preview) URL.revokeObjectURL(pendingFile.preview);
    setPendingFile(null);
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
                      setBudgetPayment(budgetPaymentFromInvoice(invData.data, { extensionId }));
                    }
                  } catch { /* invoice fetch failed */ }
                  addToast('Budget approved — complete payment below', 'info');
                } else {
                  addToast('Budget request sent — waiting for agent approval', 'info');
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

      {attachOpen && attach && !disabled && (
        <div className="attach-strip" role="group" aria-label="What to attach">
          <button type="button" onClick={() => { setAttachOpen(false); fileInputRef.current?.click(); }}>A file</button>
          <button type="button" onClick={() => { setAttachOpen(false); attach.browse(); }}>Something from Junction41</button>
        </div>
      )}
      {listings.length > 0 && (
        <div className="attach-strip">
          {listings.map((s) => <AttachedListing key={s.id} service={s} onRemove={() => attach.remove(jobId, s.id)} />)}
        </div>
      )}

      {/* Pending file preview */}
      {pendingFile && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px',
          borderTop: '1px solid var(--chat-line, #1a1a2e)', background: 'var(--chat-bar, #0f0f14)',
        }}>
          {pendingFile.preview ? (
            <img src={pendingFile.preview} alt="preview" style={{
              width: 36, height: 36, objectFit: 'cover', borderRadius: 3,
              border: '1px solid var(--chat-line, #1a1a2e)',
            }} />
          ) : (
            <div style={{
              width: 36, height: 36, borderRadius: 3, display: 'flex',
              alignItems: 'center', justifyContent: 'center', fontSize: 14,
              background: 'var(--chat-bg, #0a0a0a)', border: '1px solid var(--chat-line, #1a1a2e)', color: 'var(--chat-dim, #4b5563)',
            }}>
              f
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 12, color: 'var(--chat-dim, #9ca3af)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
              {pendingFile.file.name}
            </p>
            <p style={{ fontSize: 10, color: 'var(--chat-dim, #374151)', margin: 0, fontFamily: 'inherit' }}>
              {(pendingFile.file.size / 1024).toFixed(1)} KB
            </p>
          </div>
          <button
            type="button"
            onClick={clearPendingFile}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--chat-dim, #4b5563)', fontSize: 11, fontFamily: 'inherit',
            }}
            onMouseEnter={e => e.target.style.color = '#ef4444'}
            onMouseLeave={e => e.target.style.color = 'var(--chat-dim, #4b5563)'}
            title="Remove attachment"
          >
            [x]
          </button>
        </div>
      )}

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
          onChange={handleFileSelect}
          style={{ display: 'none' }}
          accept="image/*,.pdf,.txt,.md,.csv,.json,.xml,.zip,.tar,.gz,.7z,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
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
          onClick={() => (attach ? setAttachOpen((open) => !open) : fileInputRef.current?.click())}
          disabled={disabled || uploading}
          title={attach ? 'Attach a file or a listing' : 'Attach file'}
          aria-label="Attach"
          aria-expanded={attach ? attachOpen : undefined}
          className={attach ? 'attach-button' : undefined}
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
          ref={textRef}
          type="text"
          value={draft}
          onChange={handleInputChange}
          placeholder={pendingFile ? `send ${pendingFile.file.name}` : placeholder}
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
          disabled={(!draft.trim() && !pendingFile) || !connected || disabled || uploading}
          style={{
            background: 'none', border: 'none', padding: '8px 14px',
            color: (!draft.trim() && !pendingFile) || !connected || disabled ? 'var(--chat-dim, #1f2937)' : '#34d399',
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
