import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DatasetCard from '../components/datasets/DatasetCard';
import HireModal from '../components/HireModal';
import MarketplaceFrame from '../components/marketplace/MarketplaceFrame';
import SkillCard from '../components/skills/SkillCard';
import { SkeletonList } from '../components/Skeleton';
import { useAuth } from '../context/AuthContext';
import { WHY_SIGN_IN } from '../utils/whySignIn';
import { datasetKey, useDatasets } from '../hooks/useDatasets';
import useDebounce from '../hooks/useDebounce';
import { useReopenedHire } from '../hooks/useReopenedHire';
import { useSwam } from '../swam/SwamContext';
import { listingKey, pricedByMatches } from '../utils/listing';

const PAGE_SIZE = 50;
const MAX_SEARCH = 100; // the longest q the server takes
function countText({ rows, next, state }, noun) {
  if (rows.length === 0) return state === 'reading' ? `Loading ${noun}s…` : '';
  return next ? `The ${rows.length} newest ${noun}s` : `${rows.length} ${rows.length === 1 ? noun : `${noun}s`}`;
}

/**
 * SovData: every dataset for sale, from every seller. A hire buys rows of one of them. SovSkills is the same list of skills, and each of
 * them is bought on its own page.
 */
export default function DatasetMarketplacePage({ vertical }) {
  const navigate = useNavigate();
  const { hired } = useSwam();
  const { user, loading: authLoading, requireAuth } = useAuth();
  const [search, setSearch] = useState('');
  const [day, setDay] = useState('');
  const [hiring, setHiring] = useState(null); // the dataset as a listing
  const q = useDebounce(search.trim(), 300);
  const since = useDebounce(day, 300); // a year is typed digit by digit
  const { noun } = vertical;
  const skills = vertical.listingKind === 'skill';
  const list = useDatasets({ q, since: skills ? '' : since, limit: PAGE_SIZE, skills });
  const { rows, next, state } = list;
  useReopenedHire((service) => setHiring((open) => open ?? service));

  function hire(service) {
    if (pricedByMatches(service)) { setHiring(service); return; } // only says how
    if (authLoading) return;
    if (user) setHiring(service);
    else requireAuth(WHY_SIGN_IN.hire);
  }

  return (
    <MarketplaceFrame
      vertical={vertical}
      count={countText(list, noun)}
      placeholder={`Search ${noun}s by title`}
      search={{ value: search, onChange: (e) => setSearch(e.target.value), maxLength: MAX_SEARCH, 'aria-label': `Search ${noun}s by title` }}
    >
      {!skills && (
        <div className="dataset-since">
          <label htmlFor="datasets-since">New since</label>
          <input id="datasets-since" type="date" className="dataset-field" value={day} onChange={(e) => setDay(e.target.value)} />
          {day && <button type="button" className="dataset-again" onClick={() => setDay('')}>Show all</button>}
          <span className="dataset-hint">Datasets whose edition is of this day or later. The day begins at midnight UTC.</span>
        </div>
      )}
      {rows.length > 0 && (
        <div className="dataset-list">
          {rows.map((d) => (skills ? <SkillCard key={datasetKey(d)} skill={d} /> : <DatasetCard key={datasetKey(d)} dataset={d} onHire={hire} />))}
        </div>
      )}
      {state === 'reading' && rows.length === 0 && <SkeletonList count={6} lines={2} />}
      {state === 'ready' && rows.length === 0 && (
        <div className="dataset-none">
          <h3>{since ? `No ${noun} has an edition since that day${q ? ` and “${q}” in its title` : ''}` : q ? `No ${noun} title has “${q}”` : `No ${noun}s are for sale right now`}</h3>
          {since ? <p>Try an earlier day.</p> : q ? <p>Try another word from the title.</p>
            : <p>{`A seller publishes ${noun}s from their own server. `}{!skills && <a href={vertical.docs} target="_blank" rel="noopener noreferrer">How to sell a dataset</a>}</p>}
        </div>
      )}
      {state === 'refused' && <div className="dataset-none" role="alert"><p>This Junction41 can&apos;t look for new editions yet.</p></div>}
      {state === 'failed' && (
        <div className="dataset-none" role="alert">
          <p>{`Couldn't load the ${noun}s.`}</p>
          <button type="button" className="btn-secondary" onClick={list.more}>Try again</button>
        </div>
      )}
      {next && !['failed', 'refused'].includes(state) && (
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
