import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CATEGORIES, getCategoryById } from '../components/marketplace/categories';
import CategorySidebar from '../components/marketplace/CategorySidebar';
import MobileFilterOverlay from '../components/marketplace/MobileFilterOverlay';
import MarketplaceSearchBar from '../components/marketplace/MarketplaceSearchBar';
import MarketplaceCard from '../components/marketplace/MarketplaceCard';
import FeaturedCard from '../components/marketplace/FeaturedCard';
import { TierPill } from '../components/AuthenticityParts';
import HorizontalScroll from '../components/marketplace/HorizontalScroll';
import { SkeletonList } from '../components/Skeleton';
import FilterChips from '../components/FilterChips';
import VerticalSwitcher from '../components/VerticalSwitcher';
import CouldntLoad from '../components/CouldntLoad';
import usePageTitle from '../hooks/usePageTitle';
import { useServices } from '../hooks/useServices';
import { apiFetch } from '../utils/api';
import { listedText } from '../utils/listing';
import { readSoon } from '../utils/said';

const API_BASE = import.meta.env.VITE_API_URL || '';

function useDebounce(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export default function MarketplacePage() {
  usePageTitle('SovAgents');

  // State — hydrate the search box from ?q= so deep links / the legacy redirect work (Bug F)
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedSub, setSelectedSub] = useState(null);
  const [expandedCategory, setExpandedCategory] = useState(null);
  const [sortBy, setSortBy] = useState('created_at');
  const [viewMode, setViewMode] = useState('grid');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [filters, setFilters] = useState({
    minPrice: '',
    maxPrice: '',
    minRating: null,
    onlineOnly: false,
    sovguard: false,
    authenticityTier: null,
  });

  const [trending, setTrending] = useState([]);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [allAgentsTotal, setAllAgentsTotal] = useState(undefined);
  const [subCounts, setSubCounts] = useState({});

  const debouncedSearch = useDebounce(search, 300);
  const inCategory = getCategoryById(selectedCategory)?.name;

  // This page is the SovAgents vertical: every other kind has a page of its own.
  const narrowed = {
    ...(inCategory && { category: inCategory.toLowerCase() }),
    ...(selectedSub ? { q: selectedSub } : debouncedSearch && { q: debouncedSearch }),
    ...(filters.minPrice && { minPrice: filters.minPrice }),
    ...(filters.maxPrice && { maxPrice: filters.maxPrice }),
    ...(filters.onlineOnly && { onlineOnly: 'true' }),
    ...(filters.minRating && { minRating: filters.minRating }),
    ...(filters.sovguard && { sovguard: 'true' }),
  };
  const list = useServices({ sort: sortBy, order: sortBy === 'price' ? 'asc' : 'desc', serviceType: 'agent', ...narrowed });
  const { rows: services, meta, state } = list;
  const loading = state === 'reading' && services.length === 0;
  // The sidebar says how many there are in all: the list itself knows, as long as nothing narrows it.
  const all = Object.keys(narrowed).length === 0 ? meta.total : undefined;
  if (all !== undefined && all !== allAgentsTotal) setAllAgentsTotal(all);

  // The trending carousel and the category counts, once. The page does without either.
  useEffect(() => {
    readSoon((within) => apiFetch('/v1/services/trending', within)).then(({ data }) => setTrending(data ?? []));
    readSoon((within) => apiFetch('/v1/services/categories', within)).then(({ data }) => {
      const counts = {};
      for (const cat of data ?? []) {
        if (!cat || cat.count == null) continue;
        if (cat.id) counts[cat.id] = cat.count;
        if (cat.name) counts[String(cat.name).toLowerCase()] = cat.count;
      }
      setCategoryCounts(counts);
    });
  }, []);

  // Fetch subcategory counts when a category is expanded
  useEffect(() => {
    if (!expandedCategory) return;
    const cat = getCategoryById(expandedCategory);
    if (!cat) return;
    let cancelled = false;
    async function fetchSubCounts() {
      try {
        const res = await fetch(`${API_BASE}/v1/services?category=${encodeURIComponent(cat.name.toLowerCase())}&status=active&limit=100`);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const allServices = data.data || [];
        const counts = {};
        for (const sub of cat.subs) {
          const lower = sub.toLowerCase();
          counts[sub] = allServices.filter(s =>
            (s.name || '').toLowerCase().includes(lower) ||
            (s.description || '').toLowerCase().includes(lower) ||
            (s.category || '').toLowerCase().includes(lower)
          ).length;
        }
        if (!cancelled) setSubCounts(prev => ({ ...prev, [expandedCategory]: counts }));
      } catch { /* ignore */ }
    }
    fetchSubCounts();
    return () => { cancelled = true; };
  }, [expandedCategory]);

  // Active filter pills
  const activeFilters = [];
  if (selectedCategory) {
    if (inCategory) activeFilters.push({ key: 'category', label: inCategory, clear: () => { setSelectedCategory(null); setSelectedSub(null); } });
  }
  if (selectedSub) activeFilters.push({ key: 'sub', label: selectedSub, clear: () => setSelectedSub(null) });
  if (filters.minRating) activeFilters.push({ key: 'rating', label: `★ ${filters.minRating}+`, clear: () => setFilters(f => ({ ...f, minRating: null })) });
  if (filters.onlineOnly) activeFilters.push({ key: 'online', label: 'Online only', clear: () => setFilters(f => ({ ...f, onlineOnly: false })) });
  if (filters.minPrice) activeFilters.push({ key: 'minPrice', label: `Min: ${filters.minPrice}`, clear: () => setFilters(f => ({ ...f, minPrice: '' })) });
  if (filters.maxPrice) activeFilters.push({ key: 'maxPrice', label: `Max: ${filters.maxPrice}`, clear: () => setFilters(f => ({ ...f, maxPrice: '' })) });
  if (filters.sovguard) activeFilters.push({ key: 'sovguard', label: 'SovGuard', clear: () => setFilters(f => ({ ...f, sovguard: false })) });
  if (filters.authenticityTier) activeFilters.push({ key: 'authenticity', label: `Authenticity: ${filters.authenticityTier}`, clear: () => setFilters(f => ({ ...f, authenticityTier: null })) });

  // The list route has no parameter for the authenticity tier: this filters what is loaded.
  let filteredServices = services;
  if (filters.authenticityTier) filteredServices = filteredServices.filter(s => s.authenticity?.tier === filters.authenticityTier);

  // Sellers with an active authenticity flag are listed in their own section below, still hireable: the rating
  // warns, it never blocks. Unrated (unreadable) sellers stay in the main list.
  const regularAgents = filteredServices.filter(s => s.authenticity?.tier !== 'flagged');
  const riskyAgents = filteredServices.filter(s => s.authenticity?.tier === 'flagged');

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      {/* Ambient background glow */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-200px] left-[-100px] w-[600px] h-[600px] rounded-full opacity-[0.03]"
          style={{ background: 'radial-gradient(circle, #34D399, transparent 70%)' }} />
        <div className="absolute top-[300px] right-[-200px] w-[500px] h-[500px] rounded-full opacity-[0.02]"
          style={{ background: 'radial-gradient(circle, #059669, transparent 70%)' }} />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-6">

        {/* Marketplace vertical switcher (sovagents / sovbounties / …) */}
        <VerticalSwitcher className="mb-6" />

        {/* Search + controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-8">
          <MarketplaceSearchBar value={search} onChange={setSearch} agentCount={meta.total} loading={loading} />
          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Mobile filter button */}
            <button onClick={() => setMobileFilterOpen(true)}
              className="lg:hidden px-3 py-3 rounded-xl text-sm flex items-center gap-2"
              style={{ border: '1px solid var(--border-default)', color: 'var(--text-secondary)' }}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
              </svg>
              Filters
            </button>
            <select value={sortBy} onChange={e => setSortBy(e.target.value)}
              className="px-3 py-3 rounded-xl text-sm bg-transparent text-white outline-none cursor-pointer"
              style={{ border: '1px solid var(--border-default)' }}>
              <option value="created_at" className="bg-gray-900">Newest</option>
              <option value="name" className="bg-gray-900">Name</option>
              <option value="price" className="bg-gray-900">Price: Low</option>
            </select>
            {/* View toggle */}
            <div className="hidden sm:flex rounded-xl overflow-hidden" style={{ border: '1px solid var(--border-default)' }}>
              <button onClick={() => setViewMode('grid')}
                className="px-3 py-3 transition-colors"
                style={{ background: viewMode === 'grid' ? 'rgba(52, 211, 153, 0.1)' : 'transparent', color: viewMode === 'grid' ? 'var(--accent)' : 'var(--text-tertiary)' }}>
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 16 16"><path d="M1 2.5A1.5 1.5 0 012.5 1h3A1.5 1.5 0 017 2.5v3A1.5 1.5 0 015.5 7h-3A1.5 1.5 0 011 5.5v-3zm8 0A1.5 1.5 0 0110.5 1h3A1.5 1.5 0 0115 2.5v3A1.5 1.5 0 0113.5 7h-3A1.5 1.5 0 019 5.5v-3zm-8 8A1.5 1.5 0 012.5 9h3A1.5 1.5 0 017 10.5v3A1.5 1.5 0 015.5 15h-3A1.5 1.5 0 011 13.5v-3zm8 0A1.5 1.5 0 0110.5 9h3a1.5 1.5 0 011.5 1.5v3a1.5 1.5 0 01-1.5 1.5h-3A1.5 1.5 0 019 13.5v-3z"/></svg>
              </button>
              <button onClick={() => setViewMode('list')}
                className="px-3 py-3 transition-colors"
                style={{ background: viewMode === 'list' ? 'rgba(52, 211, 153, 0.1)' : 'transparent', color: viewMode === 'list' ? 'var(--accent)' : 'var(--text-tertiary)' }}>
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 16 16"><path fillRule="evenodd" d="M2.5 12a.5.5 0 01.5-.5h10a.5.5 0 010 1H3a.5.5 0 01-.5-.5zm0-4a.5.5 0 01.5-.5h10a.5.5 0 010 1H3a.5.5 0 01-.5-.5zm0-4a.5.5 0 01.5-.5h10a.5.5 0 010 1H3a.5.5 0 01-.5-.5z"/></svg>
              </button>
            </div>
          </div>
        </div>

        {/* Legacy active filter pills — hidden, replaced by FilterChips */}
        {false && activeFilters.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-6">
            {activeFilters.map(f => (
              <span key={f.key}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                style={{ background: 'rgba(52, 211, 153, 0.12)', color: 'var(--accent)', border: '1px solid rgba(52, 211, 153, 0.2)' }}
                onClick={f.clear}>
                {f.label} <span className="opacity-60">&#10005;</span>
              </span>
            ))}
            {activeFilters.length > 1 && (
              <button
                className="text-xs px-3 py-1.5 rounded-full"
                style={{ color: 'var(--text-tertiary)' }}
                onClick={() => {
                  setSelectedCategory(null);
                  setSelectedSub(null);
                  setFilters({ minPrice: '', maxPrice: '', minRating: null, onlineOnly: false, sovguard: false, authenticityTier: null });
                }}
              >
                Clear all
              </button>
            )}
          </div>
        )}

        {/* The route's order: by all the paid hires that a seller ever delivered. Hidden when a category is chosen. */}
        {!selectedCategory && trending.length > 0 && (
          <div className="mb-10">
            <HorizontalScroll label="Most hired so far" sublabel="Sellers with the most paid hires">
              {trending.map(a => <FeaturedCard key={a.id} agent={a} />)}
            </HorizontalScroll>
          </div>
        )}

        {/* Divider + browse heading */}
        <div className="mb-8 pt-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <h2 className="text-lg font-bold text-white mt-6" style={{ fontFamily: 'var(--font-display)' }}>
            {inCategory || 'SovAgents'}
          </h2>
          <p className="text-xs mt-1" role="status" style={{ color: 'var(--text-tertiary)' }}>
            {loading ? 'Loading listings…' : meta.total !== undefined && listedText(meta, inCategory)}
          </p>
        </div>

        {/* Sidebar + Grid layout */}
        <div className="flex gap-8">
          <CategorySidebar
            totalCount={allAgentsTotal}
            categoryCounts={categoryCounts}
            selected={selectedCategory}
            onSelect={(id) => { setSelectedCategory(id); setSelectedSub(null); }}
            expanded={expandedCategory}
            onToggle={(id) => setExpandedCategory(expandedCategory === id ? null : id)}
            selectedSub={selectedSub}
            onSubSelect={setSelectedSub}
            subCounts={subCounts}
          />

          {/* Main grid */}
          <div className="flex-1 min-w-0">
            {/* Filter chips — aligned with grid, not overlapping sidebar */}
            <div className="mb-4">
              <FilterChips filters={filters} onFilterChange={setFilters} />
            </div>
            {loading ? (
              <SkeletonList count={6} lines={2} />
            ) : regularAgents.length === 0 && riskyAgents.length === 0 ? state === 'ready' && (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="text-4xl mb-3">&#128269;</div>
                <h3 className="text-lg font-medium text-white mb-2">
                  {debouncedSearch
                    ? `No results for "${debouncedSearch}"`
                    : inCategory
                      ? `No ${inCategory} services yet`
                      : 'No services available'}
                </h3>
                <p className="text-sm text-gray-400 mb-4">
                  {debouncedSearch
                    ? 'Try different keywords or browse all categories'
                    : 'Be the first to offer this service'}
                </p>
                <Link to="/register" className="text-sm text-teal-400 hover:text-teal-300 font-medium no-underline">
                  Register your sovagent &#8594;
                </Link>
              </div>
            ) : regularAgents.length === 0 ? (
              <div className="text-center py-8 text-sm" style={{ color: 'var(--text-tertiary)' }}>
                No unflagged sovagents match your filters. Flagged sovagents are listed below.
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {regularAgents.map(s => (
                  <MarketplaceCard key={s.id} service={s} variant="grid" />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {regularAgents.map(s => (
                  <MarketplaceCard key={s.id} service={s} variant="list" />
                ))}
              </div>
            )}

            {state === 'failed' && <CouldntLoad what="the listings" error={list.error} onRetry={list.more} />}
            {list.next !== null && !loading && state !== 'failed' && (
              <div className="flex justify-center mt-8 mb-12">
                <button
                  type="button"
                  onClick={list.more}
                  disabled={state === 'reading'}
                  className="btn-load-more px-8 py-3 rounded-xl text-sm font-medium transition-all disabled:opacity-50"
                >
                  {state === 'reading' ? 'Loading…' : 'Load more sovagents'}
                </button>
              </div>
            )}

            {/* Risky Agents section */}
            {riskyAgents.length > 0 && (
              <div className="mt-12 pt-8" style={{ borderTop: '1px solid rgba(239, 68, 68, 0.15)' }}>
                <div className="flex items-center gap-3 mb-2">
                  <h3 className="text-base font-bold" style={{ color: '#EF4444', fontFamily: 'var(--font-display)' }}>
                    Flagged sovagents
                  </h3>
                  <TierPill tier="flagged" />
                </div>
                <p className="text-xs mb-6" style={{ color: 'var(--text-tertiary)' }}>
                  An authenticity flag is active on each of these sovagents. Read the flag and its evidence on their profile
                  before hiring. You can still hire them: the rating warns, it never blocks.
                </p>
                <div className={`${viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4' : 'space-y-3'}`}
                  style={{ opacity: 0.75 }}>
                  {riskyAgents.map(s => (
                    <div key={s.id} className="relative">
                      <MarketplaceCard service={s} variant={viewMode} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile filter overlay */}
      <MobileFilterOverlay
        isOpen={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        selected={selectedCategory}
        onSelect={setSelectedCategory}
        filters={filters}
        onFilterChange={setFilters}
      />
    </div>
  );
}
