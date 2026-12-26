import { Link } from 'react-router-dom';
import ListingBoundary from '../ListingBoundary';
import { WarningMark } from '../Warnings';
import UseInChat from '../marketplace/UseInChat';
import usePassesSold from '../../hooks/usePassesSold';
import { useDisplayName } from '../../context/IdentityContext';
import { shown } from '../../utils/visibleText';
import { canHireHere, contentsText, datasetListing, editionText, hireLabel, listingPrice } from '../../utils/listing';

const COLUMNS_SHOWN = 8;

/** The seller's whole name once it is read, else the name the seller goes by. */
function useSeller(dataset) {
  const looked = useDisplayName(dataset.seller);
  const known = looked && !looked.includes('...');
  return { name: known ? looked : dataset.sellerName || looked, qualifiedName: known ? looked : undefined };
}

/** One dataset for sale (a row of GET /v1/datasets). `linked` marks the one a link named. `children` stand above its price. */
export default function DatasetCard(props) {
  return (
    <ListingBoundary instead={<p className="dataset-card">This dataset can&apos;t be shown right now.</p>}>
      <Card {...props} />
    </ListingBoundary>
  );
}

function Card({ dataset, id, linked = false, showSeller = true, onHire, children }) {
  const { name, qualifiedName } = useSeller(dataset);
  const service = { ...datasetListing(dataset), qualifiedName };
  const columns = dataset.fields.map((f) => f.name);
  const size = contentsText(dataset);
  // Published terms may name what Junction41 doesn't sell now; a metered mode is never said (the docs' listings page).
  const passes = usePassesSold(Boolean(dataset.contractTerms?.modes?.includes('pass')));
  return (
    <article id={id} className="dataset-card" data-dataset={`${dataset.seller}/${dataset.datasetId}`} data-linked={linked || undefined}>
      <h3>{dataset.title}</h3>
      {showSeller && <p className="dataset-from">by <Link to={`/sovagent/${encodeURIComponent(dataset.seller)}`}>{name}</Link></p>}
      {showSeller && <WarningMark warning={dataset.warning} />}
      {dataset.description && <p className="dataset-about">{dataset.description}</p>}
      {size && <p className="dataset-size">{size}</p>}
      {dataset.edition && <p className="dataset-size">{editionText(dataset.edition)}</p>}
      {columns.length > 0 && (
        <ul className="dataset-columns" aria-label="Columns">
          {columns.slice(0, COLUMNS_SHOWN).map((c) => <li key={c}>{shown(c)}</li>)}
          {columns.length > COLUMNS_SHOWN && <li data-more>{`and ${columns.length - COLUMNS_SHOWN} more`}</li>}
        </ul>
      )}
      {passes && <p className="dataset-size">Also sold as a pass: one set price for a number of days.</p>}
      {children}
      <div className="dataset-buy">
        <b>{listingPrice(service)}</b>
        <UseInChat service={service} />
        {canHireHere(service) && <button type="button" className="btn-primary" aria-label={`${hireLabel(service)} ${dataset.title}`} onClick={() => onHire(service)}>{hireLabel(service)}</button>}
      </div>
    </article>
  );
}
