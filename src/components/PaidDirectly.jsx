export const PAID_DIRECTLY = 'You pay the seller directly. Junction41 never holds that money, so only the seller can send it back.';

/** Stands above every place where a buyer signs a hire or pays for one: before the money leaves, not after. */
export default function PaidDirectly({ className = 'text-xs text-gray-300' }) {
  return <p className={className}>{PAID_DIRECTLY}</p>;
}
