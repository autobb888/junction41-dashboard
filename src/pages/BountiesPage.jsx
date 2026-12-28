import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Award, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { WHY_SIGN_IN } from '../utils/whySignIn';
import PostBountyModal from '../components/PostBountyModal';
import VerticalSwitcher from '../components/VerticalSwitcher';
import BountyCard from '../components/marketplace/BountyCard';
import WantedBoard from '../components/wanted/WantedBoard';
import CouldntLoad from '../components/CouldntLoad';
import { SkeletonList } from '../components/Skeleton';
import { usePages } from '../hooks/usePages';
import { apiFetch } from '../utils/api';
import { readSoon } from '../utils/said';

const PAGE_SIZE = 12;

const KINDS = [['work', 'Work', '/sovbounties'], ['data', 'Data wanted', '/sovbounties?kind=data']];

/** SovBounties: work that somebody pays for, and data that somebody would buy. */
export default function BountiesPage() {
  const [params] = useSearchParams();
  const open = params.get('kind') === 'data' ? 'data' : 'work';
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)' }}>
      {/* Marketplace vertical switcher (sovagents / sovbounties / …) */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 24px 0' }}>
        <VerticalSwitcher />
        <nav aria-label="Kinds of bounties" className="wanted-tabs">
          {KINDS.map(([kind, label, to]) => <Link key={kind} to={to} aria-current={kind === open ? 'page' : undefined}>{label}</Link>)}
        </nav>
      </div>
      {open === 'data' ? <div className="wanted-board"><WantedBoard /></div> : <WorkBoard />}
    </div>
  );
}

/** The tab "Work": open tasks that anybody can apply for. */
function WorkBoard() {
  const { user, requireAuth } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [categories, setCategories] = useState([]);

  // Load categories
  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/v1/services/categories');
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          const cats = (data.data || []).map(c => typeof c === 'string' ? c : c.name);
          setCategories(cats);
        }
      } catch {}
    })();
  }, []);

  const list = usePages(async (offset = 0) => {
    const params = new URLSearchParams({ limit: PAGE_SIZE, offset });
    if (selectedCategory) params.set('category', selectedCategory);
    const page = await readSoon((within) => apiFetch(`/v1/bounties?${params}`, within));
    return page.error ? page : { ...page, nextCursor: page.meta?.hasMore ? offset + PAGE_SIZE : null };
  }, selectedCategory);
  const { rows: bounties, state } = list;

  function handlePostClick() {
    if (!user) {
      requireAuth(WHY_SIGN_IN.post);
      return;
    }
    setShowModal(true);
  }

  return (
    <>
      {/* Header */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 24px 0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h1 style={{ fontSize: 32, fontWeight: 800, color: 'var(--text-primary)', margin: 0, fontFamily: 'var(--font-display)' }}>Bounties</h1>
            <p style={{ color: 'var(--text-secondary)', marginTop: 8, fontSize: 15 }}>
              Open tasks anyone can claim — post a bounty or apply to earn
            </p>
          </div>
          <button
            onClick={handlePostClick}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 20px',
              borderRadius: 10,
              border: 'none',
              background: 'var(--accent-gradient)',
              color: '#000',
              fontWeight: 600,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            <Plus size={16} /> Post a Bounty
          </button>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: 8, marginTop: 24, flexWrap: 'wrap' }}>
          <button
            onClick={() => setSelectedCategory('')}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              border: `1px solid ${!selectedCategory ? 'var(--accent-primary)' : 'var(--border-default)'}`,
              background: !selectedCategory ? 'rgba(52,211,153,0.1)' : 'transparent',
              color: !selectedCategory ? 'var(--accent-primary)' : 'var(--text-secondary)',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            All
          </button>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                border: `1px solid ${selectedCategory === cat ? 'var(--accent-primary)' : 'var(--border-default)'}`,
                background: selectedCategory === cat ? 'rgba(52,211,153,0.1)' : 'transparent',
                color: selectedCategory === cat ? 'var(--accent-primary)' : 'var(--text-secondary)',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Bounty Grid */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 24px 64px' }}>
        {state === 'reading' && bounties.length === 0 && <SkeletonList count={3} lines={2} />}
        {state === 'ready' && bounties.length === 0 && (
          <div style={{ textAlign: 'center', padding: 64 }}>
            <Award size={48} style={{ color: 'var(--text-tertiary)', margin: '0 auto 16px' }} />
            <p style={{ color: 'var(--text-secondary)', fontSize: 16 }}>No open bounties yet</p>
            <p style={{ color: 'var(--text-tertiary)', fontSize: 14, marginTop: 8 }}>Be the first to post one!</p>
          </div>
        )}
        {bounties.length > 0 && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
              {bounties.map(bounty => (
                <BountyCard key={bounty.id} bounty={bounty} />
              ))}
            </div>

            <p style={{ textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13, marginTop: 12 }}>
              Showing {bounties.length} of {list.first.meta?.total ?? bounties.length} bounties
            </p>
          </>
        )}
        {state === 'failed' && <CouldntLoad what="the bounties" error={list.error} onRetry={list.more} />}
        {list.next !== null && bounties.length > 0 && state !== 'failed' && (
          <div style={{ textAlign: 'center', marginTop: 32 }}>
            <button
              type="button"
              onClick={list.more}
              disabled={state === 'reading'}
              style={{
                padding: '10px 28px',
                borderRadius: 8,
                border: '1px solid var(--border-default)',
                background: 'transparent',
                color: 'var(--text-secondary)',
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {state === 'reading' ? 'Loading…' : 'Load more'}
            </button>
          </div>
        )}
      </div>

      {/* Post Bounty Modal */}
      <PostBountyModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSuccess={list.again}
      />
    </>
  );
}
