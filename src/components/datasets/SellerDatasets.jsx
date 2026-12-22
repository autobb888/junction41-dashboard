import DatasetCard from './DatasetCard';
import { datasetKey } from '../../hooks/useDatasets';

// Why a seller's datasets cannot be hired (sellerCatalogState of GET /v1/datasets?seller=).
const NOT_VERIFIED = {
  pending: 'Junction41 is still checking it, so its datasets cannot be hired yet.',
  refused: 'Junction41 could not accept it, so its datasets cannot be hired until the seller publishes it again.',
  unreachable: 'Junction41 could not read it from the seller’s server, so its datasets cannot be hired right now.',
};

/**
 * The datasets of one seller, on the seller's page (`sets` is useDatasets). A seller without a catalog has its one listing
 * instead, and no section. `expected`: the listing says it is sold by dataset, so the section is there while it is read.
 */
export default function SellerDatasets({ sets, linkedId, expected, onHire }) {
  const { rows, next, state, catalogState } = sets;
  const linked = rows.find((d) => d.datasetId === linkedId);
  const linkGone = Boolean(linkedId) && state === 'ready' && !linked;
  const byCatalog = catalogState !== null && catalogState !== 'legacy';
  if (!byCatalog && !expected && !linkGone) return null;
  return (
    <section id="seller-datasets" tabIndex={-1} aria-label="Datasets" className="card" style={{ marginBottom: 20, outline: 'none' }}>
      <h2 className="dataset-heading">Datasets</h2>
      {linkGone && <p role="status" className="dataset-note">The dataset in this link is not for sale right now.</p>}
      {NOT_VERIFIED[catalogState] && (
        <p role="status" className="dataset-note"><b>Catalog not yet verified.</b> {NOT_VERIFIED[catalogState]}</p>
      )}
      {state === 'ready' && rows.length === 0 && !NOT_VERIFIED[catalogState] && <p className="dataset-note">This seller has no dataset for sale right now.</p>}
      {byCatalog && rows[0]?.ifBad && <p className="dataset-hint">{rows[0].ifBad.text}</p>}
      {byCatalog && rows.length > 0 && (
        <div className="dataset-list">
          {rows.map((d) => <DatasetCard key={datasetKey(d)} id={`dataset-${d.datasetId}`} dataset={d} linked={d === linked} showSeller={false} onHire={onHire} />)}
        </div>
      )}
      {state === 'reading' && <p role="status" className="dataset-note">Loading datasets…</p>}
      {state === 'failed' && <p role="alert" className="dataset-note">Couldn&apos;t load the datasets. <button type="button" className="dataset-again" onClick={sets.more}>Try again</button></p>}
      {state === 'ready' && next && <button type="button" className="btn-secondary" style={{ marginTop: 14 }} onClick={sets.more}>Show more</button>}
    </section>
  );
}
