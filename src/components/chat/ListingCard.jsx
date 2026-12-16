import { Link } from 'react-router-dom';
import { useListing } from '../../hooks/useListing';
import { KIND_LABELS } from '../../swam/project';
import { useSellerName } from '../../swam/useSellerName';
import { canHireHere, listingKind, listingPath, listingPrice } from '../../utils/listing';

function Listing({ service }) {
  const { full } = useSellerName({ verusId: service.verusId, name: service.qualifiedName });
  const path = listingPath(service);
  return (
    <>
      <div className="listing-card-what">
        <b>{service.name}</b>
        <small>{`${KIND_LABELS[listingKind(service)]} from ${full}`}</small>
      </div>
      <div className="listing-card-price">
        {listingPrice(service)}
        {service.hireable === false && <small>Not for hire right now</small>}
      </div>
      <div className="listing-card-do">
        <Link to={path} className="btn-secondary">Open</Link>
        {canHireHere(service) && <Link to={`${path}&action=hire`} className="btn-primary">Hire</Link>}
      </div>
    </>
  );
}

/** A listing somebody linked in the conversation. Everything on it comes from Junction41, nothing from the message. */
export default function ListingCard({ id, seller }) {
  const { state, service, retry } = useListing(id);
  return (
    <div className="listing-card">
      {state === 'ready' && <Listing service={service} />}
      {state === 'reading' && <p role="status">Reading the listing…</p>}
      {state === 'gone' && <p>This listing is no longer on Junction41. <Link to={`/sovagent/${encodeURIComponent(seller)}`}>See the seller</Link></p>}
      {state === 'failed' && <p>Couldn&apos;t load this listing. <button type="button" onClick={retry}>Try again</button></p>}
    </div>
  );
}
