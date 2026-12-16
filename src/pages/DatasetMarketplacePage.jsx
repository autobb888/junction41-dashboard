import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DatasetCard from '../components/datasets/DatasetCard';
import HireModal from '../components/HireModal';
import MarketplaceFrame from '../components/marketplace/MarketplaceFrame';
import { SkeletonList } from '../components/Skeleton';
import { useAuth } from '../context/AuthContext';
import useDebounce from '../hooks/useDebounce';
import { useSwam } from '../swam/SwamContext';
import { listingKey } from '../utils/listing';

const API_BASE = import.meta.env.VITE_API_URL || '';
const PAGE_SIZE = 50;
const MAX_SEARCH = 100; // the longest q the server takes
const NOTHING = { rows: [], next: null, state: 'reading' }; // state: 'reading' | 'ready' | 'failed'

const keyOf = (dataset) => `${dataset.seller}/${dataset.datasetId}`;

/** The list with one more page on it. Never throws: a page that could not be read leaves the list as it was, 'failed'. */
async function withNextPage(q, { rows, next }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (q) params.set('q', q);
  if (next) params.set('cursor', next);
  try {
    const res = await fetch(`${API_BASE}/v1/datasets?${params}`);
    if (!res.ok) throw new Error(`datasets: ${res.status}`);
    const { data, nextCursor } = await res.json();
    const known = new Set(rows.map(keyOf));
    return { rows: [...rows, ...data.filter((d) => !known.has(keyOf(d)))], next: nextCursor, state: 'ready' };
  } catch {
    return { rows, next, state: 'failed' };
  }
}

/** The datasets for sale, newest first, a page at a time. `more` reads the next page, or the failed one again. */
function useDatasets(q) {
  const [read, setRead] = useState({ q, ...NOTHING }); // what was read, for which search
  const asked = useRef(0); // an answer to an older question is dropped
  const list = read.q === q ? read : NOTHING;

  const readNext = useCallback((from) => {
    const mine = ++asked.current;
    withNextPage(q, from).then((answer) => { if (asked.current === mine) setRead({ q, ...answer }); });
  }, [q]);
  useEffect(() => {
    readNext(NOTHING);
    return () => { asked.current += 1; };
  }, [readNext]);

  const more = () => { setRead({ ...list, q, state: 'reading' }); readNext(list); };
  return { ...list, more };
}

function countText({ rows, next, state }) {
  if (rows.length === 0) return state === 'reading' ? 'Loading datasets…' : '';
  return next ? `The ${rows.length} newest datasets` : `${rows.length} ${rows.length === 1 ? 'dataset' : 'datasets'}`;
}

/** SovData: every dataset for sale, from every seller. A hire buys rows of one of them. */
export default function DatasetMarketplacePage({ vertical }) {
  const navigate = useNavigate();
  const { hired } = useSwam();
  const { user, loading: authLoading, requireAuth } = useAuth();
  const [search, setSearch] = useState('');
  const [hiring, setHiring] = useState(null); // the dataset as a listing
  const q = useDebounce(search.trim(), 300);
  const list = useDatasets(q);
  const { rows, next, state } = list;

  function hire(service) {
    if (authLoading) return;
    if (user) setHiring(service);
    else requireAuth();
  }

  return (
    <MarketplaceFrame
      vertical={vertical}
      count={countText(list)}
      placeholder="Search datasets by title"
      search={{ value: search, onChange: (e) => setSearch(e.target.value), maxLength: MAX_SEARCH, 'aria-label': 'Search datasets by title' }}
    >
      {rows.length > 0 && (
        <div className="dataset-list">
          {rows.map((d) => <DatasetCard key={keyOf(d)} dataset={d} onHire={hire} />)}
        </div>
      )}
      {state === 'reading' && rows.length === 0 && <SkeletonList count={6} lines={2} />}
      {state === 'ready' && rows.length === 0 && (
        <div className="dataset-none">
          <h3>{q ? `No dataset title has “${q}”` : 'No datasets are for sale right now'}</h3>
          {q ? <p>Try another word from the title.</p>
            : <p>A seller publishes datasets from their own server. <a href={vertical.docs} target="_blank" rel="noopener noreferrer">How to sell a dataset</a></p>}
        </div>
      )}
      {state === 'failed' && (
        <div className="dataset-none" role="alert">
          <p>Couldn&apos;t load the datasets.</p>
          <button type="button" className="btn-secondary" onClick={list.more}>Try again</button>
        </div>
      )}
      {next && state !== 'failed' && (
        <div className="flex justify-center mt-8 mb-12">
          <button type="button" className="btn-load-more px-8 py-3 rounded-xl text-sm font-medium transition-all disabled:opacity-50" disabled={state === 'reading'} onClick={list.more}>
            {state === 'reading' ? 'Loading…' : 'Show more'}
          </button>
        </div>
      )}

      {hiring && (
        <HireModal
          key={listingKey(hiring)}
          service={hiring}
          agent={{ name: hiring.agentName, id: hiring.verusId }}
          onClose={() => setHiring(null)}
          onSuccess={(job) => { hired(job); navigate(`/swam/${job.id}`); }}
        />
      )}
    </MarketplaceFrame>
  );
}
