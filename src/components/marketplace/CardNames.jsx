import { Link } from 'react-router-dom';
import PartOfBrand from '../PartOfBrand';
import RunBy from '../RunBy';
import WarningBadge from '../WarningBadge';

/**
 * The names on a listing's card: what is offered, and under it, once, who offers it, with what others should know about them.
 * `to`: the page behind the title. Without it the card is a link as a whole, and holds no other.
 */
export default function CardNames({ service, to, className = '' }) {
  const seller = service.qualifiedName || service.agentName || service.agent_name;
  const account = service.verusId || service.id;
  return (
    <div className={`min-w-0 flex-1 ${className}`}>
      <h3 className="text-sm font-semibold text-white line-clamp-2">
        {to ? <Link to={to} onClick={(e) => e.stopPropagation()} className="text-white hover:underline">{service.name}</Link> : service.name}
      </h3>
      {seller && <p className="text-[11px] truncate" style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-tertiary)' }}>{seller}</p>}
      <WarningBadge account={account} warning={service.warning} name={seller || service.name} />
      <PartOfBrand plain={!to} brand={service.brand} seller={account} isNew={service.isNewAgent} />
      <RunBy short runBy={service.runBy} />
    </div>
  );
}
