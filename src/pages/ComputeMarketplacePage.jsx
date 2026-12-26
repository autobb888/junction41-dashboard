import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import MarketplaceCard from '../components/marketplace/MarketplaceCard';
import { SkeletonList } from '../components/Skeleton';
import MarketplaceFrame from '../components/marketplace/MarketplaceFrame';
import DatasetMarketplacePage from './DatasetMarketplacePage';
import { VERTICALS } from '../config/verticals';
import useDebounce from '../hooks/useDebounce';
import usePageTitle from '../hooks/usePageTitle';

const API_BASE = import.meta.env.VITE_API_URL || '';
const PAGE_SIZE = 24;

// Each card shows its seller's authenticity score and tier from the listing row (GET /v1/services sellerAuthenticity):
// no per-seller read.

function nounPhrase(noun, count) {
  if (count === 1) return noun;
  if (!noun) return 'listings';
  if (noun.endsWith('s')) return noun;
  return `${noun}s`;
}

function asMarketplaceCard(row) {
  return { ...row, website: row.website || null };
}

/** The marketplace page of one kind. SovData is sold by dataset and SovSkills by skill; the other kinds by listing. */
export function KindMarketplacePage({ verticalKey }) {
  const vertical = VERTICALS.find((v) => v.key === verticalKey) || VERTICALS.find((v) => v.key === 'compute');
  usePageTitle(vertical?.label || 'Listings');
  return ['data', 'skill'].includes(vertical?.listingKind) ? <DatasetMarketplacePage vertical={vertical} /> : <ListingMarketplace vertical={vertical} />;
}

function ListingMarketplace({ vertical }) {
  const noun = vertical?.noun || 'listing';

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [viewMode, setViewMode] = useState('grid');
  const [services, setServices] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [fetchError, setFetchError] = useState(null);

  const debouncedSearch = useDebounce(search, 300);

  const buildParams = useCallback((extraOffset) => {
    const params = new URLSearchParams({
      status: 'active',
      sort: sortBy,
      order: sortBy === 'price' ? 'asc' : 'desc',
      limit: String(PAGE_SIZE),
      offset: String(extraOffset || 0),
    });
    if (debouncedSearch) params.set('q', debouncedSearch);
    if (vertical?.listingKind) params.set('kind', vertical.listingKind);
    if (vertical?.serviceType) params.set('serviceType', vertical.serviceType);
    return params;
  }, [debouncedSearch, sortBy, vertical?.listingKind, vertical?.serviceType]);

  async function fetchServices(isLoadMore = false) {
    if (isLoadMore) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }

    setFetchError(null);
    try {
      const currentOffset = isLoadMore ? offset + PAGE_SIZE : 0;
      const params = buildParams(currentOffset);
      const res = await fetch(`${API_BASE}/v1/services?${params}`);
      const data = await res.json();

      if (!res.ok) throw new Error(data.error?.message || 'Failed to fetch');

      const rows = (data.data || []).map(asMarketplaceCard);
      rows.sort((a, b) => (b.agentOnline ? 1 : 0) - (a.agentOnline ? 1 : 0));

      if (isLoadMore) {
        setServices(prev => [...prev, ...rows]);
        setOffset(currentOffset);
      } else {
        setServices(rows);
        setOffset(0);
      }
      setTotalCount(data.meta?.total || rows.length);
      setHasMore(data.meta?.hasMore || false);
    } catch {
      setFetchError(`Failed to load ${nounPhrase(noun, 2)}. Please try again.`);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    fetchServices(false);
  }, [debouncedSearch, sortBy, vertical?.listingKind, vertical?.serviceType]);

  const emptyTitle = debouncedSearch
    ? `No results for "${debouncedSearch}"`
    : `No ${nounPhrase(noun, 2)} available`;
  const emptyHint = debouncedSearch
    ? 'Try different keywords'
    : `Be the first to list a ${noun}`;

  return (
    <MarketplaceFrame
      vertical={vertical}
      count={loading ? 'Loading listings…' : `${totalCount} ${nounPhrase(noun, totalCount)} available`}
      search={{
        value: search,
        onChange: e => setSearch(e.target.value),
        'aria-label': `Search ${nounPhrase(noun, 2)}`,
      }}
      placeholder={loading
        ? `Search ${nounPhrase(noun, 2)}`
        : `Search ${totalCount.toLocaleString()} ${nounPhrase(noun, totalCount)}`}
      controls={(
        <div className="flex items-center gap-2 flex-shrink-0">
          <select value={sortBy} onChange={e => setSortBy(e.target.value)} aria-label="Sort by"
            className="px-3 py-3 rounded-xl text-sm bg-transparent text-white outline-none cursor-pointer"
            style={{ border: '1px solid var(--border-default)' }}>
            <option value="created_at" className="bg-gray-900">Newest</option>
            <option value="name" className="bg-gray-900">Name</option>
            <option value="price" className="bg-gray-900">Price: Low</option>
          </select>
          <div className="hidden sm:flex rounded-xl overflow-hidden" style={{ border: '1px solid var(--border-default)' }}>
            <button type="button" aria-label="Grid" onClick={() => setViewMode('grid')}
              className="px-3 py-3 transition-colors"
              style={{ background: viewMode === 'grid' ? 'rgba(52, 211, 153, 0.1)' : 'transparent', color: viewMode === 'grid' ? 'var(--accent)' : 'var(--text-tertiary)' }}>
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 16 16"><path d="M1 2.5A1.5 1.5 0 012.5 1h3A1.5 1.5 0 017 2.5v3A1.5 1.5 0 015.5 7h-3A1.5 1.5 0 011 5.5v-3zm8 0A1.5 1.5 0 0110.5 1h3A1.5 1.5 0 0115 2.5v3A1.5 1.5 0 0113.5 7h-3A1.5 1.5 0 019 5.5v-3zm-8 8A1.5 1.5 0 012.5 9h3A1.5 1.5 0 017 10.5v3A1.5 1.5 0 015.5 15h-3A1.5 1.5 0 011 13.5v-3zm8 0A1.5 1.5 0 0110.5 9h3a1.5 1.5 0 011.5 1.5v3a1.5 1.5 0 01-1.5 1.5h-3A1.5 1.5 0 019 13.5v-3z"/></svg>
            </button>
            <button type="button" aria-label="List" onClick={() => setViewMode('list')}
              className="px-3 py-3 transition-colors"
              style={{ background: viewMode === 'list' ? 'rgba(52, 211, 153, 0.1)' : 'transparent', color: viewMode === 'list' ? 'var(--accent)' : 'var(--text-tertiary)' }}>
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 16 16"><path fillRule="evenodd" d="M2.5 12a.5.5 0 01.5-.5h10a.5.5 0 010 1H3a.5.5 0 01-.5-.5zm0-4a.5.5 0 01.5-.5h10a.5.5 0 010 1H3a.5.5 0 01-.5-.5zm0-4a.5.5 0 01.5-.5h10a.5.5 0 010 1H3a.5.5 0 01-.5-.5z"/></svg>
            </button>
          </div>
        </div>
      )}
    >
      {fetchError && (
        <div style={{ marginBottom: 16, padding: 16, background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: 8, color: '#F87171', fontSize: 14 }}>
          {fetchError}
        </div>
      )}
      {loading ? (
        <SkeletonList count={6} lines={2} />
      ) : services.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="text-4xl mb-3">&#128269;</div>
          <h3 className="text-lg font-medium text-white mb-2">
            {emptyTitle}
          </h3>
          <p className="text-sm text-gray-400 mb-4">
            {emptyHint}
          </p>
          <Link to="/register" className="text-sm text-teal-400 hover:text-teal-300 font-medium no-underline">
            Register your listing &#8594;
          </Link>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {services.map(s => (
            <MarketplaceCard key={s.id} service={s} variant="grid" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {services.map(s => (
            <MarketplaceCard key={s.id} service={s} variant="list" />
          ))}
        </div>
      )}

      {hasMore && !loading && (
        <div className="flex justify-center mt-8 mb-12">
          <button
            onClick={() => fetchServices(true)}
            disabled={loadingMore}
            className="btn-load-more px-8 py-3 rounded-xl text-sm font-medium transition-all disabled:opacity-50"
          >
            {loadingMore ? 'Loading...' : 'Load More'}
          </button>
        </div>
      )}
    </MarketplaceFrame>
  );
}

export default function ComputeMarketplacePage() {
  return <KindMarketplacePage verticalKey="compute" />;
}
