/** Stands above every place where a buyer signs a hire or pays for one: before the money leaves, not after. */
export default function PaidDirectly({ who = 'the seller', className = 'text-xs text-gray-300' }) {
  return <p className={className}>{`You pay ${who} directly. Junction41 never holds that money, so only ${who} can send it back.`}</p>;
}
