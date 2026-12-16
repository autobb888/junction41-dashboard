import { useListing } from '../../hooks/useListing';
import { hireWords } from '../../utils/datasetAnswer';

/** A hire carries the id of its dataset, not the name: that is the seller's, read from its catalog while it is for sale. */
function useTitle({ seller, listing, dataset }) {
  const { state, service } = useListing({ id: listing, seller, dataset });
  return { title: state === 'ready' ? service.name : null, gone: state === 'gone' };
}

/** The dataset of a hire: its name, when it is known, and its id. */
export default function DatasetName({ job }) {
  const id = job.datasetTerms.datasetId;
  const { title } = useTitle({ seller: job.sellerVerusId, listing: job.serviceId, dataset: id });
  return <>{title && <>{title} </>}<span className="dataset-id">{id}</span></>;
}

/** The name alone, for a list of facts that gives the id its own line. */
export function DatasetTitle({ seller, listing, dataset }) {
  const { title, gone } = useTitle({ seller, listing, dataset });
  return title ?? (gone ? 'No longer for sale' : 'Name not read yet');
}

function RowsWords({ job }) {
  const { title } = useTitle({ seller: job.sellerVerusId, listing: job.serviceId, dataset: job.datasetTerms.datasetId });
  return hireWords(job, title);
}

/** What a hire is for, in one line: the buyer's words, or which rows of which dataset. */
export function HireWords({ job }) {
  return job.datasetTerms?.v === 2 ? <RowsWords job={job} /> : job.description;
}
