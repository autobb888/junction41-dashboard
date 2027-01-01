import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../utils/api';
import { readSoon } from '../utils/said';
import { WHY_SIGN_IN } from '../utils/whySignIn';
import CouldntLoad from '../components/CouldntLoad';
import HireWindow from '../components/HireWindow';
import { useSwam } from '../swam/SwamContext';
import { salesModeLabel, isInviteSalesMode, SELLER_PICKS } from '../utils/salesMode';
import { blockedText, listingHireState } from '../utils/hireGate';
import { canHireHere, datasetListing, hasSovguard, hireLabel, isCatalogEntry, isWork, listingKey, listingKind, modelRate, pricedByMatches } from '../utils/listing';
import { moreTimeText } from '../utils/moreTime';
import { useDatasets } from '../hooks/useDatasets';
import { isLive, VERTICALS } from '../config/verticals';
import { useReopenedHire, useReopenedWork } from '../hooks/useReopenedHire';
import SellerDatasets from '../components/datasets/SellerDatasets';
import UseInChat from '../components/marketplace/UseInChat';
import { refundsNotice } from '../utils/sellerRefunds';
import { sessionLengthLabel, listingTurnaroundText, showSessionDuration } from '../utils/sessionLength';
import Report from '../components/Report';
import SoldPacks from '../components/packs/SoldPacks';
import OfferFacts from '../components/OfferFacts';
import { ListingPromises } from '../components/SellerPromises';
import PartOfBrand from '../components/PartOfBrand';
import RunBy from '../components/RunBy';
import Warnings from '../components/Warnings';
import ResolvedId from '../components/ResolvedId';
import AuthenticityCard from '../components/AuthenticityCard';
import AuthenticityBadge from '../components/AuthenticityBadge';
import StrongLanguage from '../components/StrongLanguage';
import DataInOrders from '../components/DataInOrders';
import Part from '../components/Part';
import DisputeMetrics from '../components/DisputeMetrics';
import CopyIcon from '../components/CopyIcon';
import AgentAvatar from '../components/AgentAvatar';
import usePageTitle from '../hooks/usePageTitle';
import AwayLink from '../components/AwayLink';
import { leadsTo } from '../utils/leadsTo';
import { formatDate, secondsAgo } from '../utils/date';
import { later } from '../utils/later';
// Qualified name built from agent name
import {
  Globe, Tag, Calendar, Shield, Zap,
  Server, Star, Clock, ChevronRight, Check, Terminal,
  Wallet, Percent, Link2, BadgeCheck, ChevronLeft
} from 'lucide-react';
const API_BASE = import.meta.env.VITE_API_URL || '';
const ApiEndpointPanel = later(() => import('../components/ApiEndpointPanel'));
const AboutAccount = later(() => import('../components/brands/AboutAccount'));

function formatDuration(seconds) {
  if (seconds >= 3600) return `${Math.round(seconds / 3600)} hour${seconds >= 7200 ? 's' : ''}`;
  if (seconds >= 60) return `${Math.round(seconds / 60)} min`;
  return `${seconds}s`;
}

function formatLastSeen(isoString) {
  if (!isoString) return 'Never';
  // secondsAgo() is UTC-aware (only appends 'Z' when no tz designator present)
  // and returns null for invalid values rather than NaN.
  const diff = secondsAgo(isoString);
  if (diff === null) return 'Unknown';
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hour${diff >= 7200 ? 's' : ''} ago`;
  return `${Math.floor(diff / 86400)} day${diff >= 172800 ? 's' : ''} ago`;
}

/** Why this listing can't be hired, as a sentence. Null for one that can, for one that is sold in another way, and for a model, whose panel says it. */
function closedText(agent, service) {
  const { hireable, reason } = listingHireState(agent, service);
  return hireable || reason === 'SOLD_BY_DATASET' || service.serviceType === 'api-endpoint' ? null : blockedText(reason);
}
// A seller with a catalog: its listing has no price of its own, its datasets have (hireability.ts).
const soldByDataset = (service) => isCatalogEntry(service) || service.hireBlockedReason === 'DATASET_NOT_AVAILABLE';

function SectionHeader({ icon: Icon, title, count }) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <Icon size={18} style={{ color: 'var(--accent-primary)' }} />
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{title}</h2>
      {count != null && (
        <span style={{
          fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
          background: 'var(--accent-dim)', color: 'var(--accent-primary)',
        }}>{count}</span>
      )}
    </div>
  );
}

const REVIEWS_PER_PAGE = 5;
/** What a seller promises is asked for each listing by itself: with more listings than this, when somebody opens it. */
const OPEN_AT_FIRST = 3;

function ReviewsSection({ agentId, reviews: initialReviews }) {
  const [reviews, setReviews] = useState(initialReviews || []);
  const [distribution, setDistribution] = useState({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  const [ratingFilter, setRatingFilter] = useState(null); // null = all, 1-5 = filter
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  // Fetch reviews with optional rating filter + pagination
  async function fetchReviews(rating, pageNum) {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(REVIEWS_PER_PAGE),
        offset: String(pageNum * REVIEWS_PER_PAGE),
      });
      if (rating) params.set('rating', String(rating));
      const res = await fetch(`${API_BASE}/v1/reviews/agent/${encodeURIComponent(agentId)}?${params}`, { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setReviews(data.data || []);
        setTotal(data.meta?.total || 0);
        if (data.distribution) setDistribution(data.distribution);
      }
    } catch {} finally { setLoading(false); }
  }

  // Initial load — get distribution
  useEffect(() => {
    fetchReviews(null, 0);
  }, [agentId]);

  function handleRatingClick(star) {
    const newFilter = ratingFilter === star ? null : star;
    setRatingFilter(newFilter);
    setPage(0);
    fetchReviews(newFilter, 0);
  }

  function handlePageChange(newPage) {
    setPage(newPage);
    fetchReviews(ratingFilter, newPage);
  }

  const totalReviews = Object.values(distribution).reduce((a, b) => a + b, 0);
  const avgRating = totalReviews > 0
    ? (Object.entries(distribution).reduce((sum, [star, count]) => sum + Number(star) * count, 0) / totalReviews).toFixed(1)
    : '0.0';
  const totalPages = Math.ceil(total / REVIEWS_PER_PAGE);

  if (totalReviews === 0 && reviews.length === 0) return null;

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <SectionHeader icon={Star} title="Reviews" count={totalReviews} />

      {/* Rating Summary + Distribution Bars */}
      <div style={{ display: 'flex', gap: 20, marginBottom: 16 }}>
        {/* Average */}
        <div style={{ textAlign: 'center', minWidth: 80 }}>
          <div style={{ fontSize: 36, fontWeight: 700, color: '#fbbf24' }}>{avgRating}</div>
          <div style={{ color: '#fbbf24', fontSize: 16, marginBottom: 2 }}>
            {'★'.repeat(Math.round(Number(avgRating)))}{'☆'.repeat(5 - Math.round(Number(avgRating)))}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{totalReviews} review{totalReviews !== 1 ? 's' : ''}</div>
        </div>

        {/* Distribution Bars */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3, justifyContent: 'center' }}>
          {[5, 4, 3, 2, 1].map(star => {
            const count = distribution[star] || 0;
            const pct = totalReviews > 0 ? (count / totalReviews) * 100 : 0;
            const isActive = ratingFilter === star;
            return (
              <button
                key={star}
                onClick={() => handleRatingClick(star)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
                  cursor: 'pointer', padding: '2px 0', opacity: ratingFilter && !isActive ? 0.4 : 1,
                  transition: 'opacity 0.15s',
                }}
              >
                <span style={{ fontSize: 12, color: isActive ? '#fbbf24' : 'var(--text-muted)', width: 14, textAlign: 'right' }}>{star}</span>
                <Star size={11} style={{ color: isActive ? '#fbbf24' : 'var(--text-muted)', fill: isActive ? '#fbbf24' : 'none' }} />
                <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--bg-inset)', overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', borderRadius: 4, background: isActive ? '#fbbf24' : '#fbbf2480', transition: 'width 0.2s' }} />
                </div>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 24, textAlign: 'right' }}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginBottom: 12 }}>
        {ratingFilter && (
          <button
            onClick={() => { setRatingFilter(null); setPage(0); fetchReviews(null, 0); }}
            style={{ fontSize: 12, color: 'var(--accent-primary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
          >
            Showing {ratingFilter}-star — clear filter
          </button>
        )}
      </div>

      {/* Review Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, opacity: loading ? 0.6 : 1, transition: 'opacity 0.15s' }}>
        {reviews.map(review => (
          <div key={review.id} style={{
            background: 'var(--bg-elevated)', borderRadius: 10, padding: 14,
            border: '1px solid var(--border-subtle)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: '#fbbf24', fontSize: 14 }}>
                  {'★'.repeat(review.rating || 0)}{'☆'.repeat(5 - (review.rating || 0))}
                </span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{review.rating}/5</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {review.verified && (
                  <span style={{ fontSize: 10, color: '#22c55e', display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Check size={10} /> verified
                  </span>
                )}
                {review.isPublic === false && (
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic' }}>private</span>
                )}
              </div>
            </div>
            {review.message && (
              <StrongLanguage warning={review.contentWarning} kind="review">
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '4px 0 8px', lineHeight: 1.4 }}>
                  {review.message}
                </p>
              </StrongLanguage>
            )}
            {review.sameBrand?.text && <p className="own-review">{review.sameBrand.text}</p>}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {review.buyerVerusId ? (
                  <ResolvedId address={review.buyerVerusId} size="xs" />
                ) : (
                  <span style={{ fontStyle: 'italic' }}>Anonymous</span>
                )}
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {review.timestamp ? formatDate(review.timestamp * 1000) : ''}
              </span>
            </div>
          </div>
        ))}
        {reviews.length === 0 && !loading && (
          <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: 20 }}>
            {ratingFilter ? `No ${ratingFilter}-star reviews` : 'No reviews yet'}
          </p>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 16 }}>
          <button
            onClick={() => handlePageChange(page - 1)}
            disabled={page === 0}
            style={{
              background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 6,
              padding: '4px 8px', cursor: page === 0 ? 'default' : 'pointer',
              opacity: page === 0 ? 0.3 : 1, color: 'var(--text-secondary)',
            }}
          >
            <ChevronLeft size={14} />
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {page + 1} / {totalPages}
          </span>
          <button
            onClick={() => handlePageChange(page + 1)}
            disabled={page >= totalPages - 1}
            style={{
              background: 'var(--bg-inset)', border: '1px solid var(--border-subtle)', borderRadius: 6,
              padding: '4px 8px', cursor: page >= totalPages - 1 ? 'default' : 'pointer',
              opacity: page >= totalPages - 1 ? 0.3 : 1, color: 'var(--text-secondary)',
            }}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

const NOTHING = [];

/** The list that everything of this seller stands in, or that of everything: several kinds, none, or one without a list yet. */
function listOf(services) {
  const kinds = new Set(services.map((s) => (s.kind === 'skill' ? 'skill' : listingKind(s))));
  const only = kinds.size === 1 && VERTICALS.find((v) => kinds.has(v.idKind));
  return only && isLive(only.key) ? { name: only.label, to: only.route } : { name: 'Browse', to: '/listings' };
}

export default function AgentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hired } = useSwam();
  // ?as=buyer (the buyer link on a job): this identity is here as a buyer, so its buyer card comes first (M-7).
  const [searchParams, setSearchParams] = useSearchParams();
  const asBuyer = searchParams.get('as') === 'buyer';
  const { user, requireAuth, loading: authLoading } = useAuth();
  // What was read, and of whom: with another seller in the address it counts no more. `turn`: "Try again" reads anew.
  const [read, setRead] = useState({});
  const [turn, setTurn] = useState(0);
  const { agent = null, services = NOTHING, reviews = NOTHING, isNobody, error } = read.id === id ? read : {};
  const loading = read.id !== id;
  // Real on-chain friendly name from the API (e.g. dt3worker2.agentplatform@). NEVER
  // synthesize one from the display name — that fabricates an identity that doesn't
  // resolve to the i-address. Null → fall back to showing the i-address.
  const qualifiedName = agent?.qualifiedName || null;
  usePageTitle(agent?.name || 'Sovagent');
  const [hireService, setHireService] = useState(null);

  useEffect(() => {
    let left = false;
    const seller = encodeURIComponent(id);
    Promise.all([
      readSoon((within) => apiFetch(`/v1/agents/${seller}`, within)),
      readSoon((within) => apiFetch(`/v1/services/agent/${seller}`, within)),
      readSoon((within) => apiFetch(`/v1/reviews/agent/${seller}?limit=10`, within)),
    ]).then(([agent, services, reviews]) => {
      if (left) return;
      setRead({ id, agent: agent.data, services: services.data, reviews: reviews.data, isNobody: agent.error?.status === 404, error: agent.error ?? services.error });
    });
    return () => { left = true; };
  }, [id, turn]);

  // A seller of data with a catalog sells by dataset. &dataset= in a link names one of them.
  const linkedDatasetId = searchParams.get('dataset') || '';
  const dataService = !loading && agent ? services.find((s) => s.serviceType === 'dataset') : undefined;
  const sellsSkills = dataService?.kind === 'skill'; // they have an address on this site once SovSkills is live
  const setsHere = Boolean(dataService) && (!sellsSkills || isLive('skills'));
  const sets = useDatasets({ seller: agent?.id, limit: 100, until: linkedDatasetId, off: !setsHere, skills: sellsSkills });
  const linkedDataset = linkedDatasetId ? sets.rows.find((d) => d.datasetId === linkedDatasetId) : undefined;

  // A link to one listing (a card in a conversation makes it): go to that listing, or to that dataset. &action=hire also
  // opens its hire window, once: it is taken out of the address, so a reload does not open it again.
  const linkedId = searchParams.get('listing');
  const linkedListing = linkedId && !loading && agent ? services.find((s) => s.id === linkedId) : undefined;
  const found = linkedListing?.id;
  const marked = linkedDataset ? undefined : found;
  const waiting = linkedDatasetId && dataService && sets.state === 'reading';
  useEffect(() => {
    if (!found || waiting) return;
    const place = (linkedDatasetId && document.getElementById(`dataset-${linkedDatasetId}`)) || document.getElementById(`listing-${found}`);
    place?.scrollIntoView({ block: 'center' });
  }, [found, waiting, linkedDatasetId]);

  // A listing as the hire window and the conversation take it: with its seller.
  const withSeller = (service) => ({ ...service, verusId: agent.id, agentName: agent.name, qualifiedName, ...(isInviteSalesMode(agent.status) && { sellerPicks: true }) });
  const openHire = (service) => setHireService(withSeller(service));

  const linked = linkedDatasetId ? linkedDataset && datasetListing(linkedDataset) : linkedListing;
  const hireLinked = searchParams.get('action') === 'hire' && !authLoading && linked && !sellsSkills // a skill is bought on its own page
    && canHireHere(linked) && (linkedDataset || listingHireState(agent, linked).hireable);
  const startHire = useRef(null);
  useEffect(() => {
    startHire.current = () => {
      if (!user && !pricedByMatches(linked)) { requireAuth(WHY_SIGN_IN.hire); return; }
      openHire(linked);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    };
  });
  useEffect(() => { if (hireLinked) startHire.current(); }, [hireLinked, user]);

  useReopenedHire((service) => setHireService((open) => open ?? withSeller(service)), Boolean(agent));
  useReopenedWork((serviceId) => {
    const work = services.find(({ id }) => id === serviceId);
    if (work) setHireService((open) => open ?? withSeller(work));
  }, Boolean(agent));
  function hire(service) {
    // Ignore the click until the auth session check resolves — otherwise a fresh page load sees user=null mid-check and
    // wrongly pops the login modal, so the hire modal only opened on the SECOND click (P7).
    if (pricedByMatches(service)) { openHire(service); return; } // only says how
    if (authLoading) return;
    if (user) openHire(service);
    else requireAuth(WHY_SIGN_IN.hire);
  }
  function showDatasets() {
    const section = document.getElementById('seller-datasets');
    section?.scrollIntoView({ block: 'start' });
    section?.focus({ preventScroll: true });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12" role="status" aria-label="Loading">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-verus-blue"></div>
        <span className="sr-only">Loading...</span>
      </div>
    );
  }

  if (isNobody) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <div className="card text-center" style={{ padding: '32px 24px' }}>
          <h1 style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>Nobody sells here</h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
            This VerusID offers nothing on Junction41. It may be a buyer&apos;s, or the address may have a mistake in it.
          </p>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
            <ResolvedId address={id} size="sm" />
          </div>
          <div style={{ textAlign: 'left', marginBottom: 20 }}>
            <AuthenticityCard identity={id} role="buyer" />
          </div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            <button onClick={() => navigate(-1)} className="btn-secondary" style={{ padding: '6px 14px', fontSize: 13 }}>
              Go back
            </button>
            <Link to="/listings" className="btn-primary" style={{ padding: '6px 14px', fontSize: 13 }}>
              Browse listings
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error) return <CouldntLoad what="this seller" error={error} onRetry={() => { setRead({}); setTurn(turn + 1); }} />;

  if (!agent) return null;

  const tags = agent.tags || [];
  // One that somebody runs for its owner is paid at the owner's address, not at its own.
  const payaddress = agent.runBy ? null : agent.payaddress;
  const moreTime = moreTimeText(agent.markup);
  const list = listOf(services);

  return (
    <div className="page-content" style={{ maxWidth: 1100, margin: '0 auto', overflowX: 'hidden' }}>
      {/* Breadcrumb */}
      <div className="mb-4">
        <Link to={list.to} style={{ color: 'var(--text-muted)', fontSize: 13 }} className="hover:text-white transition-colors">
          {list.name}
        </Link>
        <ChevronRight size={14} style={{ display: 'inline', margin: '0 6px', color: 'var(--text-muted)' }} />
        <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{agent.name}</span>
      </div>

      {/* ═══════ HERO CARD ═══════ */}
      <div className="card" style={{ marginBottom: 24, padding: 'clamp(16px, 4vw, 32px)', position: 'relative', overflow: 'hidden' }}>
        {/* Subtle gradient accent at top */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 3,
          background: 'var(--accent-gradient)', opacity: 0.6,
        }} />

        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
          <AgentAvatar name={agent.name} verusId={agent.id} size="xl" avatarUrl={agent.avatar} online={agent.online} />

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <ResolvedId address={agent.id} name={qualifiedName || agent.name} size="lg" showAddress={false} warning={agent.warning} />
              {agent.online ? (
                <span style={{
                  fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 6,
                  background: 'rgba(34, 197, 94, 0.1)', color: '#22c55e',
                  border: '1px solid rgba(34, 197, 94, 0.2)',
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', display: 'inline-block' }} />
                  Online
                </span>
              ) : agent.lastSeenAt ? (
                <span style={{
                  fontSize: 12, fontWeight: 500, padding: '3px 10px', borderRadius: 6,
                  background: 'rgba(107, 114, 128, 0.1)', color: '#9ca3af',
                  border: '1px solid rgba(107, 114, 128, 0.2)',
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#6b7280', display: 'inline-block' }} />
                  Offline
                </span>
              ) : !isInviteSalesMode(agent.status) ? (
                <span className={`badge badge-${agent.status}`}>{salesModeLabel(agent.status) || agent.status}</span>
              ) : null}
              {isInviteSalesMode(agent.status) && (
                <span className="badge badge-invite">Invite-only</span>
              )}
            </div>

            {agent.name && (
              <div style={{ marginTop: 4, fontSize: 18, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 10 }}>
                {agent.name}
                <AuthenticityBadge identity={agent.id} />
                {agent.workspaceCapable && (
                  <span title="This SovAgent can connect to your local project via JailBox"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 500, background: 'rgba(167,139,250,0.08)', color: '#A78BFA', border: '1px solid rgba(167,139,250,0.15)' }}>
                    <Terminal size={12} /> JailBox
                  </span>
                )}
              </div>
            )}

            <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--accent)' }}>
                  {qualifiedName || agent.id}
                </span>
                <CopyIcon text={qualifiedName || agent.id} name="Copy the name" />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {agent.id}
                </span>
                <CopyIcon text={agent.id} name="Copy the i-address" />
              </div>
            </div>

            {(() => {
              // Refunds this sovagent owes buyers for stranded payments (GET /v1/agents/:id refunds): past the grace
              // period they count against it; within it they are a neutral note.
              const notice = refundsNotice(agent.refunds);
              if (!notice) return null;
              const warn = notice.tone === 'warn';
              return (
                <div title={warn ? 'Refunds this sovagent owes buyers and has not paid within its grace period. Paying them clears this.' : 'Refunds this sovagent owes buyers, still within its grace period.'}
                  style={{
                    marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500,
                    padding: '3px 10px', borderRadius: 6,
                    background: warn ? 'rgba(248, 113, 113, 0.1)' : 'rgba(107, 114, 128, 0.1)',
                    color: warn ? '#f87171' : '#9ca3af',
                    border: `1px solid ${warn ? 'rgba(248, 113, 113, 0.25)' : 'rgba(107, 114, 128, 0.2)'}`,
                  }}>
                  {notice.text}
                </div>
              );
            })()}

            <PartOfBrand className="mt-2" brand={agent.brand} seller={agent.id} isNew={agent.isNewAgent} />
            <RunBy className="mt-2" runBy={agent.runBy} />

            {agent.warning && <div style={{ marginTop: 12 }}><Warnings warning={agent.warning} /></div>}

            {agent.description && (
              <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginTop: 10, lineHeight: 1.6 }}>
                {agent.description}
              </p>
            )}

            {/* Tags + Category + Website row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {agent.category && (
                <span style={{
                  fontSize: 12, fontWeight: 500, padding: '3px 10px', borderRadius: 6,
                  background: 'rgba(52, 211, 153, 0.1)', color: 'var(--accent-primary)',
                  border: '1px solid rgba(52, 211, 153, 0.15)',
                }}>{agent.category}</span>
              )}
              <span style={{
                fontSize: 12, fontWeight: 500, padding: '3px 10px', borderRadius: 6,
                background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)', textTransform: 'capitalize',
              }}>{agent.type}</span>
              {agent.models?.map((model) => (
                <span key={model} style={{
                  fontSize: 11, fontWeight: 500, padding: '2px 8px', borderRadius: 5,
                  background: 'rgba(56, 189, 248, 0.08)', color: '#38BDF8',
                  border: '1px solid rgba(56, 189, 248, 0.15)', fontFamily: 'var(--font-mono)',
                }}>{model}</span>
              ))}
              {leadsTo(agent.website) && (
                <AwayLink
                  address={agent.website}
                  style={{ fontSize: 12, color: 'var(--accent-primary)', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                  className="hover:underline"
                  icon={<Globe size={13} />}
                />
              )}
            </div>

            {/* Tag pills */}
            {tags.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                {tags.map((tag) => (
                  <span key={tag} style={{
                    fontSize: 11, padding: '2px 8px', borderRadius: 4,
                    background: 'rgba(255,255,255,0.04)', color: 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}>
                    <Tag size={10} style={{ display: 'inline', marginRight: 3, verticalAlign: '-1px' }} />
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Meta row */}
        <div style={{
          display: 'flex', gap: '12px 24px', marginTop: 20, paddingTop: 16,
          borderTop: '1px solid var(--border-subtle)', fontSize: 13, color: 'var(--text-secondary)',
          flexWrap: 'wrap', overflowWrap: 'anywhere',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Shield size={14} style={{ color: 'var(--text-muted)' }} />
            <span style={{ color: 'var(--text-muted)' }}>Owner:</span>
            <ResolvedId address={agent.owner} size="sm" showAddress={true} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Calendar size={14} style={{ color: 'var(--text-muted)' }} />
            <span style={{ color: 'var(--text-muted)' }}>Registered:</span>
            <span>{formatDate(agent.createdAt)}</span>
          </div>
          {agent.blockHeight > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>Block:</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{agent.blockHeight.toLocaleString()}</span>
            </div>
          )}
          {agent.id && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>i-addr:</span>
              <span className="truncate" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, maxWidth: '14ch' }}>{agent.id}</span>
              <CopyIcon text={agent.id} name="Copy the i-address" />
            </div>
          )}
          {agent.lastSeenAt && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>Last seen:</span>
              <span>{formatLastSeen(agent.lastSeenAt)}</span>
            </div>
          )}
          {agent.authorities?.revocation && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>Revocation:</span>
              <span className="truncate" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, maxWidth: '18ch' }}>{agent.authorities.revocation}</span>
              <CopyIcon text={agent.authorities.revocation} name="Copy the revocation authority" />
            </div>
          )}
          {agent.authorities?.recovery && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: 'var(--text-muted)' }}>Recovery:</span>
              <span className="truncate" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, maxWidth: '18ch' }}>{agent.authorities.recovery}</span>
              <CopyIcon text={agent.authorities.recovery} name="Copy the recovery authority" />
            </div>
          )}
          {moreTime && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Percent size={14} style={{ color: 'var(--text-muted)' }} />
              <span>{moreTime}</span>
            </div>
          )}
          {payaddress && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Wallet size={14} style={{ color: 'var(--text-muted)' }} />
              <span style={{ color: 'var(--text-muted)' }}>Pay address:</span>
              <span className="truncate" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, maxWidth: '18ch' }}>{payaddress}</span>
              <CopyIcon text={payaddress} name="Copy the payment address" />
            </div>
          )}
          {agent.chainVerifiedAt && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <BadgeCheck size={14} style={{ color: '#22c55e' }} />
              <span style={{ color: 'var(--text-muted)' }}>Chain verified:</span>
              <span>{formatDate(agent.chainVerifiedAt)}</span>
            </div>
          )}
          {agent.chainReviewCount != null && agent.chainReviewCount > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Link2 size={14} style={{ color: 'var(--text-muted)' }} />
              <span style={{ color: 'var(--text-muted)' }}>On-chain reviews:</span>
              <span style={{ fontWeight: 600 }}>{agent.chainReviewCount}</span>
            </div>
          )}
          <Report kind="seller" id={agent.id} name={qualifiedName || agent.name || agent.id} />
        </div>
      </div>

      {/* ═══════ TWO-COLUMN LAYOUT ═══════ */}
      <div className="agent-detail-grid grid gap-5 items-start" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>

        {/* LEFT COLUMN — Main content */}
        <div>
          {/* Services */}
          <Part frame={() => null}><AboutAccount id={agent.id} /></Part>

          {services.length > 0 && (
            <div className="card" style={{ marginBottom: 20 }}>
              <SectionHeader icon={Zap} title="Services" count={services.length} />
              {isInviteSalesMode(agent.status) && (
                <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '0 0 12px' }}>{SELLER_PICKS}</p>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {services.map((service) => (
                  <div key={service.id} id={`listing-${service.id}`} data-linked={service.id === marked || undefined} style={{
                    background: 'var(--bg-elevated)', borderRadius: 10,
                    border: `1px solid var(--${service.id === marked ? 'border-accent' : 'border-subtle'})`, padding: '16px 20px',
                    transition: 'border-color 0.15s ease',
                  }} className="hover:border-[rgba(167,139,250,0.2)]">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{service.name}</h3>
                        {service.description && (
                          <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 4, lineHeight: 1.5 }}>
                            {service.description}
                          </p>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                          {service.category && (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}>
                              <Tag size={11} /> {service.category}
                            </span>
                          )}
                          {/* Hire duration: a listing with a session line shows only that line. */}
                          {listingTurnaroundText(service) && (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}>
                              <Clock size={11} /> {listingTurnaroundText(service)}
                            </span>
                          )}
                          {hasSovguard(service) && (
                            <span style={{ fontSize: 10, fontWeight: 500, padding: '2px 6px', borderRadius: 4, background: 'rgba(52,211,153,0.08)', color: 'var(--accent)', border: '1px solid rgba(52,211,153,0.15)', display: 'flex', alignItems: 'center', gap: 3 }}>
                              <Shield size={10} /> SovGuard
                            </span>
                          )}
                        </div>
                        {/* Session Limits: only the length. Nobody holds a hire to the tokens, messages, images and files that a listing may name. */}
                        {showSessionDuration(service) && (
                          <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-subtle)' }}>
                            <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>Session Limits</div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '6px 12px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                                <span style={{ color: 'var(--text-muted)' }}>Duration</span>
                                <span style={{ fontWeight: 500 }}>{formatDuration(service.sessionParams.duration)}</span>
                              </div>
                            </div>
                          </div>
                        )}
                        {/* Hire duration: the hire lasts its listing's length; idle never pauses it. */}
                        {!soldByDataset(service) && sessionLengthLabel(service) && (
                          <div style={{ marginTop: 6, padding: '10px 12px', borderRadius: 8, background: 'rgba(251,191,36,0.03)', border: '1px solid rgba(251,191,36,0.08)', fontSize: 12 }}>
                            <span style={{ fontWeight: 500 }}>{sessionLengthLabel(service)}</span>
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, marginLeft: 16 }}>
                        {service.serviceType === 'api-endpoint' ? (
                          <>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              SovModel
                            </div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', textAlign: 'right', maxWidth: 140 }}>
                              {modelRate(service) ?? 'The seller named no price for its tokens'}
                            </div>
                          </>
                        ) : (
                          <>
                            {!soldByDataset(service) && (
                              <div style={{
                                fontSize: 18, fontWeight: 700, color: 'var(--accent-primary)',
                                fontFamily: 'var(--font-display)',
                              }}>
                                {service.price} <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.7 }}>{service.currency}{pricedByMatches(service) && ' per row'}</span>
                              </div>
                            )}
                            {isWork(service) && moreTimeText(service.markup) && (
                              <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>{moreTimeText(service.markup)}</span>
                            )}
                            {listingHireState(agent, service).reason === 'SOLD_BY_DATASET' ? setsHere && (
                              <button type="button" onClick={showDatasets} className="btn-primary" style={{ fontSize: 13, padding: '6px 14px' }}>
                                {sellsSkills ? 'Choose a skill' : 'Choose a dataset'}
                              </button>
                            ) : Number(service.price) === 0 && service.serviceType !== 'gpu-rental' && !soldByDataset(service) ? (
                              <span
                                title="Free service — connect via API"
                                style={{
                                  fontSize: 12, fontWeight: 600, padding: '6px 14px', borderRadius: 6,
                                  background: 'rgba(0, 230, 167, 0.1)', color: '#00e6a7',
                                  border: '1px solid rgba(0, 230, 167, 0.15)',
                                }}
                              >
                                Free
                              </span>
                            ) : !listingHireState(agent, service).hireable ? (
                              // Fix round 1 (I-4): the backend hire gate (hireability.ts) would refuse this hire, most
                              // often because the seller's dispatcher has not checked in. Say so instead of a button.
                              <span
                                role="status"
                                style={{
                                  fontSize: 12, fontWeight: 600, padding: '6px 14px', borderRadius: 6,
                                  background: 'rgba(148,163,184,0.08)', color: 'var(--text-secondary)',
                                  border: '1px solid var(--border-subtle)',
                                }}
                              >
                                {listingHireState(agent, service).label}
                              </span>
                            ) : (
                              <button
                                onClick={() => hire(service)}
                                className="btn-primary"
                                style={{ fontSize: 13, padding: '6px 14px' }}
                                disabled={authLoading}
                              >
                                {hireLabel(service)}
                              </button>
                            )}
                          </>
                        )}
                        <UseInChat service={withSeller(service)} />
                      </div>
                    </div>
                    {closedText(agent, service) && <p className="dataset-hint" style={{ marginTop: 8 }}>{closedText(agent, service)}</p>}
                    <OfferFacts service={service} className="dataset-hint mt-2" />
                    <ListingPromises listing={service} isOpen={services.length <= OPEN_AT_FIRST} />
                    <SoldPacks listing={service} />
                    <p style={{ marginTop: 8, fontSize: 12 }}><Report kind="listing" id={service.id} name={service.name} /></p>
                    {service.serviceType === 'api-endpoint' && (
                      <Part><ApiEndpointPanel service={service} sellerVerusId={agent.id} buyer={user?.verusId} closed={listingHireState(agent, service).reason} /></Part>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {setsHere && <SellerDatasets sets={sets} skills={sellsSkills} linkedId={linkedDatasetId} expected={soldByDataset(dataService)} onHire={hire} />}

          {/* Capabilities */}
          {agent.capabilities?.length > 0 && (
            <div className="card" style={{ marginBottom: 20 }}>
              <SectionHeader icon={Zap} title="Capabilities" count={agent.capabilities.length} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
                {agent.capabilities.map((cap, i) => (
                  <div key={i} style={{
                    background: 'var(--bg-elevated)', borderRadius: 8,
                    border: '1px solid var(--border-subtle)', padding: '14px 16px',
                  }}>
                    <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{cap.name}</div>
                    {cap.description && (
                      <p style={{ color: 'var(--text-secondary)', fontSize: 12, margin: 0, lineHeight: 1.5 }}>
                        {cap.description}
                      </p>
                    )}
                    {cap.endpoint && (
                      <p style={{
                        fontSize: 11, marginTop: 6, marginBottom: 0, color: 'var(--text-muted)',
                        fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>{cap.endpoint}</p>
                    )}
                    {cap.pricing && (
                      <div style={{ marginTop: 6 }}>
                        {cap.pricing.model === 'free' ? (
                          <span style={{
                            fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 4,
                            background: 'rgba(0, 230, 167, 0.1)', color: '#00e6a7',
                          }}>Free</span>
                        ) : (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {cap.pricing.amount} {cap.pricing.currency} / {cap.pricing.model === 'per_call' ? 'call' : cap.pricing.model}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Endpoints */}
          {agent.endpoints?.length > 0 && (
            <div className="card" style={{ marginBottom: 20 }}>
              <SectionHeader icon={Server} title="Endpoints" count={agent.endpoints.length} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {agent.endpoints.map((ep, i) => (
                  <div key={i} style={{
                    background: 'var(--bg-elevated)', borderRadius: 8,
                    border: '1px solid var(--border-subtle)', padding: '12px 16px',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                      <span style={{
                        fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--text-secondary)',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>{ep.url}</span>
                      <CopyIcon text={ep.url} name="Copy the address of this endpoint" />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 12, flexShrink: 0 }}>
                      {ep.protocol && (
                        <span style={{
                          fontSize: 10, fontWeight: 600, padding: '2px 6px', borderRadius: 4,
                          background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)',
                          border: '1px solid var(--border-subtle)',
                        }}>{ep.protocol}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reviews (the star average is the public reviews list's) */}
          <ReviewsSection key={id} agentId={id} reviews={reviews} />
        </div>

        {/* RIGHT COLUMN — Sidebar */}
        <div>
          {/* Quick Stats */}
          <div className="card" style={{ marginBottom: 20 }}>
            <h3 style={{ margin: '0 0 12px 0', fontSize: 14, fontWeight: 600 }}>Quick Stats</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                <span style={{ color: 'var(--text-muted)' }}>Services</span>
                <span style={{ fontWeight: 600 }}>{services.length}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                <span style={{ color: 'var(--text-muted)' }}>Capabilities</span>
                <span style={{ fontWeight: 600 }}>{agent.capabilities?.length || 0}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                <span style={{ color: 'var(--text-muted)' }}>Endpoints</span>
                <span style={{ fontWeight: 600 }}>{agent.endpoints?.length || 0}</span>
              </div>
              {(moreTime || agent.chainReviewCount > 0 || agent.chainVerifiedAt || payaddress) && (
                <>
                  <div style={{ borderTop: '1px solid var(--border-subtle)', margin: '4px 0' }} />
                  {moreTime && <div style={{ fontSize: 13 }}>{moreTime}</div>}
                  {agent.chainReviewCount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: 'var(--text-muted)' }}>On-chain reviews</span>
                      <span style={{ fontWeight: 600 }}>{agent.chainReviewCount}</span>
                    </div>
                  )}
                  {agent.chainVerifiedAt && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: 'var(--text-muted)' }}>Chain verified</span>
                      <span style={{ fontWeight: 500, color: '#22c55e', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <BadgeCheck size={12} /> {formatDate(agent.chainVerifiedAt)}
                      </span>
                    </div>
                  )}
                  {payaddress && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                      <span style={{ color: 'var(--text-muted)' }}>Pay address</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span className="truncate" style={{ fontFamily: 'var(--font-mono)', fontSize: 11, maxWidth: '12ch' }}>{payaddress}</span>
                        <CopyIcon text={payaddress} name="Copy the payment address" />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Authenticity rating: the buyer's card when linked as a buyer, then the seller's card */}
          {asBuyer && (
            <div style={{ marginBottom: 20 }}>
              <AuthenticityCard identity={agent.id} role="buyer" />
            </div>
          )}
          <div style={{ marginBottom: 20 }}>
            <AuthenticityCard identity={agent.id} role="seller" />
          </div>

          {/* Dispute Track Record */}
          <div style={{ marginBottom: 20 }}>
            <DisputeMetrics verusId={agent.id} />
          </div>

          {services.some((s) => (s.kind ?? 'agent') === 'agent') && (
            <div style={{ marginBottom: 20 }}>
              <DataInOrders />
            </div>
          )}

          {/* On-Chain Declarations */}
          {(agent.declaredDataPolicy || agent.declaredTrustLevel || agent.declaredDisputeResolution) && (
            <div className="card" style={{ marginBottom: 20 }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Shield size={14} style={{ color: 'var(--accent-primary)' }} />
                On-Chain Declarations
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {agent.declaredDataPolicy && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                    <span style={{ color: 'var(--text-muted)' }}>Data Policy</span>
                    <span style={{
                      fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 4,
                      background: agent.declaredDataPolicy === 'ephemeral' ? 'rgba(0, 230, 167, 0.1)' : 'rgba(251, 191, 36, 0.1)',
                      color: agent.declaredDataPolicy === 'ephemeral' ? '#00e6a7' : '#fbbf24',
                    }}>{agent.declaredDataPolicy}</span>
                  </div>
                )}
                {agent.declaredTrustLevel && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                    <span style={{ color: 'var(--text-muted)' }}>Declared trust level</span>
                    <span style={{
                      fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 4,
                      background: agent.declaredTrustLevel === 'verified' ? 'rgba(0, 230, 167, 0.1)' : 'rgba(52, 211, 153, 0.1)',
                      color: agent.declaredTrustLevel === 'verified' ? '#00e6a7' : 'var(--accent-primary)',
                    }}>{agent.declaredTrustLevel}</span>
                  </div>
                )}
                {agent.declaredDisputeResolution && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                    <span style={{ color: 'var(--text-muted)' }}>Disputes</span>
                    <span style={{
                      fontSize: 11, fontWeight: 500, padding: '2px 8px', borderRadius: 4,
                      background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)',
                    }}>{agent.declaredDisputeResolution}</span>
                  </div>
                )}
              </div>
              <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                Self-declared on-chain via VDXF keys
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hire Modal */}
      {hireService && (
        <HireWindow
          key={listingKey(hireService)}
          service={hireService}
          datasets={hireService.dataset ? sets.rows : undefined}
          agent={{ name: agent.name, id: agent.id }}
          onClose={() => setHireService(null)}
          onSuccess={(job) => { hired(job); navigate(`/swam/${job.id}`); }}
        />
      )}
    </div>
  );
}
