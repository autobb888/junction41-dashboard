import { useDialog } from '../hooks/useDialog';
import { pricedByMatches } from '../utils/listing';
import ListingBoundary from './ListingBoundary';
import DatasetHire from './datasets/DatasetHire';
import PricedByMatches from './datasets/PricedByMatches';

const sellerOf = (service, agent) => service?.verusId || service?.agentVerusId || service?.sellerVerusId || agent?.verusId || agent?.id;

/**
 * The hire window of data and skills. `service.dataset` is the one that is hired (datasetListing); `datasets` are the
 * seller's other ones to pick from. A dataset without a catalog cannot be hired here: the window says how it can.
 */
export default function HireModal(props) {
  const { service, agent, onClose } = props;
  if (service && pricedByMatches(service)) return <PricedByMatches service={service} sellerId={sellerOf(service, agent)} onClose={onClose} />;
  return <ListingBoundary instead={<BrokenWindow onClose={onClose} />}><DatasetHire {...props} /></ListingBoundary>;
}

function BrokenWindow({ onClose }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Hire a dataset" className="bg-gray-800 rounded-xl p-6 space-y-4 text-gray-300" onClick={(e) => e.stopPropagation()}>
        <p>This dataset can&apos;t be shown right now.</p>
        <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
