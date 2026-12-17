import { Link } from 'react-router-dom';
import ListingBoundary from '../ListingBoundary';
import UseInChat from '../marketplace/UseInChat';
import { useDisplayName } from '../../context/IdentityContext';
import { fileSize } from '../../utils/chatMessage';
import { canHireHere, datasetListing, editionText, hireLabel, listingPrice, pricedByMatches } from '../../utils/listing';
import { shown } from '../../utils/visibleText';

const COLUMNS_SHOWN = 8;
const FILE_TYPES = { 'application/pdf': 'PDF', 'application/epub+zip': 'EPUB', 'text/plain': 'plain text', 'text/markdown': 'Markdown', 'text/csv': 'CSV', 'application/json': 'JSON' };

/** The seller's whole name once it is read, else the name the seller goes by. */
function useSeller(dataset) {
  const looked = useDisplayName(dataset.seller);
  const known = looked && !looked.includes('...');
  return { name: known ? looked : dataset.sellerName || looked, qualifiedName: known ? looked : undefined };
}

/** How much there is. null for a listing without a catalog: it does not say how many rows it has. */
function contents(dataset) {
  if (dataset.kind === 'file') return `${shown(dataset.fileName)}, ${FILE_TYPES[dataset.mediaType] ?? shown(dataset.mediaType)}, ${fileSize(dataset.bytes)}`;
  if (pricedByMatches({ serviceType: 'dataset', dataset }) || typeof dataset.rows !== 'number') return null;
  return `${dataset.rows.toLocaleString('en-US')} ${dataset.rows === 1 ? 'row' : 'rows'}, ${fileSize(dataset.bytes)}`;
}

/** One dataset for sale (a row of GET /v1/datasets). `linked` marks the one a link named. */
export default function DatasetCard(props) {
  return (
    <ListingBoundary instead={<p className="dataset-card">This dataset can&apos;t be shown right now.</p>}>
      <Card {...props} />
    </ListingBoundary>
  );
}

function Card({ dataset, id, linked = false, showSeller = true, onHire }) {
  const { name, qualifiedName } = useSeller(dataset);
  const service = { ...datasetListing(dataset), qualifiedName };
  const columns = dataset.fields.map((f) => f.name);
  const size = contents(dataset);
  return (
    <article id={id} className="dataset-card" data-dataset={`${dataset.seller}/${dataset.datasetId}`} data-linked={linked || undefined}>
      <h3>{dataset.title}</h3>
      {showSeller && <p className="dataset-from">from <Link to={`/sovagent/${encodeURIComponent(dataset.seller)}`}>{name}</Link></p>}
      {dataset.description && <p className="dataset-about">{dataset.description}</p>}
      {size && <p className="dataset-size">{size}</p>}
      {dataset.edition && <p className="dataset-size">{editionText(dataset.edition)}</p>}
      {columns.length > 0 && (
        <ul className="dataset-columns" aria-label="Columns">
          {columns.slice(0, COLUMNS_SHOWN).map((c) => <li key={c}>{c}</li>)}
          {columns.length > COLUMNS_SHOWN && <li data-more>{`and ${columns.length - COLUMNS_SHOWN} more`}</li>}
        </ul>
      )}
      {/* Only passes are sold for now; published terms may still name a metered mode (the docs' listings page). */}
      {dataset.contractTerms?.modes?.includes('pass') && <p className="dataset-size">Also sold as a pass: one set price for a number of days.</p>}
      <div className="dataset-buy">
        <b>{listingPrice(service)}</b>
        <UseInChat service={service} />
        {canHireHere(service) && <button type="button" className="btn-primary" aria-label={`${hireLabel(service)} ${dataset.title}`} onClick={() => onHire(service)}>{hireLabel(service)}</button>}
      </div>
    </article>
  );
}
