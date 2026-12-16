import { useListing } from '../../hooks/useListing';
import { hireWords } from '../../utils/datasetAnswer';

/** A hire carries the id of its dataset, not the name: that is the seller's, read from its catalog while it is for sale. */
function useSold({ seller, listing, dataset }) {
  const { state, service } = useListing({ id: listing, seller, dataset });
  return { title: state === 'ready' ? service.name : null, rows: state === 'ready' ? service.dataset.rows : undefined, gone: state === 'gone' };
}

/** The dataset of a hire: its name, when it is known, and its id. */
export default function DatasetName({ job }) {
  const id = job.datasetTerms.datasetId;
  const { title } = useSold({ seller: job.sellerVerusId, listing: job.serviceId, dataset: id });
  return <>{title && <>{title} </>}<span className="dataset-id">{id}</span></>;
}

/** The name alone, for a list of facts that gives the id its own line. */
export function DatasetTitle({ seller, listing, dataset }) {
  const { title, gone } = useSold({ seller, listing, dataset });
  return title ?? (gone ? 'No longer for sale' : 'Name not read yet');
}

/** How many rows a hire pays for: never more than the dataset has, when that is known. */
export function DatasetRows({ seller, listing, dataset, bought }) {
  const { rows } = useSold({ seller, listing, dataset });
  if (rows === 0) return 'None: the dataset has no rows right now';
  return `Up to ${Math.min(bought, rows ?? bought).toLocaleString('en-US')}`;
}

function RowsWords({ job }) {
  const { title } = useSold({ seller: job.sellerVerusId, listing: job.serviceId, dataset: job.datasetTerms.datasetId });
  return hireWords(job, title);
}

/** What a hire is for, in one line: the buyer's words, or which rows of which dataset. */
export function HireWords({ job }) {
  return job.datasetTerms?.v === 2 ? <RowsWords job={job} /> : job.description;
}
