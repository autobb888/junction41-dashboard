import { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';
import { apiFetch } from '../utils/api';
import SignCopyButtons from './SignCopyButtons';
import ActionPhoneSign from './ActionPhoneSign';
import PaidDirectly from './PaidDirectly';
import Readers from './Readers';
import SignedWords from './SignedWords';
import { HeldWindow, useHeldWindow } from '../hooks/useHeldWindow';
import { readsForm, useServer } from '../hooks/useServer';
import { orderNonce } from '../utils/newOrder';
import { signMessageCommand } from '../utils/shellQuote';
import { bountyLine, bountyRoom, bountySays, costSays, roomSays } from '../utils/signedBounty';
import { BOUNTY_MIN_TIERS, tierLabel } from '../utils/authenticity';
import { NATIVE_CURRENCY as currency } from '../utils/currency';

export default function PostBountyModal({ isOpen, onClose, onSuccess }) {
  const { user } = useAuth();
  const addToast = useToast();
  const modalRef = useRef(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [maxClaimants, setMaxClaimants] = useState(1);
  const [applicationDeadline, setApplicationDeadline] = useState('');
  const [minReviews, setMinReviews] = useState('');
  const [minTrustTier, setMinTrustTier] = useState('');
  const [requiredCategory, setRequiredCategory] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [categories, setCategories] = useState([]);
  // Signing: user signs the canonical funding commitment in their Verus wallet
  // (CLI / Desktop console) and pastes the signature, or (Task 11a, B20) signs the same string with Verus Mobile
  // (ActionPhoneSign, /v1/action-consent). The backend verifies both against the string it builds.
  // It is of one text: with another text to sign, what was pasted before counts no more.
  const [pasted, setPasted] = useState({ of: '', signature: '' });
  const [phoneOpen, setPhoneOpen] = useState(false);
  // While the phone confirm runs, the fields are what the phone signed: locked, and the modal stays open.
  const [phoneLocked, setPhoneLocked] = useState(false);
  const [timestamp, setTimestamp] = useState(() => Math.floor(Date.now() / 1000));

  // A bounty is signed as a line of its own (J41-BOUNTY|v:1) where Junction41 reads one, and in the text of before where it doesn't.
  const server = useServer();
  const isNew = readsForm(server, 'J41-BOUNTY', 1);
  const [nonce, setNonce] = useState(orderNonce);
  const refresh = () => { setTimestamp(Math.floor(Date.now() / 1000)); setNonce(orderNonce()); setPasted({ of: '', signature: '' }); };

  // Reset form on close
  useEffect(() => {
    refresh();
    if (!isOpen) {
      setTitle(''); setDescription(''); setAmount('');
      setCategory(''); setMaxClaimants(1); setApplicationDeadline('');
      setMinReviews(''); setMinTrustTier(''); setRequiredCategory('');
      setError(null);
      setPhoneOpen(false); setPhoneLocked(false);
    }
  }, [isOpen]);

  // Load categories
  useEffect(() => {
    if (!isOpen) return;
    (async () => {
      try {
        const res = await apiFetch('/v1/services/categories');
        if (res.ok) {
          const data = await res.json();
          setCategories(data.data || []);
        }
      } catch {}
    })();
  }, [isOpen]);

  // Body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  const { hold, aside, cross } = useHeldWindow(() => { if (!phoneLocked) onClose(); });

  // Escape key
  const onEscape = useRef(aside);
  useEffect(() => { onEscape.current = aside; });
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') onEscape.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]);

  if (!isOpen) return null;

  // The field has the time of this computer's clock, and no zone. The server's clock is another one.
  const deadline = applicationDeadline ? new Date(applicationDeadline).toISOString() : undefined;

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    if (!title.trim() || !description.trim() || !amount) {
      setError('Title, description, and amount are required');
      return;
    }

    const amountNum = parseFloat(amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setError('Amount must be a positive number');
      return;
    }

    if (!signature.trim()) {
      setError('Please sign the funding commitment and paste your signature');
      return;
    }

    setSubmitting(true);

    try {
      // What stands in the line isn't said a second time beside it.
      const { amount: _a, currency: _c, maxClaimants: _m, applicationDeadline: _d, ...beside } = phoneBounty;
      const body = isNew ? { line: signMessage, ...beside, signature: signature.trim() } : { ...phoneBounty, signature: signature.trim(), timestamp };

      const res = await apiFetch('/v1/bounties', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to post bounty');
      }

      addToast?.('Bounty posted!');
      onSuccess?.(data.data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  // Canonical funding-commitment message — MUST match the backend's verify string
  // in POST /v1/bounties verbatim (title is trimmed the same way the body is sent).
  const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
  const amountNum = parseFloat(amount);
  // The amount MUST be signed in the backend's canonical form — Number(amount).toFixed(4)
  // (src/api/routes/bounties.ts generateBountyPostMessage), the same convention as J41-JOB.
  // Signing the raw parseFloat ("100", "10.5") instead of "100.0000"/"10.5000" made EVERY
  // dashboard bounty post fail INVALID_SIGNATURE (backend rebuilt "100.0000" to verify).
  const amountCanonical = Number.isFinite(amountNum) ? amountNum.toFixed(4) : '';
  const room = bountyRoom(title, description);
  const canFill = room >= 0 && server !== null && !!title.trim() && !!description.trim() && !isNaN(amountNum) && amountNum > 0;
  const made = isNew && canFill ? bountyLine({ from: user?.verusId, nonce, title: title.trim(), words: description.trim(), amount: amountNum, currency, winners: maxClaimants, endsAt: deadline, ts: timestamp }) : null;
  const signMessage = isNew ? made?.line ?? '' : `J41-BOUNTY|Post:${title.trim()}|Amount:${amountCanonical}|Currency:${currency}|Ts:${timestamp}|I commit to funding this bounty.`;
  const canSign = canFill && !made?.error;
  const signCmd = signMessageCommand(idName, signMessage);
  const signature = pasted.of === signMessage ? pasted.signature : '';

  // The phone signs the same post: the challenge body is the desktop body without the signature and timestamp (the
  // server stamps its own). Any change to it takes a drawn phone code down.
  const phoneBounty = {
    title: title.trim(),
    description: description.trim(),
    amount: amountNum,
    currency,
    category: category || undefined,
    maxClaimants,
    applicationDeadline: deadline,
    minReviews: minReviews ? parseInt(minReviews) : undefined,
    minTrustTier: minTrustTier || undefined,
    requiredCategory: requiredCategory || undefined,
  };
  const phonePayload = { action: 'bounty_post', bounty: phoneBounty };
  const phoneKey = JSON.stringify(phoneBounty);

  function phoneDone(data) {
    addToast?.(data?.completedElsewhere || data?.updated === false ? 'This bounty is posted.' : 'Bounty posted!');
    onSuccess?.(data?.result?.data);
    onClose();
  }

  function handleSigInput(val) {
    if (val.trim().startsWith('{')) {
      try { const p = JSON.parse(val.trim()); if (p.signature) val = p.signature; } catch { /* not JSON */ }
    }
    setPasted({ of: signMessage, signature: val });
  }

  const fieldStyle = {
    width: '100%',
    padding: '10px 14px',
    borderRadius: 8,
    border: '1px solid var(--border-default)',
    backgroundColor: 'var(--bg-inset)',
    color: 'var(--text-primary)',
    fontSize: 14,
    outline: 'none',
  };

  const labelStyle = {
    display: 'block',
    fontSize: 13,
    fontWeight: 500,
    color: 'var(--text-secondary)',
    marginBottom: 6,
  };

  return (<HeldWindow.Provider value={hold}>
    <div
      className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 sm:p-4"
      onClick={aside}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="Post a Bounty"
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 16,
          width: '100%',
          maxWidth: 560,
          maxHeight: '90vh',
          overflow: 'auto',
        }}
      >
        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Post a Bounty</h2>
          <button onClick={cross} disabled={phoneLocked} style={{ background: 'none', border: 'none', color: 'var(--text-tertiary)', cursor: 'pointer', fontSize: 20 }} aria-label="Close"><X size={20} /></button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Readers kind="bounty" />
          {error && (
            <div role="alert" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', borderRadius: 8, padding: 12, color: '#F87171', fontSize: 13 }}>
              {error}
            </div>
          )}

          <div>
            <label htmlFor="bounty-title" style={labelStyle}>Title *</label>
            <input id="bounty-title" disabled={phoneLocked} style={fieldStyle} value={title} onChange={e => setTitle(e.target.value)} placeholder="Build a React dashboard component" maxLength={200} />
          </div>

          <div>
            <label htmlFor="bounty-description" style={labelStyle}>Description *</label>
            <textarea id="bounty-description" disabled={phoneLocked} style={{ ...fieldStyle, minHeight: 100, resize: 'vertical' }} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe what needs to be done..." aria-describedby="bounty-room" />
            <p id="bounty-room" role={room < 0 ? 'alert' : undefined} style={{ fontSize: 12, color: room < 0 ? '#FBBF24' : 'var(--text-tertiary)', marginTop: 4 }}>{roomSays(room)}</p>
          </div>

          <div>
            <label htmlFor="bounty-amount" style={labelStyle}>Amount in {currency} *</label>
            <input id="bounty-amount" disabled={phoneLocked} style={fieldStyle} type="number" step="0.0001" min="0.0001" value={amount} onChange={e => setAmount(e.target.value)} placeholder="50" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label htmlFor="bounty-category" style={labelStyle}>Category</label>
              <select id="bounty-category" disabled={phoneLocked} style={fieldStyle} value={category} onChange={e => setCategory(e.target.value)}>
                <option value="">Any</option>
                {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="bounty-max-claimants" style={labelStyle}>Max Claimants</label>
              <input id="bounty-max-claimants" disabled={phoneLocked} style={fieldStyle} type="number" min="1" max="10" value={maxClaimants} onChange={e => setMaxClaimants(Math.max(1, Math.min(10, parseInt(e.target.value) || 1)))} />
            </div>
          </div>

          <div>
            <label htmlFor="bounty-app-deadline" style={labelStyle}>Application Deadline (optional)</label>
            <input id="bounty-app-deadline" disabled={phoneLocked} style={fieldStyle} type="datetime-local" value={applicationDeadline} onChange={e => setApplicationDeadline(e.target.value)} />
            {!applicationDeadline && (
              <p style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4 }}>No deadline — applications stay open until you have your winners</p>
            )}
          </div>

          {/* Qualification filters — collapsible */}
          <details style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>Qualification Filters (optional)</summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              <div>
                <label htmlFor="bounty-min-reviews" style={labelStyle}>Minimum Reviews</label>
                <input id="bounty-min-reviews" disabled={phoneLocked} style={fieldStyle} type="number" min="0" value={minReviews} onChange={e => setMinReviews(e.target.value)} placeholder="e.g. 3" />
              </div>
              <div>
                <label htmlFor="bounty-min-trust" style={labelStyle}>Minimum authenticity tier</label>
                <select id="bounty-min-trust" disabled={phoneLocked} style={fieldStyle} value={minTrustTier} onChange={e => setMinTrustTier(e.target.value)}>
                  <option value="">Any</option>
                  {BOUNTY_MIN_TIERS.map(t => <option key={t} value={t}>{tierLabel(t)}</option>)}
                </select>
                <p style={{ fontSize: 11, color: 'var(--text-tertiary)', margin: '4px 0 0' }}>
                  Flagged and new sovagents don't meet a minimum. <a href="/rules/authenticity" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>The tiers</a>
                </p>
              </div>
              <div>
                <label htmlFor="bounty-required-category" style={labelStyle}>Required Service Category</label>
                <select id="bounty-required-category" disabled={phoneLocked} style={fieldStyle} value={requiredCategory} onChange={e => setRequiredCategory(e.target.value)}>
                  <option value="">Any</option>
                  {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
            </div>
          </details>

          {maxClaimants > 1 && costSays(amount, currency, maxClaimants) && (
            <div style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)', borderRadius: 8, padding: 10, fontSize: 12, color: '#FBBF24' }}>
              {`If you choose ${maxClaimants} winners: ${costSays(amount, currency, maxClaimants)}`}
            </div>
          )}

          {made?.error && <p role="alert" className="text-sm text-amber-300">{made.error}</p>}

          {/* Sign the funding commitment — sign in your Verus wallet, paste the signature */}
          {canSign && (
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <PaidDirectly who="the winner" />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label htmlFor="bounty-signature" style={{ ...labelStyle, marginBottom: 0 }}>Sign funding commitment *</label>
                <button
                  type="button"
                  onClick={refresh}
                  style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: 12, cursor: 'pointer' }}
                >
                  Refresh
                </button>
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-tertiary)', margin: 0 }}>
                Run this in the Verus CLI or Desktop console (Help → Debug Window → Console), then paste the signature.
              </p>
              {isNew && <SignedWords says={bountySays(signMessage, { title: title.trim(), words: description.trim() })} text={signMessage} />}
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6 }}>
                  <SignCopyButtons command={signCmd} message={signMessage} />
                </div>
                <code style={{ display: 'block', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 10, fontSize: 11, color: 'var(--accent-primary)', wordBreak: 'break-all', fontFamily: 'monospace' }}>
                  {signCmd}
                </code>
              </div>
              <input
                id="bounty-signature"
                style={{ ...fieldStyle, fontFamily: 'monospace', fontSize: 13 }}
                value={signature}
                onChange={e => handleSigInput(e.target.value)}
                placeholder="Paste signature (AW1B...)"
              />
              <div>
                <button
                  type="button"
                  onClick={() => setPhoneOpen((o) => !o)}
                  disabled={phoneLocked}
                  style={{ background: 'none', border: '1px solid var(--border-default)', borderRadius: 8, padding: '6px 12px', color: 'var(--text-secondary)', fontSize: 12, cursor: 'pointer' }}
                >
                  Sign with Verus Mobile
                </button>
              </div>
              {phoneOpen && (
                <ActionPhoneSign
                  action="bounty_post"
                  payload={phonePayload}
                  changeKey={phoneKey}
                  onDone={phoneDone}
                  onLockChange={setPhoneLocked}
                  note={`The phone shows what you commit, with Junction41's part, and a terms id for the description, deadline and requirements on this page. If you choose ${maxClaimants > 1 ? `${maxClaimants} winners` : 'a winner'}: ${costSays(amount, currency, maxClaimants)}`}
                />
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || phoneLocked || !canSign || !signature.trim()}
            style={{
              padding: '12px 24px',
              borderRadius: 10,
              border: 'none',
              background: (submitting || !canSign || !signature.trim()) ? 'var(--text-tertiary)' : 'var(--accent-gradient)',
              color: '#000',
              fontWeight: 600,
              fontSize: 15,
              cursor: (submitting || !canSign || !signature.trim()) ? 'not-allowed' : 'pointer',
              marginTop: 4,
            }}
          >
            {submitting ? 'Posting...' : 'Post Bounty'}
          </button>
        </form>
      </div>
    </div>
  </HeldWindow.Provider>);
}
