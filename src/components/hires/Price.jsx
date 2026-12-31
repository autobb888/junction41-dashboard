import { addAmounts } from '../../utils/currency';
import WarningBadge from '../WarningBadge';

/** What a hire costs, before it is ordered. `offer`: what the worker said of the seller (useSealedOrder). `payee`, `start`: in words. */
export default function Price({ offer: { amount, fee, currency, owner }, payee, start = 'the work begins' }) {
  return (
    <dl className="sealed-order-price">
      <div><dt>{`To ${payee}`}</dt><dd>{amount} {currency}</dd></div>
      <div><dt>Junction41&apos;s fee</dt><dd>{fee} {currency}</dd></div>
      <div data-total="true"><dt>Together</dt><dd>{addAmounts(amount, fee)} {currency}</dd></div>
      {owner && <p>{"The owner's VerusID: "}<code>{owner}</code><WarningBadge account={owner} name={owner} /></p>}
      <p>{`You pay once the seller has taken your order, before ${start}. Junction41's fee isn't returned if a dispute ends in a refund.`}</p>
    </dl>
  );
}
