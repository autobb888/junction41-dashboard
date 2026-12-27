import { KIND_LABELS } from '../../swam/project';
import { useSellerName } from '../../swam/useSellerName';
import { listingKey, listingKind, listingPrice } from '../../utils/listing';
import WarningBadge from '../WarningBadge';

/** A listing on the message you are writing. */
export default function AttachedListing({ service, onRemove }) {
  const { short } = useSellerName({ verusId: service.verusId, name: service.qualifiedName });
  return (
    <span className="attached-listing" data-attached={listingKey(service)}>
      <span>
        <b>{service.name}</b>
        <small>{`${KIND_LABELS[listingKind(service)]} from ${short}, ${listingPrice(service)}`}</small><WarningBadge account={service.verusId} warning={service.warning} name={short} />
      </span>
      <button type="button" aria-label={`Remove ${service.name}`} onClick={onRemove}>×</button>
    </span>
  );
}
