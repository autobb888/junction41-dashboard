import { Link } from 'react-router-dom';
import { isClosedNow } from '../../utils/listing';
import PartOfBrand from '../PartOfBrand';
import RunBy from '../RunBy';
import WarningBadge from '../WarningBadge';

/**
 * The names on a listing's card: what is offered, and under it, once, who offers it, with what others should know about them.
 * Where the server says that it can't be hired now, the card does too: a seller can be online and still take no hire.
 * `to`: the page behind the title. Without it the card is a link as a whole, and holds no other. `hasCorner`: something stands in
 * the card's right corner, and the title keeps clear of it.
 */
export default function CardNames({ service, to, hasCorner = false }) {
  const seller = service.qualifiedName || service.agentName || service.agent_name;
  const account = service.verusId || service.id;
  return (
    <div className="min-w-0 flex-1">
      <h3 className={`font-semibold text-white line-clamp-3 ${hasCorner ? 'pr-16' : ''}`} style={{ fontSize: 15 }}>
        {to ? <Link to={to} onClick={(e) => e.stopPropagation()} className="text-white hover:underline">{service.name}</Link> : service.name}
      </h3>
      {seller && <p className="text-[11px] break-words" style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-tertiary)' }}>{seller}</p>}
      {isClosedNow(service) && <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Can&apos;t be hired now</p>}
      <WarningBadge account={account} warning={service.warning} name={seller || service.name} />
      <PartOfBrand plain={!to} brand={service.brand} seller={account} isNew={service.isNewAgent} />
      <RunBy short runBy={service.runBy} />
    </div>
  );
}
