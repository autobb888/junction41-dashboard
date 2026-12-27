import { unclearFor } from '../utils/legPay';

/** Payments that may be this refund, and Junction41 couldn't tell. `list`: paymentAmbiguities. Stands above the code or the address that a refund is paid to, so that nobody sends it twice. */
export default function UnclearRefunds({ list, leg }) {
  const txids = unclearFor(list, leg);
  if (txids.length === 0) return null;
  return (
    <div className="text-xs text-amber-300" role="status" data-testid="refund-ambiguous">
      <p>We couldn&apos;t tell which payment this is. If you sent it for this refund, don&apos;t pay again: put its transaction in the field below.</p>
      {txids.map((txid) => <p key={txid} className="font-mono break-all">{txid}</p>)}
    </div>
  );
}
