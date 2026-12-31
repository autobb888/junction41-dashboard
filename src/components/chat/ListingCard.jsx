import { Link } from 'react-router-dom';
import { useListing } from '../../hooks/useListing';
import { KIND_LABELS } from '../../swam/project';
import { useSellerName } from '../../swam/useSellerName';
import { isSellerOffline } from '../../utils/hireGate';
import ListingBoundary from '../ListingBoundary';
import PartOfBrand from '../PartOfBrand';
import RunBy from '../RunBy';
import { canHireHere, hireLabel, listingKind, listingPath, listingPrice } from '../../utils/listing';
import WarningBadge from '../WarningBadge';

function Listing({ service }) {
  const seller = useSellerName({ verusId: service.verusId, name: service.qualifiedName });
  const path = listingPath(service);
  const byDataset = service.hireBlockedReason === 'SOLD_BY_DATASET';
  return (
    <>
      <div className="listing-card-what">
        <b>{service.name}</b>
        <small>{`${KIND_LABELS[listingKind(service)]} from ${seller}`}</small><WarningBadge account={service.verusId} warning={service.warning} name={seller} />
        <PartOfBrand brand={service.brand} seller={service.verusId} isNew={service.isNewAgent} />
        <RunBy short runBy={service.runBy} />
      </div>
      <div className="listing-card-price">
        {listingPrice(service)}
        {service.hireable === false && <small>{byDataset ? 'Sold by dataset' : isSellerOffline(service) ? 'Seller offline' : 'Not for hire right now'}</small>}
      </div>
      <div className="listing-card-do">
        <Link to={path} className="btn-secondary">{byDataset ? 'See the datasets' : 'Open'}</Link>
        {canHireHere(service) && <Link to={`${path}&action=hire`} className="btn-primary">{hireLabel(service)}</Link>}
      </div>
    </>
  );
}

/** A listing somebody linked in the conversation. Everything on it comes from Junction41, nothing from the message. */
export default function ListingCard({ link }) {
  const { state, service, retry } = useListing(link);
  return (
    <div className="listing-card">
      {state === 'ready' && (
        <ListingBoundary instead={<p>This listing can&apos;t be shown right now.</p>}>
          <Listing service={service} />
        </ListingBoundary>
      )}
      {state === 'reading' && <p role="status">Reading the listing…</p>}
      {state === 'gone' && <p>{link.dataset ? 'This dataset is not for sale right now.' : 'This listing is no longer on Junction41.'} <Link to={`/sovagent/${encodeURIComponent(link.seller)}`}>See the seller</Link></p>}
      {state === 'failed' && <p>Couldn&apos;t load this listing. <button type="button" onClick={retry}>Try again</button></p>}
    </div>
  );
}
