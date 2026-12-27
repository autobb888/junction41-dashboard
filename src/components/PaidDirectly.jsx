import { shown } from '../utils/visibleText';
import { RunByWarnings } from './RunBy';
import { SellerWarnings } from './Warnings';
import WarningBadge from './WarningBadge';

/** Who is paid, in one sentence. `runBy`: somebody runs the sovagent for its owner, and the owner gets the money. */
export function PaidLine({ runBy, who = 'the seller', className = 'text-xs text-gray-300' }) {
  const owner = typeof runBy?.ownerName === 'string' ? shown(runBy.ownerName) : null;
  const rest = `Junction41 never holds that money, so only ${owner ?? who} can send it back.`;
  return <p className={className}>{owner ? <>{`You pay ${owner}`}<WarningBadge account={runBy.owner} warning={runBy.ownerWarning} name={owner} />{`, the owner of this sovagent, directly. ${rest}`}</> : `You pay ${who} directly. ${rest}`}</p>;
}

/**
 * Stands above every place where a buyer signs a hire or pays for one: before the money leaves, not after. `seller`: who gets it,
 * for the warnings about them, about whoever runs it and about its owner.
 */
export default function PaidDirectly({ seller, runBy, who, className }) {
  return (<>
    {seller && <SellerWarnings seller={seller} />}
    <RunByWarnings runBy={runBy} />
    <PaidLine runBy={runBy} who={who} className={className} />
  </>);
}
