import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DatasetCard from '../components/datasets/DatasetCard';
import HireModal from '../components/HireModal';
import MarketplaceFrame from '../components/marketplace/MarketplaceFrame';
import { SkeletonList } from '../components/Skeleton';
import { useAuth } from '../context/AuthContext';
import { datasetKey, useDatasets } from '../hooks/useDatasets';
import useDebounce from '../hooks/useDebounce';
import { useReopenedHire } from '../hooks/useReopenedHire';
import { useSwam } from '../swam/SwamContext';
import { listingKey, pricedByMatches } from '../utils/listing';

const PAGE_SIZE = 50;
const MAX_SEARCH = 100; // the longest q the server takes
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
  const list = useDatasets({ q, limit: PAGE_SIZE });
  const { rows, next, state } = list;
  useReopenedHire((service) => setHiring((open) => open ?? service));

  function hire(service) {
    if (pricedByMatches(service)) { setHiring(service); return; } // only says how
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
          {rows.map((d) => <DatasetCard key={datasetKey(d)} dataset={d} onHire={hire} />)}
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
