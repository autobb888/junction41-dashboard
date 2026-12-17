import { useListing } from '../../hooks/useListing';

/**
 * What the seller calls a dataset today, for a list of facts that gives the id its own line. A hire carries the id only: the
 * title is read from the seller's catalog while the dataset is for sale.
 */
export function DatasetTitle({ seller, listing, dataset }) {
  const { state, service } = useListing({ id: listing, seller, dataset });
  if (state === 'ready') return service.name;
  return state === 'gone' ? 'No longer for sale' : 'Name not read yet';
}
