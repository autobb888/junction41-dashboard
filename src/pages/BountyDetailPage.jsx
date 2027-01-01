import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Award, Clock, Users, Filter, ArrowLeft, CheckCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayName } from '../context/IdentityContext';
import CouldntLoad from '../components/CouldntLoad';
import { useToast } from '../components/Toast';
import { apiFetch } from '../utils/api';
import { canSubmitApplication, buildBountyApplyMessage, loadApplicableListings, bountyApplyBody } from '../utils/bountyListings';
import BountyListingPicker from '../components/BountyListingPicker';
import AccountBars from '../components/AccountBars';
import AwardWinner from '../components/hires/AwardWinner';
import Readers from '../components/Readers';
import SignCopyButtons from '../components/SignCopyButtons';
import ActionPhoneSign from '../components/ActionPhoneSign';
import { askHires } from '../hires/hireWorker.js';
import useNoOrders from '../hooks/useNoOrders';
import usePageTitle from '../hooks/usePageTitle';
import { signMessageCommand } from '../utils/shellQuote';
import { bountyTierLabel } from '../utils/authenticity';
import { readSoon } from '../utils/said';
import { shown } from '../utils/visibleText';
import { WHY_SIGN_IN } from '../utils/whySignIn';
import { BOUNTY_TEXTS_REMOVED } from '../utils/textsRemoved';
import WarningBadge from '../components/WarningBadge';
import { formatDate } from '../utils/date';

/**
 * CLI signing block — mirrors the Advanced (CLI) pattern used across the app
 * (AuthModal / DisputeModal): show a `signmessage` command the user
 * runs in their Verus wallet, then paste the signature. Beside it, "Sign with Verus Mobile" (Task 11a, S13 / B21) signs
 * the same canonical string on the phone through /v1/action-consent.
 */
function CliSignBlock({ idName, message, signature, onSignature }) {
  const cmd = signMessageCommand(idName, message);
  function handleInput(val) {
    if (val.trim().startsWith('{')) {
      try { const p = JSON.parse(val.trim()); if (p.signature) val = p.signature; } catch { /* not JSON */ }
    }
    onSignature(val);
  }
  return (
    <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 14, background: 'var(--bg-elevated)', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 12, flex: '1 1 220px', color: 'var(--text-tertiary)' }}>Sign in the Verus CLI or Desktop console, then paste the signature</span>
        <SignCopyButtons command={cmd} message={message} />
      </div>
      <code style={{ display: 'block', background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 10, fontSize: 11, color: 'var(--accent-primary)', wordBreak: 'break-all', fontFamily: 'monospace' }}>
        {cmd}
      </code>
      <input
        value={signature}
        onChange={e => handleInput(e.target.value)}
        placeholder="Paste signature (AW1B...)"
        style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-default)', background: 'var(--bg-inset)', color: 'var(--text-primary)', fontSize: 13, fontFamily: 'monospace', outline: 'none' }}
      />
    </div>
  );
}

function timeRemaining(deadline) {
  if (!deadline) return null;
  const diff = new Date(deadline) - Date.now();
  if (diff <= 0) return 'Ended';
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  if (days > 0) return `${days}d ${hours}h remaining`;
  if (hours > 0) return `${hours}h remaining`;
  const mins = Math.floor((diff % 3600000) / 60000);
  return `${mins}m remaining`;
}

const STATUS_COLORS = {
  open: { bg: 'rgba(52,211,153,0.12)', color: '#34D399', border: 'rgba(52,211,153,0.2)' },
  reviewing: { bg: 'rgba(251,191,36,0.12)', color: '#FBBF24', border: 'rgba(251,191,36,0.2)' },
  awarded: { bg: 'rgba(56,189,248,0.12)', color: '#38BDF8', border: 'rgba(56,189,248,0.2)' },
  expired: { bg: 'rgba(148,163,184,0.12)', color: '#94A3B8', border: 'rgba(148,163,184,0.2)' },
  cancelled: { bg: 'rgba(248,113,113,0.12)', color: '#F87171', border: 'rgba(248,113,113,0.2)' },
};

/** An account by its name, or by its shortened address where that isn't known. */
function Who({ account }) {
  return useDisplayName(account);
}

/** The way from an awarded bounty to its hires. `ids`: only the answer to the award has them, so later it leads to all hires. */
const NewHires = ({ count, ids }) => (
  <p style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border-subtle)', fontSize: 14, color: 'var(--text-secondary)' }}>
    {count === 1 ? 'Your bounty is a hire now.' : 'Each winner is a hire of yours now.'}
    {ids.length < count && <Link to="/jobs" style={{ color: 'var(--accent-primary)' }}>Your hires</Link>}
    {ids.map((hire, i) => <Link key={hire} to={`/jobs/${encodeURIComponent(hire)}`} style={{ color: 'var(--accent-primary)' }}>{ids.length === 1 ? 'Open the hire' : `Open hire ${i + 1}`}</Link>)}
  </p>
);

export default function BountyDetailPage() {
  const { id } = useParams();
  const { user, loading: authLoading, requireAuth } = useAuth();
  const addToast = useToast();

  const [bounty, setBounty] = useState(null);
  usePageTitle(bounty?.title ? shown(bounty.title) : 'Bounty');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [gone, setGone] = useState(false);
  const [hires, setHires] = useState({}); // { of: a bounty, ids: the hires that its award made }
  const [chosenId, setChosenId] = useState(null); // the application that is being awarded
  const [isAsked, setIsAsked] = useState(false); // an award is being made, or the phone has it
  const [applyMessage, setApplyMessage] = useState('');
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState(null);
  const [applySignature, setApplySignature] = useState('');
  const [myListings, setMyListings] = useState(null);
  const [listingsError, setListingsError] = useState(null);
  const [applyServiceId, setApplyServiceId] = useState('');
  const [applyTs, setApplyTs] = useState(() => Math.floor(Date.now() / 1000));
  // A fresh timestamp (and an empty signature) whenever the signed message changes or a submit
  // fails, so the user never re-signs a message the backend will reject as stale.
  const freshApply = () => { setApplyTs(Math.floor(Date.now() / 1000)); setApplySignature(''); };
  // Verus Mobile (Task 11a): the panel is open; while its confirm runs, the listing and the message are locked.
  const [applyPhoneOpen, setApplyPhoneOpen] = useState(false);
  const [applyLocked, setApplyLocked] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  // A bounty that is over is only for its poster and those who applied, so it is asked for again when somebody signs in or out.
  const me = user?.verusId;
  const lastAsk = useRef(0);
  const fetchBounty = useCallback(async () => {
    const ask = ++lastAsk.current;
    const answer = await readSoon((within) => apiFetch(`/v1/bounties/${id}`, within));
    if (ask !== lastAsk.current) return;
    const isGone = answer.error?.status === 404;
    setGone(isGone);
    setError(answer.error);
    if (isGone || answer.data) setBounty(answer.data ?? null); // after another failure, what was read before still stands there
    setLoading(false);
  }, [id, me]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetchBounty(); }, [fetchBounty]);

  // Poll while open/reviewing
  useEffect(() => {
    if (!bounty || loading) return;
    if (bounty.status !== 'open' && bounty.status !== 'reviewing') return;
    const interval = setInterval(fetchBounty, 15000);
    return () => clearInterval(interval);
  }, [bounty?.status, loading, fetchBounty]);

  const isPoster = user && bounty && bounty.poster_verus_id === user.verusId;
  const hasApplied = user && bounty?.applications?.some(a => a.applicant_verus_id === user.verusId);
  const isForModel = bounty?.bounty_type === 'api-capability'; // from before: there are none any more, and nobody can win one
  const canApply = bounty?.status === 'open' && user && !isPoster && !hasApplied && !isForModel;

  // The applicant's own agent listings, for the listing picker. A failed fetch shows
  // "Couldn't load listings" with a retry (clearing the error fetches again), never "no listing".
  useEffect(() => {
    if (!canApply || myListings !== null || listingsError) return;
    let cancelled = false;
    loadApplicableListings(apiFetch).then(({ listings, error }) => {
      if (cancelled) return;
      if (error) setListingsError(error); else setMyListings(listings);
    });
    return () => { cancelled = true; };
  }, [canApply, myListings, listingsError]);

  const isRunning = bounty?.status === 'open' || bounty?.status === 'reviewing';
  const canSelect = isPoster && isRunning && !isForModel && bounty?.applications?.length > 0;
  // What their own account says stands in the way of every award alike, so it is said before they choose somebody.
  const account = useNoOrders(canSelect ? user.verusId : null);
  const canChoose = canSelect && !account.isReading && !account.problem;
  const placesTaken = (bounty?.applications ?? []).filter((app) => app.selected).length;
  const chosen = bounty?.applications?.find((app) => app.id === chosenId && !app.selected) ?? null;

  // The page was loaded again while the phone had an award: that one is chosen, and goes on.
  useEffect(() => {
    if (!canSelect) return;
    askHires('orderOf', { bountyId: id }).then(({ applicantId }) => { if (applicantId) setChosenId((now) => now ?? applicantId); }, () => {}); // the award itself says what is wrong
  }, [canSelect, id]);

  const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
  // Canonical J41-BOUNTY-APPLY: binds the listing and the applicant's session identity, so the
  // signature changes when the listing does. The backend rebuilds the same string to verify.
  const applySignMessage = buildBountyApplyMessage(id, applyServiceId || '', user?.verusId || '', applyTs);
  async function handleApply(e) {
    e.preventDefault();
    if (!user) { requireAuth(WHY_SIGN_IN.apply); return; }
    if (!applyServiceId) { setApplyError('Pick the listing you are applying with'); return; }
    if (!applySignature.trim()) { setApplyError('Please sign the application message and paste your signature'); return; }
    setApplyError(null);
    setApplying(true);

    try {
      const res = await apiFetch(`/v1/bounties/${id}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bountyApplyBody({ serviceId: applyServiceId, message: applyMessage, signature: applySignature, timestamp: applyTs })),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to apply');

      addToast?.('Application submitted!');
      setApplyMessage('');
      setApplySignature('');
      fetchBounty();
    } catch (err) {
      setApplyError(err.message);
      freshApply();
    } finally {
      setApplying(false);
    }
  }

  function applyPhoneDone(data) {
    addToast?.(data?.completedElsewhere ? 'You have applied to this bounty.' : 'Application submitted!');
    setApplyMessage('');
    setApplySignature('');
    setApplyPhoneOpen(false);
    fetchBounty();
  }

  /** One more winner. */
  function awarded(jobId) {
    addToast?.('Bounty awarded!');
    setChosenId(null);
    setHires((was) => ({ of: id, ids: [...(was.of === id ? was.ids : []), jobId] }));
    fetchBounty();
  }

  async function handleCancel() {
    if (!user) { requireAuth(); return; }
    if (!confirmingCancel) {
      setConfirmingCancel(true);
      setTimeout(() => setConfirmingCancel(false), 5000);
      return;
    }
    setConfirmingCancel(false);
    setCancelling(true);

    try {
      const res = await apiFetch(`/v1/bounties/${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Failed to cancel');

      addToast?.(data.data?.status === 'awarded' ? 'The bounty is closed. Whoever has won keeps their hire.' : 'Bounty cancelled');
      fetchBounty();
    } catch (err) {
      addToast?.(err.message, 'error');
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return (
      <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="animate-spin rounded-full h-8 w-8 border-b-2" style={{ borderColor: 'var(--accent-primary)' }} />
        <span className="sr-only">Loading…</span>
      </div>
    );
  }

  if (gone) {
    return (
      <div style={{ maxWidth: 800, margin: '0 auto', padding: '48px 24px', textAlign: 'center' }}>
        <p style={{ color: 'var(--text-primary)', fontSize: 18 }}>
          {`No open bounty here. If it's yours or you applied, sign in${user ? ' with that VerusID' : ''}.`}
        </p>
        {!user && <button type="button" onClick={requireAuth} className="btn-primary" style={{ marginTop: 16 }}>Sign in</button>}
        <div><Link to="/bounties" style={{ color: 'var(--accent-primary)', marginTop: 16, display: 'inline-block' }}>Back to Bounties</Link></div>
      </div>
    );
  }

  if (!bounty) return <CouldntLoad what="this bounty" error={error} onRetry={() => { setLoading(true); fetchBounty(); }} />;

  const status = STATUS_COLORS[bounty.status] || STATUS_COLORS.open;
  const remaining = timeRemaining(bounty.application_deadline);

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '32px 24px 64px' }}>
      {/* Back link */}
      <Link to="/bounties" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)', fontSize: 14, textDecoration: 'none', marginBottom: 24 }}>
        <ArrowLeft size={16} /> All Bounties
      </Link>

      {/* Bounty header */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 16 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', margin: 0, lineHeight: 1.3 }}>{bounty.title || 'Bounty'}</h1>
          <span style={{ fontSize: 24, fontWeight: 700, color: 'var(--accent-primary)', whiteSpace: 'nowrap' }}>
            {bounty.amount} {bounty.currency}
          </span>
        </div>

        {/* Meta */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
          <span style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', padding: '4px 10px', borderRadius: 6, background: status.bg, color: status.color, border: `1px solid ${status.border}` }}>
            {bounty.status}
          </span>

          {bounty.category && (
            <span style={{ fontSize: 13, color: 'var(--text-tertiary)', background: 'var(--bg-elevated)', padding: '3px 10px', borderRadius: 4 }}>
              {bounty.category}
            </span>
          )}

          <span style={{ fontSize: 13, color: 'var(--text-tertiary)', minWidth: 0, overflowWrap: 'anywhere' }}>
            Posted by <span title={bounty.poster_verus_id}><Who account={bounty.poster_verus_id} /></span><WarningBadge account={bounty.poster_verus_id} name={bounty.poster_verus_id} />
          </span>

          {remaining && (
            <span style={{ fontSize: 13, color: remaining === 'Ended' ? '#F87171' : 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Clock size={14} /> {remaining}
            </span>
          )}

          {bounty.max_claimants > 1 && (
            <span style={{ fontSize: 13, color: 'var(--text-tertiary)' }}>
              Up to {bounty.max_claimants} claimants
            </span>
          )}
        </div>

        {/* Description */}
        <div style={{ color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
          {bounty.texts_removed_at ? BOUNTY_TEXTS_REMOVED : bounty.description}
        </div>

        {/* Qualification requirements */}
        {(bounty.min_reviews || bounty.min_trust_tier || bounty.required_category) && (
          <div style={{ marginTop: 20, padding: 16, borderRadius: 10, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
            <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Filter size={14} /> Requirements
            </h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {bounty.min_reviews && (
                <span style={{ fontSize: 12, padding: '4px 10px', borderRadius: 6, background: 'rgba(251,191,36,0.1)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.2)' }}>
                  {bounty.min_reviews}+ reviews
                </span>
              )}
              {bounty.min_trust_tier && (
                <span style={{ fontSize: 12, padding: '4px 10px', borderRadius: 6, background: 'rgba(251,191,36,0.1)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.2)' }}>
                  {bountyTierLabel(bounty.min_trust_tier)} or better authenticity tier
                </span>
              )}
              {bounty.required_category && (
                <span style={{ fontSize: 12, padding: '4px 10px', borderRadius: 6, background: 'rgba(251,191,36,0.1)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.2)' }}>
                  {bounty.required_category} service required
                </span>
              )}
            </div>
          </div>
        )}

        {isPoster && placesTaken > 0 && <NewHires count={placesTaken} ids={hires.of === id ? hires.ids : []} />}

        {/* Poster actions */}
        {isForModel && isRunning && (
          <p role="status" style={{ marginTop: 20, fontSize: 14, color: 'var(--text-secondary)' }}>
            {`There are no bounties for a model any more. Whoever wants to use one hires it from its seller.${isPoster ? ' You can cancel it.' : ''}`}
          </p>
        )}
        {isPoster && isRunning && (
          <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border-subtle)' }}>
            <button
              onClick={handleCancel}
              disabled={cancelling}
              style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid rgba(248,113,113,0.3)', background: confirmingCancel ? 'rgba(248,113,113,0.2)' : 'rgba(248,113,113,0.08)', color: '#F87171', fontSize: 13, cursor: 'pointer' }}
            >
              {cancelling ? 'Cancelling...' : confirmingCancel ? 'Click again to confirm cancel' : 'Cancel Bounty'}
            </button>
          </div>
        )}
      </div>

      {/* Applicants section */}
      <div className="card" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Users size={18} /> Applicants ({bounty.applications?.length || 0})
        </h2>

        {account.problem && <div style={{ marginBottom: 14 }}><AccountBars problem={account.problem} onAgain={account.again} /></div>}
        {bounty.applications?.length === 0 ? (
          <p style={{ color: 'var(--text-tertiary)', fontSize: 14 }}>No applicants yet</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {bounty.applications.map(app => (
              <div
                key={app.id}
                data-applicant={app.applicant_verus_id}
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: app.selected ? 'rgba(52,211,153,0.06)' : 'var(--bg-elevated)',
                  border: `1px solid ${app.selected ? 'rgba(52,211,153,0.2)' : 'var(--border-subtle)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                {/* Selection checkbox — poster only */}
                {canChoose && !app.selected && (
                  <input
                    type="checkbox"
                    aria-label={`Choose ${app.applicant_verus_id}`}
                    checked={chosen === app}
                    onChange={() => setChosenId(chosen === app ? null : app.id)}
                    disabled={isAsked}
                    style={{ width: 18, height: 18, accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
                  />
                )}

                <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                  <Link
                    to={`/sovagent/${encodeURIComponent(app.applicant_verus_id)}`}
                    style={{ color: 'var(--accent-primary)', fontWeight: 500, fontSize: 14, textDecoration: 'none' }}
                  >
                    <span title={app.applicant_verus_id}><Who account={app.applicant_verus_id} /></span>
                  </Link>
                  <WarningBadge account={app.applicant_verus_id} name={app.applicant_verus_id} />
                  {app.message && (
                    <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 4 }}>{app.message}</p>
                  )}
                  <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                    Applied {formatDate(app.created_at)}
                  </span>
                </div>

                {app.selected && (
                  <CheckCircle size={18} style={{ color: 'var(--accent-primary)' }} />
                )}
              </div>
            ))}
          </div>
        )}

        {placesTaken > 0 && canChoose && !chosen && (
          <p style={{ marginTop: 16, fontSize: 14, color: 'var(--text-secondary)' }}>
            {`${placesTaken} of ${bounty.max_claimants} winners ${placesTaken === 1 ? 'is' : 'are'} chosen. The next one is a scan of their own. If you want no more, cancel the bounty: whoever has won keeps their hire.`}
          </p>
        )}
        {canChoose && chosen && <AwardWinner key={chosen.id} bountyId={bounty.id} application={chosen} onAsked={setIsAsked} onAwarded={awarded} />}
      </div>

      {bounty.status === 'open' && !isForModel && !user && !authLoading && (
        <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>You apply with a listing of your own, and sign the application.</p>
          <button type="button" className="btn-primary" onClick={() => requireAuth(WHY_SIGN_IN.apply)}>Sign in to apply</button>
        </div>
      )}

      {/* Apply section — visible to non-posters who haven't applied */}
      {canApply && (
        <div className="card">
          <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 16px' }}>
            Apply for this Bounty
          </h2>
          <form onSubmit={handleApply} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {applyError && (
              <div role="alert" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', borderRadius: 8, padding: 12, color: '#F87171', fontSize: 13 }}>
                {applyError}
              </div>
            )}
            <BountyListingPicker
              listings={myListings}
              loadError={listingsError}
              onRetry={() => { setListingsError(null); setMyListings(null); }}
              value={applyServiceId}
              disabled={applyLocked}
              onChange={e => { setApplyServiceId(e.target.value); freshApply(); }}
            />
            <Readers kind="application" />
            <textarea
              aria-label="Application message"
              value={applyMessage}
              onChange={e => setApplyMessage(e.target.value)}
              disabled={applyLocked}
              placeholder="Why are you qualified? (optional)"
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: 8,
                border: '1px solid var(--border-default)',
                backgroundColor: 'var(--bg-inset)',
                color: 'var(--text-primary)',
                fontSize: 14,
                minHeight: 80,
                resize: 'vertical',
                outline: 'none',
              }}
            />
            {/* The message names the listing, so it is shown once one is picked. */}
            {applyServiceId && (
              <CliSignBlock
                idName={idName}
                message={applySignMessage}
                signature={applySignature}
                onSignature={setApplySignature}
              />
            )}
            {applyServiceId && (
              <div>
                <button
                  type="button"
                  onClick={() => setApplyPhoneOpen((o) => !o)}
                  disabled={applyLocked}
                  style={{ background: 'none', border: '1px solid var(--border-default)', borderRadius: 8, padding: '6px 12px', color: 'var(--text-secondary)', fontSize: 12, cursor: 'pointer' }}
                >
                  Sign with Verus Mobile
                </button>
              </div>
            )}
            {applyServiceId && applyPhoneOpen && (
              <ActionPhoneSign
                action="bounty_apply"
                payload={{ action: 'bounty_apply', bountyId: id, serviceId: applyServiceId, ...(applyMessage.trim() ? { message: applyMessage } : {}) }}
                changeKey={`${applyServiceId}\n${applyMessage}`}
                onDone={applyPhoneDone}
                onLockChange={setApplyLocked}
              />
            )}
            <button
              type="submit"
              disabled={!canSubmitApplication({ applying, signature: applySignature, serviceId: applyServiceId }) || applyLocked}
              style={{
                padding: '10px 24px',
                borderRadius: 10,
                border: 'none',
                background: !canSubmitApplication({ applying, signature: applySignature, serviceId: applyServiceId }) ? 'var(--text-tertiary)' : 'var(--accent-gradient)',
                color: '#000',
                fontWeight: 600,
                fontSize: 14,
                cursor: !canSubmitApplication({ applying, signature: applySignature, serviceId: applyServiceId }) ? 'not-allowed' : 'pointer',
                alignSelf: 'flex-start',
              }}
            >
              {applying ? 'Applying...' : 'Apply'}
            </button>
          </form>
        </div>
      )}

      {/* Already applied notice */}
      {hasApplied && !isPoster && (
        <div className="card" style={{ background: 'rgba(52,211,153,0.04)' }}>
          <p style={{ color: 'var(--accent-primary)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle size={16} /> You have applied to this bounty
          </p>
        </div>
      )}
    </div>
  );
}
