import { SellerWarnings } from './Warnings';

/**
 * Stands above every place where a buyer signs a hire or pays for one: before the money leaves, not after. `seller`: who gets it,
 * for the warnings about them.
 */
export default function PaidDirectly({ seller, who = 'the seller', className = 'text-xs text-gray-300' }) {
  return (<>
    {seller && <SellerWarnings seller={seller} />}
    <p className={className}>{`You pay ${who} directly. Junction41 never holds that money, so only ${who} can send it back.`}</p>
  </>);
}
