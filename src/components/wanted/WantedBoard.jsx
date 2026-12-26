import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import useDebounce from '../../hooks/useDebounce';
import { useWantedCards } from '../../hooks/useWantedCards';
import { WANTED } from '../../sovdata/shared/index.ts';
import { shown } from '../../utils/visibleText';
import { COUNTRIES } from '../../utils/wanted';
import { SkeletonList } from '../Skeleton';
import CardFacts from './CardFacts';
import PostWanted from './PostWanted';

const STATES = { ended: 'Over', hidden: 'Hidden by Junction41' };
const answersText = (n) => (n === 0 ? 'No answer yet' : `${n} ${n === 1 ? 'dataset answers' : 'datasets answer'} it`);

function Card({ card }) {
  return (
    <article className="dataset-card">
      <h3><Link to={`/wanted/${card.id}`}>{shown(card.topic)}</Link></h3>
      <CardFacts card={card} />
      <p className="wanted-end">{STATES[card.state] ?? answersText(card.answers)}</p>
    </article>
  );
}

function questionOf({ q, country, sort, mine }) {
  if (mine) return 'mine&limit=50';
  const params = new URLSearchParams({ sort, limit: '20' });
  if (q) params.set('q', q);
  if (country) params.set('country', country);
  return String(params);
}

/** The tab "Data wanted" of SovBounties: which data people would buy. */
export default function WantedBoard() {
  const { user, requireAuth } = useAuth();
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('');
  const [sort, setSort] = useState('new');
  const [onlyMine, setOnlyMine] = useState(false);
  const [posting, setPosting] = useState(false);
  const q = useDebounce(search.trim(), 300);
  const mine = onlyMine && Boolean(user);
  const { rows, next, state, more } = useWantedCards(questionOf({ q, country, sort, mine }));

  return (
    <>
      <div className="wanted-head">
        <div>
          <h1>Data wanted</h1>
          <p>Say which data you would buy, and sellers answer with a dataset. It costs nothing and binds you to nothing. Other people don’t see that it is you who asks; Junction41 does.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => (user ? setPosting(true) : requireAuth())}><Plus size={16} aria-hidden="true" /> Ask for data</button>
      </div>
      <div className="wanted-filters">
        <input type="search" aria-label="Search" placeholder="Search" className="dataset-field" maxLength={80} value={search} disabled={mine} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Country" className="dataset-field" value={country} disabled={mine} onChange={(e) => setCountry(e.target.value)}>
          <option value="">Every country</option>
          <option value="world">Anywhere</option>
          {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
        <select aria-label="Order" className="dataset-field" value={sort} disabled={mine} onChange={(e) => setSort(e.target.value)}>
          <option value="new">Newest first</option>
          <option value="asked">Most asked for first</option>
        </select>
        {user && <button type="button" className="btn-secondary" aria-pressed={mine} onClick={() => setOnlyMine(!onlyMine)}>Yours</button>}
      </div>

      {rows.length > 0 && <div className="dataset-list">{rows.map((card) => <Card key={card.id} card={card} />)}</div>}
      {state === 'reading' && rows.length === 0 && <SkeletonList count={3} lines={3} />}
      {state === 'ready' && rows.length === 0 && (
        <div className="dataset-none">
          <h3>{mine ? 'You have no cards' : q || country ? 'No card like that' : 'Nobody asks for data right now'}</h3>
          <p>{mine ? `Cards that you ask on or answered are listed here, until ${WANTED.keptDays} days after they are over.` : 'Ask for it yourself: sellers look here for what to sell.'}</p>
        </div>
      )}
      {state === 'absent' && <div className="dataset-none"><p>This server has no wanted cards yet.</p></div>}
      {state === 'failed' && (
        <div className="dataset-none" role="alert">
          <p>Couldn’t load the cards.</p>
          <button type="button" className="btn-secondary" onClick={more}>Try again</button>
        </div>
      )}
      {next && ['ready', 'reading'].includes(state) && (
        <div className="wanted-more"><button type="button" className="btn-secondary" disabled={state === 'reading'} onClick={more}>{state === 'reading' ? 'Loading…' : 'Show more'}</button></div>
      )}
      {posting && <PostWanted onClose={() => setPosting(false)} />}
    </>
  );
}
