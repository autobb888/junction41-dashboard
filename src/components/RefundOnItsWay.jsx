import { wayText } from '../utils/legPay';

/** A payment that is on its way to pay this back (utils/legPay.js onItsWay). It stands in place of the code, the address and the field, so that nobody pays it twice. */
export default function RefundOnItsWay({ seen }) {
  return (
    <div className="refund-way" role="status">
      <p>{wayText(seen)}</p>
      <p className="dataset-id">{seen.txid}</p>
    </div>
  );
}
