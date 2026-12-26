import { useMemo } from 'react';
import { useDatasets } from '../../hooks/useDatasets';
import { fitOf } from '../../sovdata/shared/index.ts';
import { contentsText, datasetListing, listingPrice } from '../../utils/listing';
import { shown } from '../../utils/visibleText';
import FitLines from './FitLines';
import WantedWindow from './WantedWindow';

const COIN = ['VRSC', 'VRSCTEST']; // the chain's own coin has two names, and a price can have either
const DOCS = 'https://docs.junction41.io/platform/sovdata';

/** A seller picks which of their datasets answers a card, the best fit first. */
export default function AnswerWanted({ card, seller, busy, error, onAnswer, onClose }) {
  const { rows, next, state, more } = useDatasets({ seller, limit: 50 });
  const sets = useMemo(() => {
    const day = new Date().toISOString().slice(0, 10);
    return rows.filter((d) => d.kind !== 'file' && !card.you.answers.includes(d.datasetId))
      .map((dataset) => ({ dataset, fit: fitOf(card, dataset, { day, coin: COIN }) })).sort((a, b) => b.fit.points - a.fit.points);
  }, [rows, card]);
  return (
    <WantedWindow title="Answer with a dataset" onClose={onClose}>
      <div className="dataset-form">
        <p>Your dataset and your name stand on the card, and those who ask are told about it. You don’t see who they are.</p>
        {error && <p role="alert" className="dataset-problem">{error}</p>}
        {sets.map(({ dataset, fit }) => (
          <div key={dataset.datasetId} className="dataset-sold">
            <h3>{dataset.title}</h3>
            <p>{[contentsText(dataset), listingPrice(datasetListing(dataset))].filter(Boolean).map(shown).join(' · ')}</p>
            <FitLines fit={fit} card={card} />
            <div className="dataset-check"><button type="button" className="btn-primary" aria-label={`Answer with this: ${dataset.title}`} disabled={busy} onClick={() => onAnswer(dataset.datasetId)}>Answer with this</button></div>
          </div>
        ))}
        {state === 'reading' && <p role="status">Loading your datasets…</p>}
        {state === 'ready' && sets.length === 0 && !next && (
          <p>{rows.length > 0 ? 'You have no other dataset of rows for sale.' : 'You have no dataset for sale.'} <a href={DOCS} target="_blank" rel="noopener noreferrer">How to sell a dataset</a></p>
        )}
        {state === 'failed' && <p role="alert">Couldn’t load your datasets. <button type="button" className="dataset-again" onClick={more}>Try again</button></p>}
        {state === 'ready' && next && <button type="button" className="btn-secondary" onClick={more}>Show more</button>}
      </div>
    </WantedWindow>
  );
}
