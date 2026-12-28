import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Award, Clock, Users, Filter, ArrowLeft, CheckCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayName } from '../context/IdentityContext';
import CouldntLoad from '../components/CouldntLoad';
import { useToast } from '../components/Toast';
import { apiFetch } from '../utils/api';
import { canSubmitApplication, buildBountyApplyMessage, loadApplicableListings, bountyApplyBody } from '../utils/bountyListings';
import AwardSign from '../components/AwardSign';
import BountyListingPicker from '../components/BountyListingPicker';
import Readers from '../components/Readers';
import SignCopyButtons from '../components/SignCopyButtons';
import ActionPhoneSign from '../components/ActionPhoneSign';
import ListingChanged from '../components/ListingChanged';
import RunBy from '../components/RunBy';
import ListingSays from '../components/ListingSays';
import PaidDirectly, { PaidLine } from '../components/PaidDirectly';
import SellerPromises from '../components/SellerPromises';
import { SellerWarnings } from '../components/Warnings';
import usePageTitle from '../hooks/usePageTitle';
import { usePromises } from '../hooks/usePromises';
import { useWinners } from '../hooks/useWinners';
import { listingName, listingSays, orderNonce } from '../utils/newOrder';
import { signMessageCommand } from '../utils/shellQuote';
import { awardTexts, costSays, signaturesIn } from '../utils/signedBounty';
import { bountyTierLabel } from '../utils/authenticity';
import { readSoon } from '../utils/said';
import { shown } from '../utils/visibleText';
import { WHY_SIGN_IN } from '../utils/whySignIn';
import { BOUNTY_TEXTS_REMOVED } from '../utils/textsRemoved';
import WarningBadge from '../components/WarningBadge';
import { formatDate } from '../utils/date';

/**
 * CLI signing block — mirrors the Advanced (CLI) pattern used across the app
 * (HireModal / AuthModal / DisputeModal): show a `signmessage` command the user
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

/** What the poster of a bounty hires with it: the applicant's own listing. `read`: how useWinners has it. */
function Winner({ application, read, onGoOn, onAgain }) {
  const isOld = read.is === 'old';
  const promised = usePromises(isOld ? { id: application.service_id } : null);
  const name = listingName(read.facts);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={{ fontSize: 13, color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>{application.applicant_verus_id}<WarningBadge account={application.applicant_verus_id} name={application.applicant_verus_id} /></p>
      <SellerWarnings seller={application.applicant_verus_id} />
      <RunBy runBy={read.facts?.runBy} />
      {read.is === 'asking' && <p role="status" className="text-xs text-gray-300">Reading the listing…</p>}
      {read.is === 'refused' && <p role="alert" className="text-xs text-amber-300">{`${read.error}. They aren't in this award, and it ends the bounty. Once they can be hired again, you can hire them directly.`} <button type="button" className="dataset-again" onClick={onAgain}>Ask again</button></p>}
      {read.is === 'failed' && <p role="alert" className="text-xs text-amber-300">{read.error} <button type="button" className="dataset-again" onClick={onAgain}>Try again</button></p>}
      {read.is === 'changed' ? <ListingChanged rows={read.rows} nothing="Nobody was awarded." onGoOn={onGoOn} /> : name && <p className="text-xs text-gray-300" style={{ overflowWrap: 'anywhere' }}>{`You hire them with their listing “${name}”.`}</p>}
      {read.is === 'read' && <ListingSays rows={listingSays(read.facts)} title="All that this listing says" />}
      {(isOld || read.is === 'read') && <SellerPromises of={isOld ? promised : promised.ofOrder(read.facts)} />}
      {read.facts?.runBy && <PaidLine runBy={read.facts.runBy} />}
    </div>
  );
}

/** The way from an awarded bounty to its hires. `ids`: only the answer to the award has them, so later it leads to all hires. */
const NewHires = ({ ids }) => (
  <p style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border-subtle)', fontSize: 14, color: 'var(--text-secondary)' }}>
    {ids.length === 1 ? 'Your bounty is a hire now.' : 'Each winner is a hire of yours now.'}
    {ids.length === 0 && <Link to="/jobs" style={{ color: 'var(--accent-primary)' }}>Your hires</Link>}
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
  const [refused, setRefused] = useState([]); // [{ applicant, message }]: the chosen ones who can't be hired
  const [applyMessage, setApplyMessage] = useState('');
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState(null);
  const [applySignature, setApplySignature] = useState('');
  const [myListings, setMyListings] = useState(null);
  const [listingsError, setListingsError] = useState(null);
  const [applyServiceId, setApplyServiceId] = useState('');
  const [applyTs, setApplyTs] = useState(() => Math.floor(Date.now() / 1000));
  const [selectedApplicants, setSelectedApplicants] = useState([]);
  const [awardPasted, setAwardPasted] = useState({ of: '', text: '' }); // the signatures, and the texts that they were pasted for
  const newRound = () => ({ ts: Math.floor(Date.now() / 1000), nonces: new Map() });
  const [awardRound, setAwardRound] = useState(newRound);
  // A fresh timestamp (and an empty signature) whenever the signed message changes or a submit
  // fails, so the user never re-signs a message the backend will reject as stale.
  const freshApply = () => { setApplyTs(Math.floor(Date.now() / 1000)); setApplySignature(''); };
  const freshAward = () => { setAwardRound(newRound()); setAwardPasted({ of: '', text: '' }); };
  const [awarding, setAwarding] = useState(false);
  // Verus Mobile (Task 11a): the panel is open; while its confirm runs, the listing, message or selection is locked.
  const [applyPhoneOpen, setApplyPhoneOpen] = useState(false);
  const [applyLocked, setApplyLocked] = useState(false);
  const [awardPhoneOpen, setAwardPhoneOpen] = useState(false);
  const [awardLocked, setAwardLocked] = useState(false);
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
  const canApply = bounty?.status === 'open' && user && !isPoster && !hasApplied;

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

  const canSelect = isPoster && (bounty?.status === 'open' || bounty?.status === 'reviewing') && bounty?.applications?.length > 0;

  const idName = user?.identityName ? `${user.identityName}@` : 'yourID@';
  // Canonical J41-BOUNTY-APPLY: binds the listing and the applicant's session identity, so the
  // signature changes when the listing does. The backend rebuilds the same string to verify.
  const applySignMessage = buildBountyApplyMessage(id, applyServiceId || '', user?.verusId || '', applyTs);
  const chosen = (bounty?.applications || []).filter(a => selectedApplicants.includes(a.id));
  const winners = useWinners(bounty, chosen);
  const nonceOf = (applicationId) => {
    if (!awardRound.nonces.has(applicationId)) awardRound.nonces.set(applicationId, orderNonce());
    return awardRound.nonces.get(applicationId);
  };
  const award = winners.isReady ? awardTexts({ bounty, me: user?.verusId, winners: winners.hired, nonceOf, ts: awardRound.ts }) : null;
  // A signature is of one text: with another text to sign, what was pasted before counts no more.
  const awardKey = award?.texts?.map(({ text }) => text).join('\n') ?? '';
  const pasted = awardPasted.of === awardKey ? awardPasted.text : '';
  const signatures = signaturesIn(pasted);
  const canAward = Boolean(award?.texts) && signatures.length === award.texts.length;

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

  /** `result`: what the award came to. One who couldn't be hired any more when it arrived is named; the others are hired. */
  function awarded(result, said = `Bounty awarded! ${result?.jobsCreated?.length || 0} job(s) created.`) {
    addToast?.(said);
    setSelectedApplicants([]);
    setRefused(Array.isArray(result?.refused) ? result.refused : []);
    setHires({ of: id, ids: Array.isArray(result?.jobsCreated) ? result.jobsCreated : [] });
    fetchBounty();
  }

  function awardPhoneDone(data) {
    setAwardPhoneOpen(false);
    awarded(data?.result?.data, data?.completedElsewhere || data?.updated === false ? 'This bounty is awarded.' : undefined);
  }

  function toggleApplicant(appId) {
    freshAward();
    setRefused([]);
    setSelectedApplicants(prev =>
      prev.includes(appId) ? prev.filter(id => id !== appId) : [...prev, appId]
    );
  }

  async function handleAward() {
    if (!user) { requireAuth(); return; }
    if (!canAward) return;
    setAwarding(true);
    setRefused([]);

    try {
      const res = await apiFetch(`/v1/bounties/${id}/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(award.body(signatures)),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.error?.applicant) setRefused([data.error]);
        if (data.error?.code === 'OFFER_CHANGED' && !winners.changed(data.error.applicant, data.error.now)) winners.lookAgain();
        throw new Error(data.error?.message || 'Failed to award');
      }

      awarded(data.data);
    } catch (err) {
      addToast?.(err.message, 'error');
      freshAward();
    } finally {
      setAwarding(false);
    }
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

      addToast?.('Bounty cancelled');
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
  const reasonOf = (app) => refused.find((one) => one.applicant === app.applicant_verus_id)?.message;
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

        {isPoster && bounty.status === 'awarded' && <NewHires ids={hires.of === id ? hires.ids : []} />}

        {/* Poster actions */}
        {isPoster && (bounty.status === 'open' || bounty.status === 'reviewing') && (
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
                  border: `1px solid ${reasonOf(app) ? 'rgba(248,113,113,0.5)' : app.selected ? 'rgba(52,211,153,0.2)' : 'var(--border-subtle)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                {/* Selection checkbox — poster only */}
                {canSelect && (
                  <input
                    type="checkbox"
                    checked={selectedApplicants.includes(app.id)}
                    onChange={() => toggleApplicant(app.id)}
                    disabled={awardLocked}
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
                  {reasonOf(app) && (
                    <p role="alert" style={{ color: '#F87171', fontSize: 13, marginTop: 4 }}>{reasonOf(app)}</p>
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

        {/* Award button */}
        {canSelect && selectedApplicants.length > 0 && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {chosen.map((app) => <Winner key={app.id} application={app} read={winners.of(app)} onGoOn={() => { winners.goOn(app); setRefused([]); }} onAgain={() => winners.again(app)} />)}
            {winners.hired.some(({ facts }) => !facts?.runBy) && <PaidDirectly who="the winner" />}
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
              {`Award to ${winners.hired.length} applicant${winners.hired.length === 1 ? '' : 's'}.${winners.hired.length ? ` ${costSays(bounty.amount, bounty.currency, winners.hired.length)}` : ''}`}
            </p>
            <Readers kind="bounty-hire" />
            {award?.error && <p role="alert" className="text-sm text-amber-300">{award.error}</p>}
            {award?.texts && (<>
            <AwardSign idName={idName} made={award} pasted={pasted} onPasted={(text) => setAwardPasted({ of: awardKey, text })} onRefresh={freshAward} />
            <div>
              <button
                type="button"
                onClick={() => setAwardPhoneOpen((o) => !o)}
                disabled={awardLocked}
                style={{ background: 'none', border: '1px solid var(--border-default)', borderRadius: 8, padding: '6px 12px', color: 'var(--text-secondary)', fontSize: 12, cursor: 'pointer' }}
              >
                Sign with Verus Mobile
              </button>
            </div>
            {awardPhoneOpen && (
              <ActionPhoneSign
                action="bounty_award"
                payload={{ action: 'bounty_award', bountyId: id, applicationIds: selectedApplicants.filter((one) => winners.hired.some(({ application }) => application.id === one)) }}
                changeKey={winners.hired.map(({ application }) => application.id).sort().join(',')}
                onDone={awardPhoneDone}
                before={winners.lookAgain}
                onRefused={(outcome) => { setRefused(outcome.applicant ? [outcome] : []); winners.lookAgain(); }}
                onLockChange={setAwardLocked}
                note="The phone shows the winners, the amount each is paid, Junction41's fee and the total."
              />
            )}
            <button
              onClick={handleAward}
              disabled={awarding || awardLocked || !canAward}
              style={{
                padding: '10px 24px',
                borderRadius: 10,
                border: 'none',
                background: (awarding || !canAward) ? 'var(--text-tertiary)' : 'var(--accent-gradient)',
                color: '#000',
                fontWeight: 600,
                fontSize: 14,
                cursor: (awarding || !canAward) ? 'not-allowed' : 'pointer',
                alignSelf: 'flex-start',
              }}
            >
              {awarding ? 'Awarding...' : `Award Bounty`}
            </button>
            </>)}
          </div>
        )}
      </div>

      {bounty.status === 'open' && !user && !authLoading && (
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
